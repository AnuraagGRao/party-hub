import { DurableObject } from 'cloudflare:workers';
import {
  pickUniqueColor,
  type ClientMessage,
  type Player,
  type RoomMeta,
  type ServerMessage,
  type SfxCue
} from '../../shared/protocol.ts';
import type { EngineOutput } from '../../shared/engine.ts';
import { createBotPlayer, getBotThinkDelayMs, pickBotAction } from '../../shared/bots.ts';
import { getEngine, DEFAULT_GAME_ID } from '../../shared/serverRegistry.ts';

interface StoredRoom {
  initialized: boolean;
  hostToken: string;
  meta: RoomMeta;
  players: Player[];
  playerTokens: Record<string, string>;
  gameState: any | null;
  phaseAlarmAt: number | null;
  botAlarmAt?: number | null;
  idleExpiresAt: number;
  stateVersion: number;
}

interface SocketAttachment {
  role: 'HOST' | 'PLAYER';
  playerId?: string;
  seatIndex?: number;
}

const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours idle expiration

export class RoomDO extends DurableObject {
  private room: StoredRoom | null = null;
  private sqlReady = false;

  constructor(ctx: DurableObjectState, env: any) {
    super(ctx, env);
    // Keep hibernated sockets alive with zero isolate wakeups on static 'ping' -> 'pong'
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong')
    );
  }

  private ensureSql() {
    if (this.sqlReady) return;
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);`
    );
    this.sqlReady = true;
  }

  private loadRoom(): StoredRoom | null {
    if (this.room) return this.room;
    this.ensureSql();
    const cursor = this.ctx.storage.sql.exec<{ v: string }>(
      `SELECT v FROM kv WHERE k = 'room' LIMIT 1;`
    );
    const row = cursor.toArray()[0];
    if (!row) return null;
    this.room = JSON.parse(row.v) as StoredRoom;
    return this.room;
  }

  private persistRoom(room: StoredRoom) {
    this.ensureSql();
    const now = Date.now();
    room.idleExpiresAt = now + ROOM_TTL_MS;
    room.stateVersion = (room.stateVersion ?? 0) + 1;
    this.room = room;
    this.ctx.storage.sql.exec(
      `INSERT INTO kv (k, v) VALUES ('room', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v;`,
      JSON.stringify(room)
    );
  }

  private async syncAlarm(room: StoredRoom | null) {
    if (!room || !room.initialized) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const nextAt = Math.min(
      room.phaseAlarmAt ?? Infinity,
      room.botAlarmAt ?? Infinity,
      room.idleExpiresAt
    );
    if (Number.isFinite(nextAt)) {
      await this.ctx.storage.setAlarm(nextAt);
    }
  }

  private scheduleBotIfNeeded(room: StoredRoom) {
    if (room.meta.status !== 'IN_GAME' || !room.gameState) {
      room.botAlarmAt = null;
      return;
    }
    const hasBots = room.players.some((p) => p.isBot && p.connected);
    if (!hasBots) {
      room.botAlarmAt = null;
      return;
    }
    const nextBotMove = pickBotAction(
      room.meta.selectedGameId,
      room.gameState,
      room.players,
      Math.random,
      room.meta.botDifficulty ?? 'normal'
    );
    room.botAlarmAt = nextBotMove
      ? Date.now() +
        getBotThinkDelayMs(
          room.meta.selectedGameId,
          room.meta.botDifficulty ?? 'normal',
          Math.random
        )
      : null;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/internal/status' && request.method === 'GET') {
      const room = this.loadRoom();
      const active =
        room !== null &&
        room.initialized &&
        Date.now() < room.idleExpiresAt;
      const takenColors = active && room ? room.players.map((p) => p.color) : [];
      return Response.json({ active, takenColors });
    }

    if (url.pathname === '/internal/init' && request.method === 'POST') {
      const { code, hostToken } = (await request.json()) as {
        code: string;
        hostToken: string;
      };
      const defaultEngine = getEngine(DEFAULT_GAME_ID);
      const now = Date.now();
      let createdRoom!: StoredRoom;

      this.ctx.storage.transactionSync(() => {
        createdRoom = {
          initialized: true,
          hostToken,
          meta: {
            code,
            status: 'LOBBY',
            selectedGameId: defaultEngine.id,
            vipPlayerId: null,
            settingsByGame: {
              [defaultEngine.id]: { ...defaultEngine.defaultSettings }
            },
            createdAt: now,
            alarmAt: null
          },
          players: [],
          playerTokens: {},
          gameState: null,
          phaseAlarmAt: null,
          botAlarmAt: null,
          idleExpiresAt: now + ROOM_TTL_MS,
          stateVersion: 1
        };
        this.persistRoom(createdRoom);
      });

      await this.syncAlarm(createdRoom);
      return Response.json({ ok: true, code });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer) {
    const text =
      typeof rawMessage === 'string'
        ? rawMessage
        : new TextDecoder().decode(rawMessage);
    if (text === 'ping') {
      ws.send('pong');
      return;
    }

    let msg: ClientMessage;
    try {
      msg = JSON.parse(text) as ClientMessage;
    } catch {
      this.send(ws, {
        type: 'ERROR',
        code: 'BAD_JSON',
        message: 'Invalid message payload.'
      });
      return;
    }

    if (msg.type === 'PING') {
      this.send(ws, { type: 'PONG', t: msg.t });
      return;
    }

    const room = this.loadRoom();
    if (!room || !room.initialized) {
      this.send(ws, {
        type: 'ERROR',
        code: 'ROOM_NOT_FOUND',
        message: 'Room does not exist or has expired.'
      });
      ws.close(4004, 'Room not found');
      return;
    }

    const attachment = (ws.deserializeAttachment() as SocketAttachment | null) ?? null;

    // Ephemeral stroke preview — pure in-memory relay to Host, zero SQLite writes!
    if (msg.type === 'STROKE_PREVIEW') {
      if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;
      const player = room.players.find((p) => p.id === attachment.playerId);
      if (!player) return;
      const capped = msg.points.slice(0, 300);
      for (const sock of this.ctx.getWebSockets()) {
        if (sock.readyState !== WebSocket.OPEN) continue;
        const att = sock.deserializeAttachment() as SocketAttachment | null;
        if (att?.role === 'HOST') {
          this.send(sock, {
            type: 'STROKE_PREVIEW',
            playerId: player.id,
            color: player.color,
            points: capped
          });
        }
      }
      return;
    }

    // Relays authenticated phone TV art grant token to Host sockets (zero SQLite write)
    if (msg.type === 'SYNC_TV_ART') {
      if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;
      const player = room.players.find((p) => p.id === attachment.playerId);
      if (!player) return;
      for (const sock of this.ctx.getWebSockets()) {
        if (sock.readyState !== WebSocket.OPEN) continue;
        const att = sock.deserializeAttachment() as SocketAttachment | null;
        if (att?.role === 'HOST') {
          this.send(sock, {
            type: 'TV_ART_GRANT',
            grantToken: msg.grantToken,
            fromName: player.name
          });
        }
      }
      return;
    }

    // Ephemeral floating emoji reaction relay to Host TV sockets (zero SQLite write)
    if (msg.type === 'SEND_REACTION') {
      if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;
      const player = room.players.find((p) => p.id === attachment.playerId);
      if (!player) return;
      const ALLOWED = ['🔥', '😂', '👏', '😱', '💀', '🎉'];
      if (!ALLOWED.includes(msg.emoji)) return;
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      for (const sock of this.ctx.getWebSockets()) {
        if (sock.readyState !== WebSocket.OPEN) continue;
        const att = sock.deserializeAttachment() as SocketAttachment | null;
        if (att?.role === 'HOST') {
          this.send(sock, {
            type: 'REACTION',
            id,
            emoji: msg.emoji,
            fromName: player.name,
            color: player.color
          });
        }
      }
      return;
    }

    let syncAfter: StoredRoom | null = null;
    let sfxAfter: SfxCue[] = [];
    let shouldBroadcast = false;
    let syncOnlySender = false;
    let senderError: { code: string; message: string } | null = null;
    const socketsToClose: { sock: WebSocket; code: number; reason: string; msg?: ServerMessage }[] = [];

    this.ctx.storage.transactionSync(() => {
      const current = this.loadRoom();
      if (!current || !current.initialized) return;

      switch (msg.type) {
        case 'JOIN_HOST': {
          if (msg.hostToken !== current.hostToken) {
            senderError = {
              code: 'INVALID_HOST_TOKEN',
              message: 'Host token mismatch for this room.'
            };
            return;
          }
          ws.serializeAttachment({ role: 'HOST' } satisfies SocketAttachment);
          this.persistRoom(current);
          syncAfter = current;
          syncOnlySender = true;
          return;
        }

        case 'JOIN_PLAYER': {
          const cleanName = msg.name.trim().slice(0, 18) || 'Player';
          const existing = current.players.find((p) => p.id === msg.playerId);
          let seatIndex = 0;

          if (existing) {
            if (current.playerTokens[existing.id] !== msg.playerToken) {
              senderError = {
                code: 'AUTH_MISMATCH',
                message: 'Seat belongs to another session.'
              };
              return;
            }
            existing.connected = true;
            if (current.meta.status === 'LOBBY') {
              existing.name = cleanName;
              existing.avatar = msg.avatar;
              const otherColors = current.players
                .filter((p) => p.id !== existing.id)
                .map((p) => p.color);
              existing.color = pickUniqueColor(msg.color, otherColors);
            }
            seatIndex = existing.seatIndex;
            const currentVip = current.players.find(
              (p) => p.id === current.meta.vipPlayerId
            );
            if (!currentVip || !currentVip.connected) {
              current.meta.vipPlayerId = existing.id;
            }

            // Replace any older open sockets for the same playerId so tabs don't fight
            for (const sock of this.ctx.getWebSockets()) {
              if (sock === ws || sock.readyState !== WebSocket.OPEN) continue;
              const att = sock.deserializeAttachment() as SocketAttachment | null;
              if (att?.role === 'PLAYER' && att.playerId === existing.id) {
                socketsToClose.push({
                  sock,
                  code: 4001,
                  reason: 'Replaced by newer session'
                });
              }
            }
          } else {
            if (current.meta.status !== 'LOBBY') {
              senderError = {
                code: 'GAME_IN_PROGRESS',
                message: 'Game already in progress. Wait for the next round!'
              };
              return;
            }
            if (current.players.length >= 12) {
              senderError = {
                code: 'ROOM_FULL',
                message: 'Room is full (12 players max).'
              };
              return;
            }
            seatIndex =
              current.players.length === 0
                ? 0
                : Math.max(...current.players.map((p) => p.seatIndex)) + 1;
            const uniqueColor = pickUniqueColor(
              msg.color,
              current.players.map((p) => p.color)
            );
            const player: Player = {
              id: msg.playerId,
              name: cleanName,
              avatar: msg.avatar,
              color: uniqueColor,
              connected: true,
              seatIndex,
              joinedAt: Date.now()
            };
            current.players.push(player);
            current.playerTokens[player.id] = msg.playerToken;
            if (!current.meta.vipPlayerId) {
              current.meta.vipPlayerId = player.id;
            }
            sfxAfter.push('join');
          }

          ws.serializeAttachment({
            role: 'PLAYER',
            playerId: msg.playerId,
            seatIndex
          } satisfies SocketAttachment);
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'UPDATE_PROFILE': {
          if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;
          if (current.meta.status !== 'LOBBY') return;
          const player = current.players.find((p) => p.id === attachment.playerId);
          if (!player) return;
          if (msg.name !== undefined) {
            player.name = msg.name.trim().slice(0, 18) || player.name;
          }
          if (msg.avatar !== undefined) player.avatar = msg.avatar;
          if (msg.color !== undefined) {
            const otherColors = new Set(
              current.players
                .filter((p) => p.id !== player.id)
                .map((p) => p.color.toLowerCase())
            );
            if (otherColors.has(msg.color.toLowerCase())) {
              senderError = {
                code: 'COLOR_TAKEN',
                message: 'That color is already taken — pick another!'
              };
              return;
            }
            player.color = msg.color;
          }
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'SELECT_GAME': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'LOBBY') return;
          const engine = getEngine(msg.gameId);
          current.meta.selectedGameId = engine.id;
          if (!current.meta.settingsByGame[engine.id]) {
            current.meta.settingsByGame[engine.id] = { ...engine.defaultSettings };
          }
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'UPDATE_SETTINGS': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'LOBBY') return;
          const engine = getEngine(msg.gameId);
          const cur = current.meta.settingsByGame[engine.id] ?? {
            ...engine.defaultSettings
          };
          current.meta.settingsByGame[engine.id] = { ...cur, ...msg.patch };
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'START_GAME': {
          if (!this.isVipOrHost(current, attachment)) {
            senderError = {
              code: 'NOT_AUTHORIZED',
              message: 'Only the VIP or Host can start the game.'
            };
            return;
          }
          const engine = getEngine(current.meta.selectedGameId);
          let activePlayers = current.players.filter((p) => p.connected);
          if (activePlayers.length < engine.minPlayers) {
            senderError = {
              code: 'NOT_ENOUGH_PLAYERS',
              message: `${engine.name} needs at least ${engine.minPlayers} players.`
            };
            return;
          }
          if (activePlayers.length > engine.maxPlayers) {
            senderError = {
              code: 'TOO_MANY_PLAYERS',
              message: `${engine.name} supports up to ${engine.maxPlayers} players (${activePlayers.length} connected).`
            };
            return;
          }

          // Auto-fill 4th seat with an AI bot when 3 players launch Chess (14×14 4-player cross)
          if (engine.id === 'chess' && activePlayers.length === 3) {
            const autoBot = createBotPlayer(current.players);
            current.players.push(autoBot);
            activePlayers = [...activePlayers, autoBot];
          }

          const settings = {
            ...engine.defaultSettings,
            ...(current.meta.settingsByGame[engine.id] ?? {})
          };
          const out = engine.createInitialState(activePlayers, settings, Math.random);
          current.meta.status = 'IN_GAME';
          current.gameState = out.state;
          sfxAfter = this.applyEngineOutputSync(current, out, ['start']);
          this.scheduleBotIfNeeded(current);
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'ADD_BOT': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'LOBBY') return;
          const engine = getEngine(current.meta.selectedGameId);
          const cap = Math.min(12, engine.maxPlayers);
          if (current.players.length >= cap) {
            senderError = {
              code: 'ROOM_FULL',
              message: `${engine.name} supports up to ${engine.maxPlayers} players.`
            };
            return;
          }
          const bot = createBotPlayer(current.players);
          current.players.push(bot);
          sfxAfter = ['join'];
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'SET_BOT_DIFFICULTY': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (!['easy', 'normal', 'smart'].includes(msg.difficulty)) return;
          current.meta.botDifficulty = msg.difficulty;
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'REMOVE_BOT': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'LOBBY') return;
          const idx = current.players.findIndex(
            (p) => p.id === msg.botId && Boolean(p.isBot)
          );
          if (idx === -1) return;
          current.players.splice(idx, 1);
          sfxAfter = ['leave'];
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'GAME_ACTION': {
          if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;
          if (current.meta.status !== 'IN_GAME' || !current.gameState) return;
          const engine = getEngine(current.meta.selectedGameId);
          try {
            const out = engine.reduce(
              current.gameState,
              { playerId: attachment.playerId, payload: msg.payload },
              current.players,
              Math.random
            );
            current.gameState = out.state;
            sfxAfter = this.applyEngineOutputSync(current, out);
            this.scheduleBotIfNeeded(current);
            this.persistRoom(current);
            syncAfter = current;
            shouldBroadcast = true;
          } catch (err: any) {
            senderError = {
              code: 'INVALID_ACTION',
              message: err?.message || 'Action not allowed right now.'
            };
          }
          return;
        }

        case 'SKIP_TURN': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'IN_GAME' || !current.gameState) return;
          const engine = getEngine(current.meta.selectedGameId);
          if (!engine.onForceSkip) return;
          const out = engine.onForceSkip(current.gameState, current.players, Math.random);
          current.gameState = out.state;
          sfxAfter = this.applyEngineOutputSync(current, out, ['turn']);
          this.scheduleBotIfNeeded(current);
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'KICK_PLAYER': {
          if (!this.isVipOrHost(current, attachment)) return;
          const idx = current.players.findIndex((p) => p.id === msg.targetPlayerId);
          if (idx === -1) return;
          const [removed] = current.players.splice(idx, 1);
          delete current.playerTokens[removed.id];

          for (const sock of this.ctx.getWebSockets()) {
            const att = sock.deserializeAttachment() as SocketAttachment | null;
            if (att?.role === 'PLAYER' && att.playerId === removed.id) {
              socketsToClose.push({
                sock,
                code: 4000,
                reason: 'Kicked',
                msg: { type: 'KICKED', reason: 'Removed from room by VIP or Host.' }
              });
            }
          }

          if (current.meta.vipPlayerId === removed.id) {
            const nextVip =
              current.players.find((p) => p.connected) ?? current.players[0] ?? null;
            current.meta.vipPlayerId = nextVip ? nextVip.id : null;
          }

          if (current.meta.status === 'IN_GAME' && current.gameState) {
            const engine = getEngine(current.meta.selectedGameId);
            if (current.players.filter((p) => p.connected).length < engine.minPlayers) {
              current.meta.status = 'LOBBY';
              current.gameState = null;
              current.phaseAlarmAt = null;
              current.meta.alarmAt = null;
              sfxAfter = ['leave'];
              this.persistRoom(current);
              syncAfter = current;
              shouldBroadcast = true;
              return;
            }
            if (engine.onPlayerRemoved) {
              const out = engine.onPlayerRemoved(
                current.gameState,
                removed.id,
                current.players,
                Math.random
              );
              current.gameState = out.state;
              sfxAfter = this.applyEngineOutputSync(current, out, ['leave']);
              this.persistRoom(current);
              syncAfter = current;
              shouldBroadcast = true;
              return;
            }
          }

          sfxAfter = ['leave'];
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'PLAY_AGAIN': {
          if (!this.isVipOrHost(current, attachment)) return;
          if (current.meta.status !== 'GAME_OVER') return;
          const engine = getEngine(current.meta.selectedGameId);
          let activePlayers = current.players.filter((p) => p.connected);
          if (activePlayers.length < engine.minPlayers) return;
          if (engine.id === 'chess' && activePlayers.length === 3) {
            const autoBot = createBotPlayer(current.players);
            current.players.push(autoBot);
            activePlayers = [...activePlayers, autoBot];
          }
          const settings = {
            ...engine.defaultSettings,
            ...(current.meta.settingsByGame[engine.id] ?? {})
          };
          const out = engine.createInitialState(activePlayers, settings, Math.random);
          current.meta.status = 'IN_GAME';
          current.gameState = out.state;
          sfxAfter = this.applyEngineOutputSync(current, out, ['start']);
          this.scheduleBotIfNeeded(current);
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }

        case 'RETURN_TO_LOBBY': {
          if (!this.isVipOrHost(current, attachment)) return;
          current.meta.status = 'LOBBY';
          current.meta.alarmAt = null;
          current.phaseAlarmAt = null;
          current.botAlarmAt = null;
          current.gameState = null;
          current.players = current.players.filter((p) => p.connected);
          if (!current.players.some((p) => p.id === current.meta.vipPlayerId && !p.isBot)) {
            current.meta.vipPlayerId =
              current.players.find((p) => !p.isBot)?.id ?? current.players[0]?.id ?? null;
          }
          this.persistRoom(current);
          syncAfter = current;
          shouldBroadcast = true;
          return;
        }
      }
    });

    for (const item of socketsToClose) {
      if (item.msg) this.send(item.sock, item.msg);
      try {
        item.sock.close(item.code, item.reason);
      } catch {
        // ignore already closed
      }
    }

    if (senderError) {
      this.send(ws, {
        type: 'ERROR',
        code: (senderError as { code: string; message: string }).code,
        message: (senderError as { code: string; message: string }).message
      });
      return;
    }

    if (syncAfter) {
      await this.syncAlarm(syncAfter);
      if (sfxAfter.length > 0) {
        this.sendSfxToHosts(sfxAfter);
      }
      if (syncOnlySender) {
        this.sendSyncToSocket(ws, syncAfter, { role: 'HOST' });
      } else if (shouldBroadcast) {
        this.broadcastSync(syncAfter);
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.handleDisconnect(ws);
  }

  async alarm(alarmInfo?: { retryCount?: number }) {
    let shouldDelete = false;
    let syncAfter: StoredRoom | null = null;
    let sfxAfter: SfxCue[] = [];

    this.ctx.storage.transactionSync(() => {
      const current = this.loadRoom();
      if (!current || !current.initialized) return;

      const now = Date.now();
      if (
        now >= current.idleExpiresAt - 100 &&
        this.ctx.getWebSockets().filter((s) => s.readyState === WebSocket.OPEN).length === 0
      ) {
        shouldDelete = true;
        this.room = null;
        return;
      }

      if (
        current.meta.status === 'IN_GAME' &&
        current.gameState &&
        current.phaseAlarmAt !== null &&
        now >= current.phaseAlarmAt - 100
      ) {
        current.phaseAlarmAt = null;
        current.meta.alarmAt = null;

        if ((alarmInfo?.retryCount ?? 0) >= 2) {
          this.persistRoom(current);
          syncAfter = current;
          return;
        }

        const engine = getEngine(current.meta.selectedGameId);
        if (engine.onTimer) {
          try {
            const out = engine.onTimer(current.gameState, current.players, Math.random);
            current.gameState = out.state;
            sfxAfter = this.applyEngineOutputSync(current, out);
          } catch {
            // Fence timer errors so DO alarm doesn't enter infinite retry backoff
          }
        }
        this.scheduleBotIfNeeded(current);
        this.persistRoom(current);
        syncAfter = current;
        return;
      }

      if (
        current.meta.status === 'IN_GAME' &&
        current.gameState &&
        current.botAlarmAt !== null &&
        current.botAlarmAt !== undefined &&
        now >= current.botAlarmAt - 100
      ) {
        current.botAlarmAt = null;
        const botAction = pickBotAction(
          current.meta.selectedGameId,
          current.gameState,
          current.players,
          Math.random,
          current.meta.botDifficulty ?? 'normal'
        );
        if (botAction) {
          const engine = getEngine(current.meta.selectedGameId);
          try {
            const out = engine.reduce(
              current.gameState,
              botAction,
              current.players,
              Math.random
            );
            current.gameState = out.state;
            sfxAfter = this.applyEngineOutputSync(current, out);
          } catch {
            // Ignore transient bot move errors cleanly
          }
        }
        this.scheduleBotIfNeeded(current);
        this.persistRoom(current);
        syncAfter = current;
        return;
      }

      // Otherwise simply re-arm remaining alarms
      syncAfter = current;
    });

    if (shouldDelete) {
      await this.ctx.storage.deleteAll();
      return;
    }

    if (syncAfter) {
      await this.syncAlarm(syncAfter);
      if (sfxAfter.length > 0 && shouldBroadcastNeeded(sfxAfter, syncAfter)) {
        this.sendSfxToHosts(sfxAfter);
      }
      this.broadcastSync(syncAfter);
    }
  }

  private async handleDisconnect(ws: WebSocket) {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment || attachment.role !== 'PLAYER' || !attachment.playerId) return;

    let syncAfter: StoredRoom | null = null;
    this.ctx.storage.transactionSync(() => {
      const current = this.loadRoom();
      if (!current) return;

      const stillConnected = this.ctx.getWebSockets().some((other) => {
        if (other === ws || other.readyState !== WebSocket.OPEN) return false;
        const att = other.deserializeAttachment() as SocketAttachment | null;
        return att?.role === 'PLAYER' && att.playerId === attachment.playerId;
      });
      if (stillConnected) return;

      const player = current.players.find((p) => p.id === attachment.playerId);
      if (!player) return;
      player.connected = false;

      if (current.meta.vipPlayerId === player.id) {
        const nextVip = current.players.find((p) => p.connected && p.id !== player.id);
        if (nextVip) {
          current.meta.vipPlayerId = nextVip.id;
        }
      }

      this.persistRoom(current);
      syncAfter = current;
    });

    if (syncAfter) {
      await this.syncAlarm(syncAfter);
      this.sendSfxToHosts(['leave']);
      this.broadcastSync(syncAfter);
    }
  }

  private isVipOrHost(room: StoredRoom, attachment: SocketAttachment | null): boolean {
    if (!attachment) return false;
    if (attachment.role === 'HOST') return true;
    return (
      attachment.role === 'PLAYER' &&
      Boolean(attachment.playerId) &&
      attachment.playerId === room.meta.vipPlayerId
    );
  }

  private applyEngineOutputSync(
    room: StoredRoom,
    out: EngineOutput<any>,
    prefixSfx: SfxCue[] = []
  ): SfxCue[] {
    const engine = getEngine(room.meta.selectedGameId);
    const winners = engine.getWinners?.(out.state) ?? null;
    const allSfx = [...prefixSfx, ...(out.sfx ?? [])];

    if (winners && winners.length > 0) {
      if (room.meta.status !== 'GAME_OVER') {
        const wins = { ...(room.meta.winsByPlayer ?? {}) };
        for (const wid of winners) {
          wins[wid] = (wins[wid] ?? 0) + 1;
        }
        room.meta.winsByPlayer = wins;
      }
      room.meta.status = 'GAME_OVER';
      room.phaseAlarmAt = null;
      room.botAlarmAt = null;
      room.meta.alarmAt = null;
      if (!allSfx.includes('win')) allSfx.push('win');
    } else if (out.scheduleAlarmMs === null) {
      room.phaseAlarmAt = null;
      room.meta.alarmAt = null;
    } else if (typeof out.scheduleAlarmMs === 'number' && out.scheduleAlarmMs > 0) {
      const targetAt = Date.now() + out.scheduleAlarmMs;
      room.phaseAlarmAt = targetAt;
      room.meta.alarmAt = targetAt;
    }

    return allSfx;
  }

  private broadcastSync(room: StoredRoom) {
    for (const sock of this.ctx.getWebSockets()) {
      if (sock.readyState !== WebSocket.OPEN) continue;
      const att = sock.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      this.sendSyncToSocket(sock, room, att);
    }
  }

  private sendSyncToSocket(ws: WebSocket, room: StoredRoom, att: SocketAttachment) {
    const engine = getEngine(room.meta.selectedGameId);
    const hasState =
      (room.meta.status === 'IN_GAME' || room.meta.status === 'GAME_OVER') &&
      room.gameState !== null;

    const publicState = hasState
      ? engine.getPublicView(room.gameState, room.players)
      : null;
    const privateState =
      hasState && att.role === 'PLAYER' && att.playerId
        ? engine.getPrivateView(room.gameState, att.playerId, room.players)
        : null;
    const winners = hasState ? engine.getWinners?.(room.gameState) ?? null : null;

    this.send(ws, {
      type: 'ROOM_SYNC',
      meta: room.meta,
      players: room.players,
      publicState,
      privateState,
      winners,
      you: {
        role: att.role,
        playerId: att.playerId
      }
    });
  }

  private sendSfxToHosts(cues: SfxCue[]) {
    if (cues.length === 0) return;
    for (const sock of this.ctx.getWebSockets()) {
      if (sock.readyState !== WebSocket.OPEN) continue;
      const att = sock.deserializeAttachment() as SocketAttachment | null;
      if (att?.role === 'HOST') {
        this.send(sock, { type: 'SFX_EVENTS', cues });
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Closed socket cleanup handled by close/error handlers
    }
  }
}

function shouldBroadcastNeeded(sfx: SfxCue[], room: StoredRoom): boolean {
  return sfx.length > 0 && room.initialized;
}
