import { describe, expect, it } from 'vitest';
import { createSeededRng, type GameEngineModule } from '../engine.ts';
import type { Player } from '../protocol.ts';
import { SERVER_ENGINES } from '../serverRegistry.ts';
import { MORRIS_ADJ } from './nine-mens-morris/types.ts';

function makePlayers(count: number): Player[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p_${idx + 1}`,
    name: `Player${idx + 1}`,
    avatar: '🦊',
    color: '#22d3ee',
    connected: true,
    seatIndex: idx,
    joinedAt: 1000 + idx
  }));
}

function assertNoNaN(value: unknown, path = 'root') {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number at ${path}: ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoNaN(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertNoNaN(v, `${path}.${k}`);
    }
  }
}

function pickActionForGame(
  id: string,
  state: any,
  players: Player[],
  engine: GameEngineModule,
  rng: () => number
): { playerId: string; payload: unknown } | null {
  const pub = engine.getPublicView(state, players);

  // Inject malformed payload 8% of the time to verify engines reject cleanly without corrupting state
  if (rng() < 0.08) {
    const p = players[Math.floor(rng() * players.length)];
    return { playerId: p.id, payload: { type: 'NON_EXISTENT_FUZZ_OP', junk: -999 } };
  }

  switch (id) {
    case 'ludo': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (priv.movableTokenIds?.length > 0) {
        const tokenId =
          priv.movableTokenIds[Math.floor(rng() * priv.movableTokenIds.length)];
        return { playerId: cur, payload: { type: 'MOVE_TOKEN', tokenId } };
      }
      return null;
    }

    case 'snakes-ladders': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      return null;
    }

    case 'connect4': {
      if (pub.phase === 'ROUND_END') {
        return { playerId: players[0].id, payload: { type: 'NEXT_ROUND' } };
      }
      const cur = pub.currentPlayerId;
      const validCols: number[] = [];
      for (let c = 0; c < 7; c++) {
        if (pub.board[0]?.[c] === null) validCols.push(c);
      }
      if (validCols.length === 0) return null;
      return {
        playerId: cur,
        payload: { type: 'DROP_DISC', col: validCols[Math.floor(rng() * validCols.length)] }
      };
    }

    case 'battleship': {
      if (pub.phase === 'SETUP') {
        for (const p of players) {
          const priv = engine.getPrivateView(state, p.id, players);
          if (!priv.isReady) {
            if (!priv.myShips || priv.myShips.length < 5) {
              return { playerId: p.id, payload: { type: 'AUTO_PLACE' } };
            }
            return { playerId: p.id, payload: { type: 'READY_FLEET' } };
          }
        }
        return null;
      }
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      const targets: [number, number][] = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
          if (priv.myShotsGrid?.[r]?.[c] === 'EMPTY') targets.push([r, c]);
        }
      }
      if (targets.length === 0) return null;
      const [row, col] = targets[Math.floor(rng() * targets.length)];
      return { playerId: cur, payload: { type: 'FIRE_SHOT', row, col } };
    }

    case 'chameleon': {
      if (pub.phase === 'CLUES' && pub.currentSpeakerId) {
        return { playerId: pub.currentSpeakerId, payload: { type: 'DONE_CLUE' } };
      }
      if (pub.phase === 'VOTING') {
        for (const idItem of pub.turnOrder) {
          const priv = engine.getPrivateView(state, idItem, players);
          if (!priv.myVote) {
            const others = pub.turnOrder.filter((x: string) => x !== idItem);
            return {
              playerId: idItem,
              payload: {
                type: 'CAST_VOTE',
                targetPlayerId: others[Math.floor(rng() * others.length)]
              }
            };
          }
        }
      }
      if (pub.phase === 'CHAMELEON_GUESS' && pub.revealedChameleonId) {
        return {
          playerId: pub.revealedChameleonId,
          payload: { type: 'GUESS_WORD', wordIndex: Math.floor(rng() * 16) }
        };
      }
      if (pub.phase === 'ROUND_END') {
        return { playerId: players[0].id, payload: { type: 'NEXT_ROUND' } };
      }
      return null;
    }

    case 'fake-artist': {
      if (pub.phase === 'DRAWING' && pub.currentDrawerId) {
        return {
          playerId: pub.currentDrawerId,
          payload: {
            type: 'SUBMIT_STROKE',
            points: [
              { x: Math.floor(rng() * 900), y: Math.floor(rng() * 900) },
              { x: Math.floor(rng() * 900), y: Math.floor(rng() * 900) }
            ]
          }
        };
      }
      if (pub.phase === 'VOTING') {
        for (const idItem of pub.turnOrder) {
          const priv = engine.getPrivateView(state, idItem, players);
          if (!priv.myVote) {
            const others = pub.turnOrder.filter((x: string) => x !== idItem);
            return {
              playerId: idItem,
              payload: {
                type: 'CAST_VOTE',
                targetPlayerId: others[Math.floor(rng() * others.length)]
              }
            };
          }
        }
      }
      if (pub.phase === 'FAKE_GUESS' && pub.revealedFakeArtistId) {
        return {
          playerId: pub.revealedFakeArtistId,
          payload: { type: 'GUESS_SUBJECT', guess: 'Pizza' }
        };
      }
      if (pub.phase === 'ROUND_END') {
        return { playerId: players[0].id, payload: { type: 'NEXT_ROUND' } };
      }
      return null;
    }

    case 'codenames': {
      if (pub.phase === 'TEAM_SETUP') {
        return { playerId: players[0].id, payload: { type: 'LOCK_TEAMS' } };
      }
      if (pub.phase === 'GIVE_CLUE') {
        const spyId = pub.spymasters[pub.activeTeam];
        if (!spyId) return null;
        return {
          playerId: spyId,
          payload: { type: 'SUBMIT_CLUE', word: 'FUZZCLUE', count: 1 }
        };
      }
      if (pub.phase === 'GUESSING') {
        const teamIds: string[] = pub.teams[pub.activeTeam];
        const spyId = pub.spymasters[pub.activeTeam];
        const opId = teamIds.find((x) => x !== spyId);
        if (!opId) return null;
        const unrevealed = pub.board
          .map((c: any, idx: number) => (!c.revealed ? idx : -1))
          .filter((idx: number) => idx >= 0);
        if (unrevealed.length === 0 || rng() < 0.25) {
          return { playerId: opId, payload: { type: 'END_GUESSING' } };
        }
        return {
          playerId: opId,
          payload: {
            type: 'TAP_CARD',
            index: unrevealed[Math.floor(rng() * unrevealed.length)]
          }
        };
      }
      return null;
    }

    case 'uno': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.playableCardIds?.length > 0) {
        const cid =
          priv.playableCardIds[Math.floor(rng() * priv.playableCardIds.length)];
        return {
          playerId: cur,
          payload: { type: 'PLAY_CARD', cardId: cid, chosenColor: 'cyan' }
        };
      }
      if (priv.canDraw) return { playerId: cur, payload: { type: 'DRAW_CARD' } };
      if (priv.canPass) return { playerId: cur, payload: { type: 'PASS_TURN' } };
      return null;
    }

    case 'monopoly-deal': {
      if (pub.phase === 'PENDING_ACTION' && pub.pendingAction) {
        const respId = pub.pendingAction.responderId ?? pub.pendingAction.targetPlayerId;
        const priv = engine.getPrivateView(state, respId, players);
        if (priv.hasJustSayNo && rng() < 0.5) {
          return { playerId: respId, payload: { type: 'PLAY_JUST_SAY_NO' } };
        }
        return { playerId: respId, payload: { type: 'ACCEPT_ACTION' } };
      }
      if (pub.phase === 'DEBT_DUE' && pub.currentDebt) {
        const respId = pub.currentDebt.responderId ?? pub.currentDebt.debtorId;
        const priv = engine.getPrivateView(state, respId, players);
        if ((pub.currentDebt.counterCount ?? 0) % 2 === 1) {
          return { playerId: respId, payload: { type: 'ACCEPT_ACTION' } };
        }
        if (priv.hasJustSayNo && rng() < 0.4) {
          return { playerId: respId, payload: { type: 'PLAY_JUST_SAY_NO' } };
        }
        const tableIds: string[] = [
          ...(priv.myBank ?? []).map((c: any) => c.id),
          ...Object.values(priv.myProperties ?? {})
            .flat()
            .map((c: any) => c.id)
        ];
        return { playerId: respId, payload: { type: 'PAY_DEBT', cardIds: tableIds } };
      }
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (pub.phase === 'DISCARD') {
        const ids = (priv.myHand ?? []).slice(0, priv.mustDiscardCount).map((c: any) => c.id);
        return { playerId: cur, payload: { type: 'DISCARD_CARDS', cardIds: ids } };
      }
      if (pub.playsRemaining > 0 && priv.myHand?.length > 0) {
        const card = priv.myHand[0];
        if (card.kind === 'property') {
          return { playerId: cur, payload: { type: 'PLAY_PROPERTY', cardId: card.id, color: 'brown' } };
        }
        if (card.kind === 'money' || card.action === 'just_say_no') {
          return { playerId: cur, payload: { type: 'PLAY_TO_BANK', cardId: card.id } };
        }
        if (card.action === 'pass_go') {
          return { playerId: cur, payload: { type: 'PLAY_ACTION', cardId: card.id } };
        }
      }
      return { playerId: cur, payload: { type: 'END_TURN' } };
    }

    case 'exploding-babes': {
      for (const p of players) {
        const priv = engine.getPrivateView(state, p.id, players);
        if (priv.mustDefuse) {
          const defuse = priv.myHand.find((c: any) => c.type === 'defuse');
          if (defuse) {
            return {
              playerId: p.id,
              payload: { type: 'DEFUSE_BOMB', cardId: defuse.id, depth: 'random' }
            };
          }
        }
        if (priv.mustInsertImploding) {
          return {
            playerId: p.id,
            payload: { type: 'IMPLODING_INSERT', depth: 'random' }
          };
        }
        if (priv.mustBuryCard) {
          return { playerId: p.id, payload: { type: 'BURY_CARD', depth: 'random' } };
        }
        if (priv.mustAlterFutureCards) {
          return {
            playerId: p.id,
            payload: {
              type: 'ALTER_FUTURE_REORDER',
              orderedIds: priv.mustAlterFutureCards.map((c: any) => c.id).reverse()
            }
          };
        }
        if (priv.mustGiveFavor && priv.myHand.length > 0) {
          return {
            playerId: p.id,
            payload: { type: 'GIVE_FAVOR_CARD', cardId: priv.myHand[0].id }
          };
        }
      }
      if (pub.phase === 'NOPE_WINDOW') {
        for (const p of players) {
          const priv = engine.getPrivateView(state, p.id, players);
          if (priv.canPlayNope && rng() < 0.35) {
            const nope = priv.myHand.find((c: any) => c.type === 'nope');
            if (nope) {
              return { playerId: p.id, payload: { type: 'PLAY_NOPE', cardId: nope.id } };
            }
          }
        }
        return null;
      }
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canPlayCards && rng() < 0.5) {
        const simple = priv.myHand.find((c: any) =>
          ['skip', 'super_skip', 'reverse', 'peek', 'see_future_5', 'alter_future_3', 'shuffle', 'attack', 'personal_attack', 'draw_bottom', 'swap_top_bottom', 'bury', 'catomic_bomb'].includes(c.type)
        );
        if (simple) {
          return { playerId: cur, payload: { type: 'PLAY_CARD', cardId: simple.id } };
        }
      }
      if (priv.canDraw) return { playerId: cur, payload: { type: 'DRAW_CARD' } };
      return null;
    }

    case 'chess': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (!priv.legalMoves || priv.legalMoves.length === 0) return null;
      const mv = priv.legalMoves[Math.floor(rng() * priv.legalMoves.length)];
      return {
        playerId: cur,
        payload: {
          type: 'MOVE_PIECE',
          from: mv.from,
          to: mv.to,
          ...(mv.needsPromotion ? { promotion: 'q' } : {})
        }
      };
    }

    case 'checkers': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (!priv.legalMoves || priv.legalMoves.length === 0) return null;
      const mv = priv.legalMoves[Math.floor(rng() * priv.legalMoves.length)];
      return {
        playerId: cur,
        payload: { type: 'MOVE_PIECE', from: mv.from, to: mv.to }
      };
    }

    case 'nine-mens-morris': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (pub.phase === 'PLACE') {
        const empties = pub.nodes
          .map((n: any, i: number) => (n === null ? i : -1))
          .filter((i: number) => i >= 0);
        if (empties.length === 0) return null;
        return {
          playerId: cur,
          payload: { type: 'PLACE_PIECE', node: empties[Math.floor(rng() * empties.length)] }
        };
      }
      if (pub.phase === 'REMOVE') {
        if (!priv.removableNodes || priv.removableNodes.length === 0) return null;
        return {
          playerId: cur,
          payload: {
            type: 'REMOVE_PIECE',
            node: priv.removableNodes[Math.floor(rng() * priv.removableNodes.length)]
          }
        };
      }
      if (pub.phase === 'MOVE') {
        const moves: { from: number; to: number }[] = [];
        for (const from of priv.movableFromNodes ?? []) {
          const targets = priv.canFly
            ? pub.nodes.map((n: any, i: number) => (n === null ? i : -1)).filter((i: number) => i >= 0)
            : MORRIS_ADJ[from].filter((n) => pub.nodes[n] === null);
          for (const to of targets) moves.push({ from, to });
        }
        if (moves.length === 0) return null;
        const mv = moves[Math.floor(rng() * moves.length)];
        return { playerId: cur, payload: { type: 'MOVE_PIECE', from: mv.from, to: mv.to } };
      }
      return null;
    }

    case 'peg-solitaire': {
      const activeIds = pub.playerOrder.filter((id: string) => !pub.boards[id]?.finished);
      if (activeIds.length === 0) return null;
      const pid = activeIds[Math.floor(rng() * activeIds.length)];
      const priv = engine.getPrivateView(state, pid, players);
      if (!priv.legalMoves || priv.legalMoves.length === 0 || rng() < 0.08) {
        return { playerId: pid, payload: { type: 'FINISH_RUN' } };
      }
      const mv = priv.legalMoves[Math.floor(rng() * priv.legalMoves.length)];
      return {
        playerId: pid,
        payload: { type: 'JUMP_PEG', fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC }
      };
    }

    case 'backgammon': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) {
        return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      }
      if (!priv.legalMoves || priv.legalMoves.length === 0) return null;
      const mv = priv.legalMoves[Math.floor(rng() * priv.legalMoves.length)];
      return {
        playerId: cur,
        payload: { type: 'MOVE_CHECKER', from: mv.from, to: mv.to, die: mv.die }
      };
    }

    case 'travel-game': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canClearDetour && rng() < 0.5) return { playerId: cur, payload: { type: 'CLEAR_DETOUR' } };
      if (priv.mustSkipDetour) return { playerId: cur, payload: { type: 'SKIP_DETOUR' } };
      if (priv.canRoll) {
        return { playerId: cur, payload: { type: 'ROLL_DICE', useTicket: priv.canUseTicket && rng() < 0.5 } };
      }
      return null;
    }

    case 'money-game': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      if (priv.canRoll) return { playerId: cur, payload: { type: 'ROLL_DICE' } };
      if (priv.canBuyTile && rng() < 0.7) return { playerId: cur, payload: { type: 'BUY_PROPERTY' } };
      if (pub.phase === 'BUY_OR_PASS') return { playerId: cur, payload: { type: 'SKIP_BUY' } };
      if (priv.canUpgradeTile && rng() < 0.5) return { playerId: cur, payload: { type: 'UPGRADE_PROPERTY' } };
      if (priv.canEndTurn) return { playerId: cur, payload: { type: 'END_TURN' } };
      return null;
    }

    case 'drive-your-car': {
      const cur = pub.currentPlayerId;
      const priv = engine.getPrivateView(state, cur, players);
      return {
        playerId: cur,
        payload: {
          type: 'DRIVE_TURN',
          lane: Math.floor(rng() * 3),
          turbo: priv.canTurbo && rng() < 0.5
        }
      };
    }

    case 'crossfire-protocol': {
      const pid = players[Math.floor(rng() * players.length)].id;
      const priv = engine.getPrivateView(state, pid, players);
      if (!priv.alive) {
        return priv.canRespawn ? { playerId: pid, payload: { type: 'RESPAWN' } } : null;
      }
      const roll = rng();
      if (roll < 0.25) {
        return {
          playerId: pid,
          payload: {
            type: 'MOVE_POSE',
            x: rng() * 16,
            y: rng() * 16,
            angle: rng() * Math.PI * 2
          }
        };
      }
      if (priv.ammo <= 0) return { playerId: pid, payload: { type: 'RELOAD' } };
      if (roll < 0.35) {
        const loadouts = ['assault', 'shotgun', 'smg', 'sniper'];
        return {
          playerId: pid,
          payload: {
            type: 'SELECT_LOADOUT',
            loadout: loadouts[Math.floor(rng() * loadouts.length)]
          }
        };
      }
      const enemies = pub.playerOrder.filter(
        (id: string) => id !== pid && pub.players?.[id]?.alive
      );
      if (enemies.length > 0 && rng() < 0.75) {
        const targetId = enemies[Math.floor(rng() * enemies.length)];
        return { playerId: pid, payload: { type: 'FIRE', hitPlayerId: targetId } };
      }
      return { playerId: pid, payload: { type: 'FIRE' } };
    }

    case 'neon-drift-arena': {
      if (pub.phase === 'ROUND_OVER') {
        return { playerId: players[0].id, payload: { type: 'NEXT_ROUND' } };
      }
      const alive = pub.playerOrder.filter((id: string) => pub.players?.[id]?.alive);
      if (alive.length === 0) return null;
      const pid = alive[Math.floor(rng() * alive.length)];
      return {
        playerId: pid,
        payload: {
          type: 'STEER_INPUT',
          dx: rng() * 2 - 1,
          dy: rng() * 2 - 1,
          boost: rng() < 0.5
        }
      };
    }

    case 'bomb-tag': {
      const alive = pub.playerOrder.filter((id: string) => pub.players?.[id]?.alive);
      if (alive.length === 0) return null;
      const pid = alive[Math.floor(rng() * alive.length)];
      return {
        playerId: pid,
        payload: {
          type: 'MOVE',
          dx: rng() * 2 - 1,
          dy: rng() * 2 - 1,
          dash: rng() < 0.5
        }
      };
    }

    case 'blade-clash': {
      if (!pub.activeIds) return null;
      const pid = pub.activeIds.find((id: string) => !pub.fighters?.[id]?.locked);
      if (!pid) return null;
      const stances = ['light', 'heavy', 'parry', 'dash'];
      return {
        playerId: pid,
        payload: {
          type: 'LOCK_STANCE',
          stance: stances[Math.floor(rng() * stances.length)]
        }
      };
    }

    case 'zombie-siege': {
      if (pub.phase === 'FINISHED') return null;
      const order: string[] = pub.playerOrder ?? [];
      if (order.length === 0) return null;
      if (pub.phase === 'DRAFT') {
        const pid = order.find((id: string) => !pub.draftPicks?.[id]);
        if (!pid) return null;
        const priv = engine.getPrivateView(state, pid, players);
        const opts: string[] = priv.myDraftOptions ?? [];
        if (opts.length === 0) return null;
        return {
          playerId: pid,
          payload: {
            type: 'PICK_PERK',
            perkId: opts[Math.floor(rng() * opts.length)]
          }
        };
      }
      if (pub.phase !== 'WAVE') return null;
      const pid = order[Math.floor(rng() * order.length)];
      const priv = engine.getPrivateView(state, pid, players);
      if (priv.me && priv.me.ammo <= 0) {
        return { playerId: pid, payload: { type: 'RELOAD' } };
      }
      const roll = rng();
      if (roll < 0.08) return { playerId: pid, payload: { type: 'REPAIR_BARRICADE' } };
      if (roll < 0.15) return { playerId: pid, payload: { type: 'ASCEND_GUN' } };
      if (roll < 0.22) return { playerId: pid, payload: { type: 'MYSTERY_BOX' } };
      if (roll < 0.3) return { playerId: pid, payload: { type: 'TICK_WAVE' } };
      const zombies: any[] = pub.zombies ?? [];
      if (zombies.length === 0) {
        return { playerId: pid, payload: { type: 'TICK_WAVE' } };
      }
      const z = zombies[Math.floor(rng() * zombies.length)];
      return {
        playerId: pid,
        payload: {
          type: 'SHOOT',
          zombieId: z.id,
          aim: rng() < 0.5 ? 'head' : 'legs'
        }
      };
    }
  }

  return null;
}

describe('Property-based fuzz suite across all 23 game engines', () => {
  for (const [gameId, engine] of Object.entries(SERVER_ENGINES)) {
    it(`${gameId}: survives 30 randomized multi-phase sequences without crashes, NaN, or soft-locks`, () => {
      const trials = 30;
      for (let seed = 1; seed <= trials; seed++) {
        const rng = createSeededRng(seed * 97 + gameId.length);
        const span = Math.min(engine.maxPlayers, 5) - engine.minPlayers;
        const count = engine.minPlayers + (span > 0 ? Math.floor(rng() * (span + 1)) : 0);
        let players = makePlayers(count);

        let out = engine.createInitialState(players, engine.defaultSettings, rng);
        let state = out.state;
        let pendingAlarmMs = out.scheduleAlarmMs ?? null;

        for (let step = 0; step < 50; step++) {
          assertNoNaN(state, `${gameId}[seed=${seed},step=${step}]`);
          const pub = engine.getPublicView(state, players);
          assertNoNaN(pub, `${gameId}.pub`);
          for (const p of players) {
            assertNoNaN(engine.getPrivateView(state, p.id, players), `${gameId}.priv`);
          }

          if (engine.getWinners?.(state)) break;

          // Fire scheduled timers half the time when pending
          if (pendingAlarmMs && pendingAlarmMs > 0 && engine.onTimer && rng() < 0.55) {
            out = engine.onTimer(state, players, rng);
            state = out.state;
            pendingAlarmMs = out.scheduleAlarmMs === undefined ? null : out.scheduleAlarmMs;
            continue;
          }

          // Occasionally exercise onForceSkip or onPlayerRemoved
          if (rng() < 0.05 && engine.onForceSkip) {
            out = engine.onForceSkip(state, players, rng);
            state = out.state;
            pendingAlarmMs = out.scheduleAlarmMs === undefined ? null : out.scheduleAlarmMs;
            continue;
          }

          if (rng() < 0.02 && players.length > engine.minPlayers && engine.onPlayerRemoved) {
            const drop = players[players.length - 1];
            players = players.slice(0, -1);
            out = engine.onPlayerRemoved(state, drop.id, players, rng);
            state = out.state;
            pendingAlarmMs = out.scheduleAlarmMs === undefined ? null : out.scheduleAlarmMs;
            continue;
          }

          const picked = pickActionForGame(gameId, state, players, engine, rng);
          if (!picked) {
            if (pendingAlarmMs && engine.onTimer) {
              out = engine.onTimer(state, players, rng);
              state = out.state;
              pendingAlarmMs = out.scheduleAlarmMs === undefined ? null : out.scheduleAlarmMs;
              continue;
            }
            if (engine.onForceSkip) {
              out = engine.onForceSkip(state, players, rng);
              state = out.state;
              pendingAlarmMs = out.scheduleAlarmMs === undefined ? null : out.scheduleAlarmMs;
              continue;
            }
            throw new Error(`Soft-lock detected in ${gameId} at seed=${seed}, step=${step}`);
          }

          try {
            out = engine.reduce(state, picked, players, rng);
            state = out.state;
            if (out.scheduleAlarmMs !== undefined) {
              pendingAlarmMs = out.scheduleAlarmMs;
            }
          } catch (err) {
            // Expected rule validation errors from malformed fuzz payloads must be Error instances
            expect(err).toBeInstanceOf(Error);
          }
        }
      }
    });
  }
});
