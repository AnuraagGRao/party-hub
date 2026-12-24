import type { GameEngineModule } from './engine.ts';
import { pickUniqueColor, type BotDifficulty, type BotPersonality, type Player } from './protocol.ts';
import { getEngine } from './serverRegistry.ts';
import { CARD_METADATA } from './games/exploding-babes/types.ts';
import { PROPERTY_COLORS, type Card as DealCard } from './games/monopoly-deal/types.ts';
import type { UnoColor } from './games/uno/types.ts';
import {
  pickBackgammonMove,
  pickBattleshipShot,
  pickCheckersMove,
  pickChessMove,
  pickConnect4Col,
  pickMoneyBuy,
  pickMorrisMove,
  pickMorrisPlace,
  pickMorrisRemove,
  pickPegJump,
  pickTravelUseTicket,
  selectScoredMove
} from './botHeuristics.ts';

const BOT_PERSONAS: {
  name: string;
  avatar: string;
  color: string;
  personality: BotPersonality;
}[] = [
  { name: 'Koji Bot', avatar: '🦊', color: '#22d3ee', personality: 'strategist' },
  { name: 'Mochi Bot', avatar: '🐉', color: '#f472b6', personality: 'cautious' },
  { name: 'Kai Bot', avatar: '👾', color: '#a78bfa', personality: 'chaotic' },
  { name: 'Nova Bot', avatar: '⚡', color: '#fbbf24', personality: 'aggressive' },
  { name: 'Vex Bot', avatar: '🔥', color: '#fb7185', personality: 'aggressive' },
  { name: 'Luna Bot', avatar: '🦉', color: '#34d399', personality: 'strategist' }
];

export function createBotPlayer(existingPlayers: Player[]): Player {
  const usedNames = new Set(existingPlayers.map((p) => p.name));
  const persona =
    BOT_PERSONAS.find((b) => !usedNames.has(b.name)) ??
    BOT_PERSONAS[existingPlayers.length % BOT_PERSONAS.length];

  let botIdx = 1;
  while (existingPlayers.some((p) => p.id === `bot_${botIdx}`)) {
    botIdx++;
  }

  const seatIndex =
    existingPlayers.length === 0
      ? 0
      : Math.max(...existingPlayers.map((p) => p.seatIndex)) + 1;

  const uniqueColor = pickUniqueColor(
    persona.color,
    existingPlayers.map((p) => p.color)
  );

  return {
    id: `bot_${botIdx}`,
    name: usedNames.has(persona.name) ? `${persona.name} ${botIdx}` : persona.name,
    avatar: persona.avatar,
    color: uniqueColor,
    connected: true,
    seatIndex,
    joinedAt: Date.now(),
    isBot: true,
    botPersonality: persona.personality
  };
}

export function isBotPlayer(players: Player[], playerId: string | undefined | null): boolean {
  if (!playerId) return false;
  return Boolean(players.find((p) => p.id === playerId && p.isBot));
}

function getPersonality(players: Player[], botId: string): BotPersonality {
  return players.find((p) => p.id === botId)?.botPersonality ?? 'strategist';
}

function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Natural human-like TV pacing: quick on simple rolls/draws, slightly longer on
 * card actions and deep strategy moves so living-room viewers can follow along.
 */
export function getBotThinkDelayMs(
  gameId: string,
  difficulty: BotDifficulty = 'normal',
  rng: () => number = Math.random
): number {
  const base =
    difficulty === 'smart'
      ? 720
      : difficulty === 'easy'
      ? 880
      : 800;
  const isThoughtful = [
    'chess',
    'checkers',
    'nine-mens-morris',
    'backgammon',
    'connect4',
    'exploding-babes',
    'monopoly-deal',
    'codenames'
  ].includes(gameId);
  const extra = isThoughtful ? 280 : 80;
  const jitter = Math.floor(rng() * 340);
  return base + extra + jitter;
}

/**
 * Selects the next legal move for a bot player in the active game,
 * or returns null when no bot needs to act right now.
 */
export function pickBotAction(
  gameId: string,
  state: any,
  players: Player[],
  rng: () => number,
  difficulty: BotDifficulty = 'normal'
): { playerId: string; payload: unknown } | null {
  if (!state) return null;
  const engine: GameEngineModule = getEngine(gameId);
  if (engine.getWinners?.(state)) return null;

  const pub = engine.getPublicView(state, players);
  const botIds = new Set(players.filter((p) => p.isBot && p.connected).map((p) => p.id));
  if (botIds.size === 0) return null;

  switch (gameId) {
    case 'ludo': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (priv.movableTokenIds?.length > 0) {
        const personality = getPersonality(players, cur);
        const me = pub.players?.find((p: any) => p.playerId === cur);
        const roll = pub.lastRoll ?? 1;
        const scored = (priv.movableTokenIds as number[]).map((tid) => {
          const tok = me?.tokens?.find((t: any) => t.id === tid);
          const prog = tok?.progress ?? -1;
          let score = prog + 10;
          if (prog === -1 && roll === 6) score += 95; // Deploy from yard!
          if (prog >= 0 && prog + roll === 56) score += 200; // Home goal!
          if (prog >= 0 && prog + roll >= 51) score += 70; // Safe home stretch!
          return { item: tid, score };
        });
        return {
          playerId: cur,
          payload: {
            type: 'MOVE_TOKEN',
            tokenId: selectScoredMove(scored, difficulty, personality, rng)
          }
        };
      }
      return null;
    }

    case 'snakes-ladders': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      return null;
    }

    case 'connect4': {
      if (pub.phase === 'ROUND_END') {
        if (pub.playerIds.every((id: string) => botIds.has(id))) {
          return { playerId: pub.playerIds[0], payload: { type: 'NEXT_ROUND' } };
        }
        return null;
      }
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const opp = pub.playerIds.find((id: string) => id !== cur) ?? '';
      const col = pickConnect4Col(
        pub.board,
        cur,
        opp,
        difficulty,
        getPersonality(players, cur),
        rng
      );
      return { playerId: cur, payload: { type: 'DROP_DISC', col } };
    }

    case 'battleship': {
      if (pub.phase === 'SETUP') {
        for (const p of players) {
          if (!botIds.has(p.id)) continue;
          if (!pub.ready?.[p.id]) {
            const priv = engine.getPrivateView(state, p.id, players);
            if (!priv.myShips || priv.myShips.length < 5) {
              return { playerId: p.id, payload: { type: 'AUTO_PLACE' } };
            }
            return { playerId: p.id, payload: { type: 'READY_FLEET' } };
          }
        }
        return null;
      }
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const shot = pickBattleshipShot(
        priv.myShotsGrid ?? [],
        difficulty,
        getPersonality(players, cur),
        rng
      );
      if (!shot) return null;
      return { playerId: cur, payload: { type: 'FIRE_SHOT', row: shot[0], col: shot[1] } };
    }

    case 'uno': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const personality = getPersonality(players, cur);
      if (priv.canCallUno && !pub.unoCalledIds.includes(cur)) {
        return { playerId: cur, payload: { type: 'CALL_UNO' } };
      }
      if (priv.playableCardIds?.length > 0) {
        const hand: any[] = priv.myHand ?? [];
        const colors: UnoColor[] = ['red', 'cyan', 'amber', 'emerald'];
        const counts: Record<UnoColor, number> = { red: 0, cyan: 0, amber: 0, emerald: 0 };
        for (const c of hand) {
          if (c.color !== 'wild') counts[c.color as UnoColor]++;
        }
        const bestColor = colors.sort((a, b) => counts[b] - counts[a])[0];

        const scored = (priv.playableCardIds as string[]).map((cid) => {
          const card = hand.find((c) => c.id === cid);
          let score = 20;
          if (card?.kind === 'draw2' || card?.kind === 'skip' || card?.kind === 'reverse') {
            score += personality === 'aggressive' ? 50 : 35;
          } else if (card?.color === 'wild') {
            // Save Wild +4 unless needed or aggressive!
            score += card.kind === 'wild4' ? (personality === 'aggressive' ? 18 : -10) : -4;
          } else if (card?.color === bestColor) {
            score += 25;
          }
          return { item: cid, score };
        });
        const cardId = selectScoredMove(scored, difficulty, personality, rng);
        return {
          playerId: cur,
          payload: { type: 'PLAY_CARD', cardId, chosenColor: bestColor }
        };
      }
      if (priv.canDraw) return { playerId: cur, payload: { type: 'DRAW_CARD' } };
      if (priv.canPass) return { playerId: cur, payload: { type: 'PASS_TURN' } };
      return null;
    }

    case 'monopoly-deal': {
      if (pub.phase === 'PENDING_ACTION' && pub.pendingAction) {
        const respId = pub.pendingAction.responderId ?? pub.pendingAction.targetPlayerId;
        if (!botIds.has(respId)) return null;
        const priv = engine.getPrivateView(state, respId, players);
        const pers = getPersonality(players, respId);
        const jsnChance = difficulty === 'easy' ? 0.35 : pers === 'cautious' ? 0.9 : 0.78;
        if (priv.hasJustSayNo && rng() < jsnChance) {
          return { playerId: respId, payload: { type: 'PLAY_JUST_SAY_NO' } };
        }
        return { playerId: respId, payload: { type: 'ACCEPT_ACTION' } };
      }
      if (pub.phase === 'DEBT_DUE' && pub.currentDebt) {
        const respId = pub.currentDebt.responderId ?? pub.currentDebt.debtorId;
        if (!botIds.has(respId)) return null;
        const priv = engine.getPrivateView(state, respId, players);
        if ((pub.currentDebt.counterCount ?? 0) % 2 === 1) {
          return { playerId: respId, payload: { type: 'ACCEPT_ACTION' } };
        }
        if (priv.hasJustSayNo && pub.currentDebt.amount >= 4 && rng() < (difficulty === 'smart' ? 0.8 : 0.55)) {
          return { playerId: respId, payload: { type: 'PLAY_JUST_SAY_NO' } };
        }
        // Pay with lowest-value spare bank cards first before sacrificing properties!
        const bankSorted = [...(priv.myBank ?? [])].sort((a: DealCard, b: DealCard) => a.value - b.value);
        const propsSorted = (Object.values(priv.myProperties ?? {}).flat() as DealCard[]).sort(
          (a, b) => a.value - b.value
        );
        const owned: DealCard[] = [...bankSorted, ...propsSorted];
        const chosen: string[] = [];
        let sum = 0;
        for (const c of owned) {
          if (sum >= pub.currentDebt.amount) break;
          chosen.push(c.id);
          sum += c.value;
        }
        return { playerId: respId, payload: { type: 'PAY_DEBT', cardIds: chosen } };
      }
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (pub.phase === 'DISCARD') {
        const sorted = [...(priv.myHand ?? [])].sort((a: DealCard, b: DealCard) => a.value - b.value);
        const ids = sorted.slice(0, priv.mustDiscardCount).map((c: DealCard) => c.id);
        return { playerId: cur, payload: { type: 'DISCARD_CARDS', cardIds: ids } };
      }
      if (pub.playsRemaining > 0 && priv.myHand?.length > 0) {
        const hand: DealCard[] = priv.myHand;
        const passGo = hand.find((c) => c.action === 'pass_go');
        if (passGo) {
          return { playerId: cur, payload: { type: 'PLAY_ACTION', cardId: passGo.id } };
        }
        const prop = hand.find((c) => c.kind === 'property');
        if (prop) {
          const targetCol =
            prop.color ??
            PROPERTY_COLORS.find((col) => (priv.myProperties[col]?.length ?? 0) > 0) ??
            'brown';
          return {
            playerId: cur,
            payload: { type: 'PLAY_PROPERTY', cardId: prop.id, color: targetCol }
          };
        }
        const opponents = pub.players.filter((p: any) => p.playerId !== cur);
        const richOpp = opponents.sort((a: any, b: any) => b.bankTotal - a.bankTotal)[0];
        const bday = hand.find((c) => c.action === 'birthday' || c.action === 'debt_collector');
        if (bday && richOpp) {
          return {
            playerId: cur,
            payload: {
              type: 'PLAY_ACTION',
              cardId: bday.id,
              targetPlayerId: richOpp.playerId
            }
          };
        }
        const money = hand.find((c) => c.kind === 'money' || c.action === 'just_say_no');
        if (money) {
          return { playerId: cur, payload: { type: 'PLAY_TO_BANK', cardId: money.id } };
        }
      }
      return { playerId: cur, payload: { type: 'END_TURN' } };
    }

    case 'exploding-babes': {
      // 1. Check urgent bot responses first
      for (const p of players) {
        if (!botIds.has(p.id)) continue;
        const priv = engine.getPrivateView(state, p.id, players);
        if (priv.mustDefuse) {
          const defuse = priv.myHand.find((c: any) => c.type === 'defuse');
          if (defuse) {
            const depth =
              difficulty === 'smart'
                ? rng() < 0.7
                  ? 0
                  : 1
                : rng() < 0.4
                ? 0
                : 'random';
            return {
              playerId: p.id,
              payload: { type: 'DEFUSE_BOMB', cardId: defuse.id, depth }
            };
          }
        }
        if (priv.mustInsertImploding) {
          return {
            playerId: p.id,
            payload: { type: 'IMPLODING_INSERT', depth: 0 }
          };
        }
        if (priv.mustBuryCard) {
          return { playerId: p.id, payload: { type: 'BURY_CARD', depth: 'random' } };
        }
        if (priv.mustAlterFutureCards) {
          const ordered = [...priv.mustAlterFutureCards]
            .sort((a: any, b: any) => (a.type === 'bomb' ? 1 : -1) - (b.type === 'bomb' ? 1 : -1))
            .map((c: any) => c.id);
          return {
            playerId: p.id,
            payload: { type: 'ALTER_FUTURE_REORDER', orderedIds: ordered }
          };
        }
        if (priv.mustGiveFavor && priv.myHand.length > 0) {
          const sorted = [...priv.myHand].sort((a: any, b: any) => {
            const rank = (t: string) => (t === 'defuse' ? 10 : t === 'nope' ? 8 : t === 'skip' ? 6 : 1);
            return rank(a.type) - rank(b.type);
          });
          return {
            playerId: p.id,
            payload: { type: 'GIVE_FAVOR_CARD', cardId: sorted[0].id }
          };
        }
      }

      // 2. Smart bot NOPE during NOPE_WINDOW
      if (pub.phase === 'NOPE_WINDOW' && pub.pendingAction && !pub.pendingAction.noped) {
        for (const p of players) {
          if (!botIds.has(p.id) || p.id === pub.pendingAction.actorId) continue;
          const pers = getPersonality(players, p.id);
          const priv = engine.getPrivateView(state, p.id, players);
          if (priv.canPlayNope) {
            const targetedMe = pub.pendingAction.targetId === p.id;
            const nopeProb = targetedMe
              ? difficulty === 'smart'
                ? 0.9
                : 0.7
              : pers === 'chaotic'
              ? 0.35
              : difficulty === 'smart'
              ? 0.12
              : 0.2;
            if (rng() < nopeProb) {
              const nope = priv.myHand.find((c: any) => c.type === 'nope');
              if (nope) {
                return { playerId: p.id, payload: { type: 'PLAY_NOPE', cardId: nope.id } };
              }
            }
          }
        }
        return null;
      }

      // 3. Active bot turn
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const pers = getPersonality(players, cur);
      const priv = engine.getPrivateView(state, cur, players);
      const opponents = pub.turnOrder.filter(
        (id: string) => id !== cur && !pub.eliminatedIds.includes(id)
      );
      const biggestOpp = [...opponents].sort(
        (a: string, b: string) => (pub.handCounts?.[b] ?? 0) - (pub.handCounts?.[a] ?? 0)
      )[0];

      const topIsDanger =
        pub.topCardFaceUp ||
        (priv.peekTopThree?.[0] &&
          (priv.peekTopThree[0].type === 'bomb' || priv.peekTopThree[0].type === 'imploding_babe'));

      const bombRisk = pub.drawPileCount > 0 ? pub.bombsInDeckCount / pub.drawPileCount : 0;

      if (priv.canPlayCards && (topIsDanger || (bombRisk > 0.25 && pers === 'cautious') || rng() < 0.55)) {
        const escapeCard = priv.myHand.find((c: any) =>
          ['skip', 'super_skip', 'reverse', 'attack', 'draw_bottom', 'swap_top_bottom', 'shuffle'].includes(c.type)
        );
        if (escapeCard && (topIsDanger || (bombRisk > 0.28 && rng() < 0.7))) {
          return { playerId: cur, payload: { type: 'PLAY_CARD', cardId: escapeCard.id } };
        }

        const peekCard = priv.myHand.find((c: any) =>
          ['peek', 'see_future_5', 'alter_future_3'].includes(c.type)
        );
        if (peekCard && !priv.peekTopThree?.length && (bombRisk > 0.12 || rng() < 0.6)) {
          return { playerId: cur, payload: { type: 'PLAY_CARD', cardId: peekCard.id } };
        }

        const targeted = priv.myHand.find((c: any) =>
          (c.type === 'targeted_attack' || c.type === 'favor') && opponents.length > 0
        );
        if (targeted && (topIsDanger || rng() < (pers === 'aggressive' ? 0.7 : 0.45))) {
          return {
            playerId: cur,
            payload: {
              type: 'PLAY_CARD',
              cardId: targeted.id,
              targetPlayerId: biggestOpp ?? pickRandom(opponents, rng)
            }
          };
        }

        if (opponents.length > 0) {
          const babes = priv.myHand.filter((c: any) => CARD_METADATA[c.type as keyof typeof CARD_METADATA]?.isBabe);
          for (let i = 0; i < babes.length; i++) {
            for (let j = i + 1; j < babes.length; j++) {
              if (
                babes[i].type === babes[j].type ||
                babes[i].type === 'feral_babe' ||
                babes[j].type === 'feral_babe'
              ) {
                return {
                  playerId: cur,
                  payload: {
                    type: 'PLAY_PAIR',
                    cardIds: [babes[i].id, babes[j].id],
                    targetPlayerId: biggestOpp ?? pickRandom(opponents, rng)
                  }
                };
              }
            }
          }
        }
      }

      if (priv.canDraw) {
        return { playerId: cur, payload: { type: 'DRAW_CARD' } };
      }
      return null;
    }

    case 'chameleon': {
      if (pub.phase === 'CLUES' && pub.currentSpeakerId && botIds.has(pub.currentSpeakerId)) {
        return { playerId: pub.currentSpeakerId, payload: { type: 'DONE_CLUE' } };
      }
      if (pub.phase === 'VOTING') {
        for (const idItem of pub.turnOrder) {
          if (!botIds.has(idItem)) continue;
          const priv = engine.getPrivateView(state, idItem, players);
          if (!priv.myVote) {
            const others = pub.turnOrder.filter((x: string) => x !== idItem);
            return {
              playerId: idItem,
              payload: { type: 'CAST_VOTE', targetPlayerId: pickRandom(others, rng) }
            };
          }
        }
      }
      if (pub.phase === 'CHAMELEON_GUESS' && pub.revealedChameleonId && botIds.has(pub.revealedChameleonId)) {
        return {
          playerId: pub.revealedChameleonId,
          payload: { type: 'GUESS_WORD', wordIndex: Math.floor(rng() * 16) }
        };
      }
      return null;
    }

    case 'fake-artist': {
      if (pub.phase === 'DRAWING' && pub.currentDrawerId && botIds.has(pub.currentDrawerId)) {
        const cx = 200 + Math.floor(rng() * 500);
        const cy = 200 + Math.floor(rng() * 500);
        return {
          playerId: pub.currentDrawerId,
          payload: {
            type: 'SUBMIT_STROKE',
            points: [
              { x: cx, y: cy },
              { x: cx + Math.floor((rng() - 0.5) * 180), y: cy + Math.floor((rng() - 0.5) * 180) }
            ]
          }
        };
      }
      if (pub.phase === 'VOTING') {
        for (const idItem of pub.turnOrder) {
          if (!botIds.has(idItem)) continue;
          const priv = engine.getPrivateView(state, idItem, players);
          if (!priv.myVote) {
            const others = pub.turnOrder.filter((x: string) => x !== idItem);
            return {
              playerId: idItem,
              payload: { type: 'CAST_VOTE', targetPlayerId: pickRandom(others, rng) }
            };
          }
        }
      }
      if (pub.phase === 'FAKE_GUESS' && pub.revealedFakeArtistId && botIds.has(pub.revealedFakeArtistId)) {
        return {
          playerId: pub.revealedFakeArtistId,
          payload: { type: 'GUESS_SUBJECT', guess: 'Star' }
        };
      }
      return null;
    }

    case 'codenames': {
      if (pub.phase === 'GIVE_CLUE') {
        const spyId = pub.spymasters[pub.activeTeam];
        if (!spyId || !botIds.has(spyId)) return null;
        return {
          playerId: spyId,
          payload: { type: 'SUBMIT_CLUE', word: 'SPARK', count: 1 }
        };
      }
      if (pub.phase === 'GUESSING') {
        const teamIds: string[] = pub.teams[pub.activeTeam];
        const spyId = pub.spymasters[pub.activeTeam];
        const opId = teamIds.find((x) => x !== spyId);
        if (!opId || !botIds.has(opId)) return null;
        const unrevealed = pub.board
          .map((c: any, idx: number) => (!c.revealed ? idx : -1))
          .filter((idx: number) => idx >= 0);
        if (unrevealed.length === 0 || rng() < 0.35) {
          return { playerId: opId, payload: { type: 'END_GUESSING' } };
        }
        return {
          playerId: opId,
          payload: { type: 'TAP_CARD', index: pickRandom(unrevealed, rng) }
        };
      }
      return null;
    }

    case 'chess': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (!priv.legalMoves?.length) return null;
      const chosen = pickChessMove(
        pub,
        priv.legalMoves,
        priv.myColor ?? 'w',
        difficulty,
        getPersonality(players, cur),
        rng
      );
      return {
        playerId: cur,
        payload: {
          type: 'MOVE_PIECE',
          from: chosen.from,
          to: chosen.to,
          ...(chosen.needsPromotion ? { promotion: 'q' } : {})
        }
      };
    }

    case 'checkers': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (!priv.legalMoves?.length) return null;
      const chosen = pickCheckersMove(
        pub,
        priv.legalMoves,
        priv.myColor ?? 'r',
        difficulty,
        getPersonality(players, cur),
        rng
      );
      return {
        playerId: cur,
        payload: { type: 'MOVE_PIECE', from: chosen.from, to: chosen.to }
      };
    }

    case 'nine-mens-morris': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const pers = getPersonality(players, cur);
      if (pub.phase === 'REMOVE' && priv.removableNodes?.length > 0) {
        return {
          playerId: cur,
          payload: {
            type: 'REMOVE_PIECE',
            node: pickMorrisRemove(pub.nodes, priv.removableNodes, difficulty, pers, rng)
          }
        };
      }
      if (pub.phase === 'PLACE') {
        return {
          playerId: cur,
          payload: {
            type: 'PLACE_PIECE',
            node: pickMorrisPlace(pub.nodes, priv.myColor ?? 'w', difficulty, pers, rng)
          }
        };
      }
      if (pub.phase === 'MOVE' && priv.movableFromNodes?.length > 0) {
        const mv = pickMorrisMove(
          pub.nodes,
          priv.movableFromNodes,
          Boolean(priv.canFly),
          priv.myColor ?? 'w',
          difficulty,
          pers,
          rng
        );
        if (!mv) return null;
        return {
          playerId: cur,
          payload: { type: 'MOVE_PIECE', from: mv.from, to: mv.to }
        };
      }
      return null;
    }

    case 'peg-solitaire': {
      for (const id of pub.playerOrder) {
        if (!botIds.has(id)) continue;
        const priv = engine.getPrivateView(state, id, players);
        if (priv.myBoard && !priv.myBoard.finished && priv.legalMoves?.length > 0) {
          const mv = pickPegJump(
            priv.myBoard.board,
            priv.legalMoves,
            difficulty,
            getPersonality(players, id),
            rng
          );
          return {
            playerId: id,
            payload: { type: 'JUMP_PEG', fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC }
          };
        }
      }
      return null;
    }

    case 'backgammon': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (priv.legalMoves?.length > 0) {
        const mv = pickBackgammonMove(
          pub,
          priv.legalMoves,
          priv.myColor ?? 'w',
          difficulty,
          getPersonality(players, cur),
          rng
        );
        return {
          playerId: cur,
          payload: { type: 'MOVE_CHECKER', from: mv.from, to: mv.to, die: mv.die }
        };
      }
      return null;
    }

    case 'travel-game': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const pers = getPersonality(players, cur);
      if (priv.canClearDetour) {
        return { playerId: cur, payload: { type: 'CLEAR_DETOUR' } };
      }
      if (priv.mustSkipDetour) return { playerId: cur, payload: { type: 'SKIP_DETOUR' } };
      if (priv.canRoll) {
        const useTicket =
          priv.canUseTicket &&
          pickTravelUseTicket(priv.me?.pos ?? 0, priv.me?.tickets ?? 0, pers, rng);
        return { playerId: cur, payload: { type: 'ROLL_DICE', useTicket } };
      }
      return null;
    }

    case 'money-game': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const pers = getPersonality(players, cur);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (
        priv.canBuyTile &&
        pickMoneyBuy(
          priv.me?.cash ?? 0,
          priv.canBuyTile.price ?? 0,
          priv.canBuyTile.group,
          pub.owned ?? {},
          cur,
          pers
        )
      ) {
        return { playerId: cur, payload: { type: 'BUY_PROPERTY' } };
      }
      if (pub.phase === 'BUY_OR_PASS') return { playerId: cur, payload: { type: 'SKIP_BUY' } };
      if (priv.canUpgradeTile && (priv.me?.cash ?? 0) >= 180) {
        return { playerId: cur, payload: { type: 'UPGRADE_PROPERTY' } };
      }
      if (priv.canEndTurn) return { playerId: cur, payload: { type: 'END_TURN' } };
      return null;
    }

    case 'drive-your-car': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const pers = getPersonality(players, cur);
      const myPos = priv.me?.pos ?? 0;
      const scoredLanes = [0, 1, 2].map((l) => {
        const ahead = priv.aheadTiles?.[l] ?? [];
        let s = 0;
        for (let i = 0; i < Math.min(5, ahead.length); i++) {
          const weight = 5 - i;
          if (ahead[i] === 'boost') s += 4 * weight;
          else if (ahead[i] === 'pit') s += (priv.me?.fuel ?? 5) <= 3 ? 4 * weight : 1.5 * weight;
          else if (ahead[i] === 'fuel') s += (priv.me?.fuel ?? 5) <= 3 ? 3.5 * weight : 1 * weight;
          else if (ahead[i] === 'hazard') s -= 3.8 * weight;
        }
        return { item: l, score: s };
      });
      const lane = selectScoredMove(scoredLanes, difficulty, pers, rng);
      const nearFinish = myPos >= 17;
      const turbo =
        priv.canTurbo &&
        (nearFinish || (pers === 'aggressive' ? rng() < 0.7 : rng() < 0.45));
      return { playerId: cur, payload: { type: 'DRIVE_TURN', lane, turbo } };
    }

    case 'crossfire-protocol': {
      const order: string[] = pub.playerOrder ?? [];
      const botOrder = order.filter((id) => botIds.has(id));
      if (botOrder.length === 0) return null;
      const actorId = botOrder[pub.tick % botOrder.length];
      const priv = engine.getPrivateView(state, actorId, players);
      if (!priv.alive && priv.canRespawn) {
        return { playerId: actorId, payload: { type: 'RESPAWN' } };
      }
      if (!priv.alive) return null;
      if ((priv.ammo ?? 0) <= 0) {
        return { playerId: actorId, payload: { type: 'RELOAD' } };
      }
      const me = pub.players?.[actorId];
      if (!me) return null;
      const enemies = order
        .filter((id) => id !== actorId && pub.players?.[id]?.alive)
        .map((id) => ({ id, p: pub.players[id] }))
        .sort(
          (a, b) =>
            Math.hypot(a.p.x - me.x, a.p.y - me.y) -
            Math.hypot(b.p.x - me.x, b.p.y - me.y)
        );
      if (enemies.length === 0) {
        return { playerId: actorId, payload: { type: 'BOT_TICK' } };
      }
      const target = enemies[0];
      return {
        playerId: actorId,
        payload: {
          type: 'FIRE',
          targetX: target.p.x,
          targetY: target.p.y,
          hitPlayerId: target.id
        }
      };
    }

    case 'neon-drift-arena': {
      if (pub.phase === 'ROUND_OVER') {
        const id = pub.playerOrder.find((pid: string) => botIds.has(pid));
        return id ? { playerId: id, payload: { type: 'NEXT_ROUND' } } : null;
      }
      if (pub.phase !== 'PLAYING') return null;
      const aliveBots = pub.playerOrder.filter(
        (pid: string) => botIds.has(pid) && pub.players?.[pid]?.alive
      );
      if (aliveBots.length === 0) return null;
      const actorId = aliveBots[pub.tick % aliveBots.length];
      const me = pub.players[actorId];
      if (!me) return null;

      const rivals = pub.playerOrder
        .filter((pid: string) => pid !== actorId && pub.players?.[pid]?.alive)
        .map((pid: string) => pub.players[pid])
        .sort(
          (a: any, b: any) =>
            Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y)
        );
      const distFromCenter = Math.hypot(me.x, me.y);
      const edgeWeight = distFromCenter > pub.arenaRadius * 0.65 ? 1.6 : 0.35;
      let dx = -me.x * edgeWeight;
      let dy = -me.y * edgeWeight;
      const rival = rivals[0];
      if (rival) {
        dx += rival.x - me.x;
        dy += rival.y - me.y;
      }
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) {
        dx = 1;
        dy = 0;
      } else {
        dx /= len;
        dy /= len;
      }
      const priv = engine.getPrivateView(state, actorId, players);
      return {
        playerId: actorId,
        payload: {
          type: 'STEER_INPUT',
          dx,
          dy,
          boost: Boolean(priv.canBoost && rng() < 0.35)
        }
      };
    }

    case 'bomb-tag': {
      if (pub.phase !== 'PLAYING') return null;
      const aliveOrder: string[] = pub.playerOrder.filter(
        (id: string) => pub.players?.[id]?.alive
      );
      const aliveBots = aliveOrder.filter((id) => botIds.has(id));
      if (aliveBots.length === 0) return null;
      const actorId = aliveBots[pub.tick % aliveBots.length];
      const me = pub.players[actorId];
      if (!me) return null;
      const priv = engine.getPrivateView(state, actorId, players);
      const others = aliveOrder.filter((id) => id !== actorId);

      let dx = 0;
      let dy = 0;
      if (priv.hasBomb) {
        const targetId = others
          .map((id) => ({ id, p: pub.players[id] }))
          .sort(
            (a, b) =>
              Math.hypot(a.p.x - me.x, a.p.y - me.y) -
              Math.hypot(b.p.x - me.x, b.p.y - me.y)
          )[0];
        if (targetId) {
          dx = targetId.p.x - me.x;
          dy = targetId.p.y - me.y;
        }
      } else {
        const holder = pub.players?.[pub.bombHolderId];
        if (holder && holder.alive && pub.bombHolderId !== actorId) {
          dx = me.x - holder.x;
          dy = me.y - holder.y;
        } else {
          const nearest = others
            .map((id) => ({ id, p: pub.players[id] }))
            .sort(
              (a, b) =>
                Math.hypot(a.p.x - me.x, a.p.y - me.y) -
                Math.hypot(b.p.x - me.x, b.p.y - me.y)
            )[0];
          if (nearest) {
            dx = me.x - nearest.p.x;
            dy = me.y - nearest.p.y;
          }
        }
      }
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) {
        const angle = rng() * Math.PI * 2;
        dx = Math.cos(angle);
        dy = Math.sin(angle);
      } else {
        dx /= len;
        dy /= len;
      }
      return {
        playerId: actorId,
        payload: {
          type: 'MOVE',
          dx,
          dy,
          dash: Boolean(priv.canDash && rng() < 0.35)
        }
      };
    }

    case 'blade-clash': {
      if (pub.phase !== 'DUEL' || !pub.activeIds) return null;
      const actorId = pub.activeIds.find(
        (id: string) => botIds.has(id) && !pub.fighters?.[id]?.locked
      );
      if (!actorId) return null;
      const priv = engine.getPrivateView(state, actorId, players);
      const stamina = priv.me?.stamina ?? 0;
      const choices =
        stamina >= 30
          ? ['light', 'heavy', 'parry', 'dash']
          : stamina >= 15
          ? ['light', 'parry', 'dash']
          : ['parry', 'dash'];
      return {
        playerId: actorId,
        payload: { type: 'LOCK_STANCE', stance: pickRandom(choices, rng) }
      };
    }

    case 'zombie-siege': {
      if (pub.phase === 'FINISHED') return null;
      const order: string[] = pub.playerOrder ?? [];
      const botOrder = order.filter((id: string) => botIds.has(id));
      if (botOrder.length === 0) return null;

      if (pub.phase === 'DRAFT') {
        for (const id of botOrder) {
          const priv = engine.getPrivateView(state, id, players);
          if (!priv.hasPickedPerk && priv.myDraftOptions?.length > 0) {
            return {
              playerId: id,
              payload: { type: 'PICK_PERK', perkId: priv.myDraftOptions[0] }
            };
          }
        }
        return null;
      }

      if (pub.phase !== 'WAVE') return null;
      const actorId = botOrder[(pub.wave + pub.tick + (pub.zombies?.length ?? 0)) % botOrder.length];
      if (!actorId) return null;
      const priv = engine.getPrivateView(state, actorId, players);
      if (!priv.me) return null;
      if ((priv.me.ammo ?? 0) <= 0) {
        return { playerId: actorId, payload: { type: 'RELOAD' } };
      }
      const zombies: any[] = pub.zombies ?? [];
      if (zombies.length === 0) return null;
      const target = [...zombies].sort((a, b) => a.dist - b.dist)[0];
      const aim =
        (target.kind === 'skitter' || target.kind === 'lope') && !target.crippled && rng() < 0.45
          ? 'legs'
          : 'head';
      return {
        playerId: actorId,
        payload: { type: 'SHOOT', zombieId: target.id, aim }
      };
    }

    default:
      return null;
  }
}
