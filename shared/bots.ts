import type { GameEngineModule } from './engine.ts';
import type { Player } from './protocol.ts';
import { getEngine } from './serverRegistry.ts';
import { CARD_METADATA } from './games/exploding-babes/types.ts';
import { PROPERTY_COLORS, type Card as DealCard } from './games/monopoly-deal/types.ts';
import type { UnoColor } from './games/uno/types.ts';

const BOT_PERSONAS = [
  { name: 'Koji Bot', avatar: '🦊', color: '#22d3ee' },
  { name: 'Mochi Bot', avatar: '🐉', color: '#f472b6' },
  { name: 'Kai Bot', avatar: '👾', color: '#a78bfa' },
  { name: 'Nova Bot', avatar: '⚡', color: '#fbbf24' },
  { name: 'Vex Bot', avatar: '🔥', color: '#fb7185' },
  { name: 'Luna Bot', avatar: '🦉', color: '#34d399' }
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

  return {
    id: `bot_${botIdx}`,
    name: usedNames.has(persona.name) ? `${persona.name} ${botIdx}` : persona.name,
    avatar: persona.avatar,
    color: persona.color,
    connected: true,
    seatIndex,
    joinedAt: Date.now(),
    isBot: true
  };
}

export function isBotPlayer(players: Player[], playerId: string | undefined | null): boolean {
  if (!playerId) return false;
  return Boolean(players.find((p) => p.id === playerId && p.isBot));
}

function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Selects the next legal move for a bot player in the active game,
 * or returns null when no bot needs to act right now.
 */
export function pickBotAction(
  gameId: string,
  state: any,
  players: Player[],
  rng: () => number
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
        return {
          playerId: cur,
          payload: { type: 'MOVE_TOKEN', tokenId: pickRandom(priv.movableTokenIds, rng) }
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
      const validCols: number[] = [];
      for (let c = 0; c < 7; c++) {
        if (pub.board[0]?.[c] === null) validCols.push(c);
      }
      if (validCols.length === 0) return null;
      // Prefer center columns slightly
      const preferred = validCols.includes(3) && rng() < 0.45 ? 3 : pickRandom(validCols, rng);
      return { playerId: cur, payload: { type: 'DROP_DISC', col: preferred } };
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
      const targets: [number, number][] = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
          if (priv.myShotsGrid?.[r]?.[c] === 'EMPTY') targets.push([r, c]);
        }
      }
      if (targets.length === 0) return null;
      const [row, col] = pickRandom(targets, rng);
      return { playerId: cur, payload: { type: 'FIRE_SHOT', row, col } };
    }

    case 'uno': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canCallUno && !pub.unoCalledIds.includes(cur)) {
        return { playerId: cur, payload: { type: 'CALL_UNO' } };
      }
      if (priv.playableCardIds?.length > 0) {
        const cardId = pickRandom<string>(priv.playableCardIds, rng);
        const colors: UnoColor[] = ['red', 'cyan', 'amber', 'emerald'];
        const counts: Record<UnoColor, number> = { red: 0, cyan: 0, amber: 0, emerald: 0 };
        for (const c of priv.myHand ?? []) {
          if (c.color !== 'wild') counts[c.color as UnoColor]++;
        }
        const bestColor = colors.sort((a, b) => counts[b] - counts[a])[0];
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
        if (priv.hasJustSayNo && rng() < 0.65) {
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
        if (priv.hasJustSayNo && pub.currentDebt.amount >= 4 && rng() < 0.5) {
          return { playerId: respId, payload: { type: 'PLAY_JUST_SAY_NO' } };
        }
        const owned: DealCard[] = [
          ...(priv.myBank ?? []),
          ...Object.values(priv.myProperties ?? {}).flat() as DealCard[]
        ];
        owned.sort((a, b) => a.value - b.value);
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
        const ids = (priv.myHand ?? []).slice(0, priv.mustDiscardCount).map((c: DealCard) => c.id);
        return { playerId: cur, payload: { type: 'DISCARD_CARDS', cardIds: ids } };
      }
      if (pub.playsRemaining > 0 && priv.myHand?.length > 0) {
        const hand: DealCard[] = priv.myHand;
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
        const passGo = hand.find((c) => c.action === 'pass_go');
        if (passGo) {
          return { playerId: cur, payload: { type: 'PLAY_ACTION', cardId: passGo.id } };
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
            return {
              playerId: p.id,
              payload: { type: 'DEFUSE_BOMB', cardId: defuse.id, depth: rng() < 0.4 ? 0 : 'random' }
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
          // Give least-valuable card (keep defuse/nope)
          const sorted = [...priv.myHand].sort((a: any, b: any) => {
            const rank = (t: string) => (t === 'defuse' ? 10 : t === 'nope' ? 8 : 1);
            return rank(a.type) - rank(b.type);
          });
          return {
            playerId: p.id,
            payload: { type: 'GIVE_FAVOR_CARD', cardId: sorted[0].id }
          };
        }
      }

      // 2. Opportunistic bot NOPE during NOPE_WINDOW
      if (pub.phase === 'NOPE_WINDOW' && pub.pendingAction && !pub.pendingAction.noped) {
        for (const p of players) {
          if (!botIds.has(p.id) || p.id === pub.pendingAction.actorId) continue;
          const priv = engine.getPrivateView(state, p.id, players);
          if (priv.canPlayNope && (pub.pendingAction.targetId === p.id || rng() < 0.25)) {
            const nope = priv.myHand.find((c: any) => c.type === 'nope');
            if (nope) {
              return { playerId: p.id, payload: { type: 'PLAY_NOPE', cardId: nope.id } };
            }
          }
        }
        return null;
      }

      // 3. Active bot turn
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const opponents = pub.turnOrder.filter(
        (id: string) => id !== cur && !pub.eliminatedIds.includes(id)
      );

      // If bot already peeked and saw a bomb on top, try to skip/attack/shuffle/draw_bottom!
      const topIsDanger =
        pub.topCardFaceUp ||
        (priv.peekTopThree?.[0] &&
          (priv.peekTopThree[0].type === 'bomb' || priv.peekTopThree[0].type === 'imploding_babe'));

      if (priv.canPlayCards && (topIsDanger || rng() < 0.55)) {
        const escapeCard = priv.myHand.find((c: any) =>
          ['skip', 'super_skip', 'reverse', 'attack', 'draw_bottom', 'swap_top_bottom', 'shuffle'].includes(c.type)
        );
        if (escapeCard && (topIsDanger || rng() < 0.5)) {
          return { playerId: cur, payload: { type: 'PLAY_CARD', cardId: escapeCard.id } };
        }

        const targeted = priv.myHand.find((c: any) =>
          (c.type === 'targeted_attack' || c.type === 'favor') && opponents.length > 0
        );
        if (targeted && rng() < 0.45) {
          return {
            playerId: cur,
            payload: {
              type: 'PLAY_CARD',
              cardId: targeted.id,
              targetPlayerId: pickRandom(opponents, rng)
            }
          };
        }

        const simpleAction = priv.myHand.find((c: any) =>
          ['peek', 'see_future_5', 'alter_future_3', 'bury', 'catomic_bomb'].includes(c.type)
        );
        if (simpleAction && rng() < 0.45) {
          return { playerId: cur, payload: { type: 'PLAY_CARD', cardId: simpleAction.id } };
        }

        // Play matching Babe pair if available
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
                    targetPlayerId: pickRandom(opponents, rng)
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
      // Prefer capturing moves slightly
      const captures = priv.legalMoves.filter((m: any) => pub.board[m.to.r]?.[m.to.c] !== null);
      const chosen = captures.length > 0 && rng() < 0.75 ? pickRandom(captures, rng) : pickRandom(priv.legalMoves, rng);
      return {
        playerId: cur,
        payload: {
          type: 'MOVE_PIECE',
          from: (chosen as any).from,
          to: (chosen as any).to,
          promotion: 'q'
        }
      };
    }

    case 'checkers': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (!priv.legalMoves?.length) return null;
      const chosen = pickRandom(priv.legalMoves, rng) as any;
      return {
        playerId: cur,
        payload: { type: 'MOVE_PIECE', from: chosen.from, to: chosen.to }
      };
    }

    case 'nine-mens-morris': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (pub.phase === 'REMOVE' && priv.removableNodes?.length > 0) {
        return {
          playerId: cur,
          payload: { type: 'REMOVE_PIECE', node: pickRandom(priv.removableNodes, rng) }
        };
      }
      if (pub.phase === 'PLACE') {
        const empties = pub.nodes
          .map((v: any, i: number) => (v === null ? i : -1))
          .filter((i: number) => i >= 0);
        if (empties.length === 0) return null;
        return {
          playerId: cur,
          payload: { type: 'PLACE_PIECE', node: pickRandom(empties, rng) }
        };
      }
      if (pub.phase === 'MOVE' && priv.movableFromNodes?.length > 0) {
        const from = pickRandom<number>(priv.movableFromNodes, rng);
        const empties = pub.nodes
          .map((v: any, i: number) => (v === null ? i : -1))
          .filter((i: number) => i >= 0);
        const adjMap = [
          [1, 7], [0, 2, 9], [1, 3], [2, 4, 11], [3, 5], [4, 6, 13], [5, 7], [0, 6, 15],
          [9, 15], [1, 8, 10, 17], [9, 11], [3, 10, 12, 19], [11, 13], [5, 12, 14, 21], [13, 15], [7, 8, 14, 23],
          [17, 23], [9, 16, 18], [17, 19], [11, 18, 20], [19, 21], [13, 20, 22], [21, 23], [15, 16, 22]
        ];
        const dests = priv.canFly ? empties : adjMap[from].filter((idx) => pub.nodes[idx] === null);
        if (dests.length === 0) return null;
        return {
          playerId: cur,
          payload: { type: 'MOVE_PIECE', from, to: pickRandom(dests, rng) }
        };
      }
      return null;
    }

    case 'peg-solitaire': {
      for (const id of pub.playerOrder) {
        if (!botIds.has(id)) continue;
        const priv = engine.getPrivateView(state, id, players);
        if (priv.myBoard && !priv.myBoard.finished && priv.legalMoves?.length > 0) {
          const mv = pickRandom(priv.legalMoves, rng) as any;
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
        const preferred = priv.legalMoves.filter((m: any) => m.to === 'off' || m.hitsBlot);
        const mv = (preferred.length > 0 ? pickRandom(preferred, rng) : pickRandom(priv.legalMoves, rng)) as any;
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
      if (priv.canClearDetour) return { playerId: cur, payload: { type: 'CLEAR_DETOUR' } };
      if (priv.mustSkipDetour) return { playerId: cur, payload: { type: 'SKIP_DETOUR' } };
      if (priv.canRoll) {
        return {
          playerId: cur,
          payload: { type: 'ROLL_DICE', useTicket: priv.canUseTicket && rng() < 0.65 }
        };
      }
      return null;
    }

    case 'money-game': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (priv.canBuyTile && (priv.me?.cash ?? 0) >= (priv.canBuyTile.price ?? 0) + 120) {
        return { playerId: cur, payload: { type: 'BUY_PROPERTY' } };
      }
      if (pub.phase === 'BUY_OR_PASS') return { playerId: cur, payload: { type: 'SKIP_BUY' } };
      if (priv.canUpgradeTile && rng() < 0.7) {
        return { playerId: cur, payload: { type: 'UPGRADE_PROPERTY' } };
      }
      if (priv.canEndTurn) return { playerId: cur, payload: { type: 'END_TURN' } };
      return null;
    }

    case 'drive-your-car': {
      const cur = pub.currentPlayerId;
      if (!botIds.has(cur)) return null;
      const priv = engine.getPrivateView(state, cur, players);
      const laneScores = [0, 1, 2].map((l) => {
        const ahead = priv.aheadTiles?.[l] ?? [];
        let s = 0;
        for (let i = 0; i < Math.min(4, ahead.length); i++) {
          if (ahead[i] === 'boost') s += 3;
          else if (ahead[i] === 'fuel' || ahead[i] === 'pit') s += 2;
          else if (ahead[i] === 'hazard') s -= 3;
        }
        return s;
      });
      const bestScore = Math.max(...laneScores);
      const bestLanes = [0, 1, 2].filter((l) => laneScores[l] === bestScore);
      const lane = pickRandom(bestLanes, rng);
      return {
        playerId: cur,
        payload: { type: 'DRIVE_TURN', lane, turbo: priv.canTurbo && rng() < 0.55 }
      };
    }

    default:
      return null;
  }
}
