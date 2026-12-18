import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  BLADE_STANCES,
  CLASH_TIMER_MS,
  DASH_COUNTER_DAMAGE,
  KOS_TO_WIN,
  MAX_STAMINA,
  STAMINA_REGEN,
  STANCE_INFO,
  type BladeAction,
  type BladeFighterPublic,
  type BladeFighterState,
  type BladePhase,
  type BladePrivateView,
  type BladePublicView,
  type BladeSettings,
  type BladeStance,
  type BladeState,
  type ClashOutcome,
  type ClashResult
} from './types.ts';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Fighter';
}

function dedupeSfx(cues: SfxCue[]): SfxCue[] {
  return cues.filter((cue, idx) => cues.indexOf(cue) === idx);
}

function cloneFighters(
  fighters: Record<string, BladeFighterState>
): Record<string, BladeFighterState> {
  const out: Record<string, BladeFighterState> = {};
  for (const [id, f] of Object.entries(fighters)) out[id] = { ...f };
  return out;
}

function makeFighter(playerId: string, startHp: number): BladeFighterState {
  return {
    playerId,
    hp: startHp,
    stamina: MAX_STAMINA,
    stance: null,
    requestedStance: null,
    exhausted: false,
    combo: 0,
    koCount: 0,
    eliminated: false,
    lastStance: null,
    lastOutcome: null
  };
}

/** Restores combat vitals between duels while preserving KO count and last-clash history. */
function resetFighter(f: BladeFighterState, startHp: number): void {
  f.hp = startHp;
  f.stamina = MAX_STAMINA;
  f.stance = null;
  f.requestedStance = null;
  f.exhausted = false;
  f.combo = 0;
}

/**
 * Locks a stance, paying its stamina cost or recovering stamina.
 * Unaffordable LIGHT/HEAVY attempts become a winded PARRY guard (+10 stamina).
 */
function applyLock(fighter: BladeFighterState, requested: BladeStance): void {
  fighter.requestedStance = requested;
  if (requested === 'light' || requested === 'heavy') {
    const cost = STANCE_INFO[requested].cost;
    if (fighter.stamina >= cost) {
      fighter.stamina -= cost;
      fighter.stance = requested;
      fighter.exhausted = false;
    } else {
      fighter.stamina = Math.min(MAX_STAMINA, fighter.stamina + STAMINA_REGEN.parry);
      fighter.stance = 'parry';
      fighter.exhausted = true;
    }
    return;
  }
  if (requested === 'parry') {
    fighter.stamina = Math.min(MAX_STAMINA, fighter.stamina + STAMINA_REGEN.parry);
    fighter.stance = 'parry';
    fighter.exhausted = false;
    return;
  }
  fighter.stamina = Math.min(MAX_STAMINA, fighter.stamina + STAMINA_REGEN.dash);
  fighter.stance = 'dash';
  fighter.exhausted = false;
}

interface ClashEvaluation {
  damageToA: number;
  damageToB: number;
  outcome: ClashOutcome;
  winnerId: string | null;
}

function evaluateClash(
  aId: string,
  aStance: BladeStance,
  bId: string,
  bStance: BladeStance
): ClashEvaluation {
  if (aStance === bStance) {
    if (aStance === 'light' || aStance === 'heavy') {
      const dmg = STANCE_INFO[aStance].damage;
      return { damageToA: dmg, damageToB: dmg, outcome: 'trade', winnerId: null };
    }
    return { damageToA: 0, damageToB: 0, outcome: 'standoff', winnerId: null };
  }

  const pair = [aStance, bStance].sort().join('+');
  const hit = (winnerStance: BladeStance, outcome: ClashOutcome, dmg: number): ClashEvaluation => {
    if (aStance === winnerStance) {
      return { damageToA: 0, damageToB: dmg, outcome, winnerId: aId };
    }
    return { damageToA: dmg, damageToB: 0, outcome, winnerId: bId };
  };

  switch (pair) {
    case 'heavy+light':
      // LIGHT interrupts HEAVY.
      return hit('light', 'interrupt', STANCE_INFO.light.damage);
    case 'heavy+parry':
      // HEAVY guard-breaks PARRY.
      return hit('heavy', 'guard_break', STANCE_INFO.heavy.damage);
    case 'light+parry':
      // PARRY deflects LIGHT for a 22 counter.
      return hit('parry', 'counter', STANCE_INFO.parry.damage);
    case 'dash+heavy':
      // DASH slips HEAVY and lands a minor 10 counter.
      return hit('dash', 'dodge_counter', DASH_COUNTER_DAMAGE);
    case 'dash+light':
      // DASH evades LIGHT cleanly.
      return { damageToA: 0, damageToB: 0, outcome: 'dodge', winnerId: null };
    case 'dash+parry':
    default:
      return { damageToA: 0, damageToB: 0, outcome: 'standoff', winnerId: null };
  }
}

function describeClash(
  players: Player[],
  aId: string,
  bId: string,
  aStance: BladeStance,
  bStance: BladeStance,
  ev: ClashEvaluation
): string {
  const aName = playerName(players, aId);
  const bName = playerName(players, bId);
  const aLabel = STANCE_INFO[aStance].label;
  const bLabel = STANCE_INFO[bStance].label;

  const winnerText = (dmg: number): string => {
    const aWon = ev.winnerId === aId;
    const w = aWon ? aName : bName;
    const l = aWon ? bName : aName;
    const wStance = aWon ? aStance : bStance;
    const lStance = aWon ? bStance : aStance;
    switch (ev.outcome) {
      case 'interrupt':
        return `${w}'s LIGHT interrupts ${l}'s HEAVY for ${dmg}!`;
      case 'guard_break':
        return `${w}'s HEAVY shatters ${l}'s PARRY for ${dmg}!`;
      case 'counter':
        return `${w}'s PARRY deflects ${l}'s LIGHT for a ${dmg} counter!`;
      case 'dodge_counter':
        return `${w}'s DASH slips ${l}'s HEAVY and counters for ${dmg}!`;
      default:
        return `${w}'s ${STANCE_INFO[wStance].label} beats ${l}'s ${STANCE_INFO[lStance].label} for ${dmg}!`;
    }
  };

  switch (ev.outcome) {
    case 'interrupt':
      return winnerText(STANCE_INFO.light.damage);
    case 'guard_break':
      return winnerText(STANCE_INFO.heavy.damage);
    case 'counter':
      return winnerText(STANCE_INFO.parry.damage);
    case 'dodge_counter':
      return winnerText(DASH_COUNTER_DAMAGE);
    case 'trade':
      return `Mirror ${aLabel} trade — both fighters take ${ev.damageToA} damage!`;
    case 'dodge': {
      const dashName = aStance === 'dash' ? aName : bName;
      return `${dashName}'s DASH evades LIGHT — no damage!`;
    }
    case 'standoff':
    default:
      if (aStance === 'dash' && bStance === 'dash') {
        return 'Double DASH — both fighters catch their breath!';
      }
      if (aStance === 'parry' && bStance === 'parry') {
        return 'Blades locked — both fighters hold guard!';
      }
      return `DASH meets PARRY — standoff!`;
  }
}

function clashSfx(ev: ClashEvaluation): SfxCue[] {
  switch (ev.outcome) {
    case 'counter':
      return ['defuse'];
    case 'dodge':
      return ['hop'];
    case 'dodge_counter':
      return ['hop', 'capture'];
    case 'standoff':
      return [];
    case 'interrupt':
    case 'guard_break':
    case 'trade':
    default:
      return ['capture'];
  }
}

/**
 * Resolves the pending clash when both active fighters have locked a stance.
 * Handles damage, combos, KOs, winner-stays-on rotation, and match finish.
 */
function resolveClash(state: BladeState, players: Player[]): EngineOutput<BladeState> {
  if (!state.activeIds) return { state, sfx: [], scheduleAlarmMs: null };
  const [aId, bId] = state.activeIds;
  const a = state.fighters[aId];
  const b = state.fighters[bId];
  if (!a || !b) return { state, sfx: [], scheduleAlarmMs: null };
  if (a.stance === null || b.stance === null) {
    return { state, sfx: [], scheduleAlarmMs: CLASH_TIMER_MS };
  }

  const next: BladeState = {
    ...state,
    fighters: cloneFighters(state.fighters),
    queue: [...state.queue],
    activeIds: [aId, bId],
    clashNumber: state.clashNumber + 1
  };
  const fa = next.fighters[aId];
  const fb = next.fighters[bId];
  const aStance = a.stance;
  const bStance = b.stance;

  const exhaustedIds: string[] = [];
  if (fa.exhausted) exhaustedIds.push(aId);
  if (fb.exhausted) exhaustedIds.push(bId);

  const ev = evaluateClash(aId, aStance, bId, bStance);
  fa.hp = Math.max(0, fa.hp - ev.damageToA);
  fb.hp = Math.max(0, fb.hp - ev.damageToB);
  fa.lastStance = aStance;
  fb.lastStance = bStance;
  fa.lastOutcome = ev.outcome;
  fb.lastOutcome = ev.outcome;
  fa.exhausted = false;
  fb.exhausted = false;
  fa.requestedStance = null;
  fb.requestedStance = null;

  if (ev.outcome === 'trade') {
    fa.combo = 0;
    fb.combo = 0;
  } else if (ev.winnerId === aId) {
    fa.combo += 1;
    fb.combo = 0;
  } else if (ev.winnerId === bId) {
    fb.combo += 1;
    fa.combo = 0;
  }

  let text = describeClash(players, aId, bId, aStance, bStance, ev);
  const sfx: SfxCue[] = clashSfx(ev);

  const aDead = fa.hp <= 0;
  const bDead = fb.hp <= 0;
  const ko = aDead || bDead;
  let clashWinnerId = ev.winnerId;
  let koWinnerId: string | null = null;

  if (ko) {
    let winnerId: string;
    let loserId: string;
    if (aDead && bDead) {
      // Double KO: the fighter with more stamina left survives; ties go to side A.
      if (fb.stamina > fa.stamina) {
        winnerId = bId;
        loserId = aId;
      } else {
        winnerId = aId;
        loserId = bId;
      }
      clashWinnerId = winnerId;
    } else if (aDead) {
      winnerId = bId;
      loserId = aId;
      clashWinnerId = bId;
    } else {
      winnerId = aId;
      loserId = bId;
      clashWinnerId = aId;
    }
    koWinnerId = winnerId;

    const winner = next.fighters[winnerId];
    const loser = next.fighters[loserId];
    winner.koCount += 1;
    fa.stance = null;
    fb.stance = null;
    sfx.push('explosion');

    if (winner.koCount >= state.kosToWin) {
      for (const [fid, f] of Object.entries(next.fighters)) {
        f.eliminated = fid !== winnerId;
      }
      next.phase = 'FINISHED';
      next.winners = [winnerId];
      next.lastClash = {
        clashId: next.clashNumber,
        aId,
        bId,
        aStance,
        bStance,
        exhaustedIds,
        damageToA: ev.damageToA,
        damageToB: ev.damageToB,
        outcome: ev.outcome,
        winnerId: clashWinnerId,
        ko: true,
        koWinnerId,
        text
      };
      next.lastEventText = `${text} ${playerName(players, winnerId)} reaches ${state.kosToWin} KOs and wins Blade Clash!`;
      sfx.push('win');
      return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: null };
    }

    // Winner stays on, loser rotates to the back of the queue.
    resetFighter(loser, state.settings.startHp);
    resetFighter(winner, state.settings.startHp);

    let newActive: [string, string];
    if (next.queue.length > 0) {
      const challengerId = next.queue.shift()!;
      const challenger = next.fighters[challengerId];
      if (challenger) resetFighter(challenger, state.settings.startHp);
      next.queue.push(loserId);
      newActive = [winnerId, challengerId];
      text += ` ${playerName(players, winnerId)} scores KO #${winner.koCount}! ${playerName(players, challengerId)} steps up next.`;
    } else {
      newActive = [aId, bId];
      text += ` ${playerName(players, winnerId)} scores KO #${winner.koCount}! Run it back!`;
    }
    next.activeIds = newActive;
    next.lastClash = {
      clashId: next.clashNumber,
      aId,
      bId,
      aStance,
      bStance,
      exhaustedIds,
      damageToA: ev.damageToA,
      damageToB: ev.damageToB,
      outcome: ev.outcome,
      winnerId: clashWinnerId,
      ko: true,
      koWinnerId,
      text
    };
    next.lastEventText = text;
    return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: CLASH_TIMER_MS };
  }

  fa.stance = null;
  fb.stance = null;
  const result: ClashResult = {
    clashId: next.clashNumber,
    aId,
    bId,
    aStance,
    bStance,
    exhaustedIds,
    damageToA: ev.damageToA,
    damageToB: ev.damageToB,
    outcome: ev.outcome,
    winnerId: clashWinnerId,
    ko: false,
    koWinnerId: null,
    text
  };
  next.lastClash = result;
  next.lastEventText = text;
  return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: CLASH_TIMER_MS };
}

export const bladeClashEngine: GameEngineModule<
  BladeState,
  BladePublicView,
  BladePrivateView,
  BladeAction,
  BladeSettings
> = {
  id: 'blade-clash',
  name: 'Blade Clash',
  tagline: 'High-speed reaction duel in a neon ring',
  description:
    'Lock a stance in secret and watch the clash resolve: LIGHT interrupts HEAVY, HEAVY breaks PARRY, PARRY counters LIGHT, and DASH evades for stamina. First to 3 KOs wins while challengers queue up for winner-stays-on duels.',
  category: 'party',
  accentColor: '#a855f7',
  minPlayers: 2,
  maxPlayers: 6,
  defaultSettings: {
    startHp: 100
  },
  settingsSchema: [
    {
      key: 'startHp',
      label: 'Starting HP',
      type: 'number',
      min: 50,
      max: 150
    }
  ],

  createInitialState(players, settings, _rng) {
    const order = players.map((p) => p.id);
    const rawHp = Number(settings?.startHp ?? 100);
    const startHp = Number.isFinite(rawHp) ? clamp(Math.round(rawHp), 40, 200) : 100;

    const fighters: Record<string, BladeFighterState> = {};
    for (const id of order) fighters[id] = makeFighter(id, startHp);

    const activeIds: [string, string] | null = order.length >= 2 ? [order[0], order[1]] : null;
    const queue = order.slice(2);
    const phase: BladePhase = activeIds ? 'DUEL' : 'FINISHED';
    const winners = activeIds ? null : order.length === 1 ? [order[0]] : null;

    let lastEventText = 'Waiting for fighters…';
    if (activeIds) {
      const aName = playerName(players, activeIds[0]);
      const bName = playerName(players, activeIds[1]);
      const nextUp = queue.length > 0 ? ` • ${playerName(players, queue[0])} waits on deck` : '';
      lastEventText = `${aName} vs ${bName} — lock your stance!${nextUp}`;
    }

    return {
      state: {
        settings: { startHp },
        phase,
        playerOrder: order,
        fighters,
        activeIds,
        queue,
        clashNumber: 0,
        kosToWin: KOS_TO_WIN,
        lastClash: null,
        lastEventText,
        winners
      },
      sfx: ['start'],
      scheduleAlarmMs: activeIds ? CLASH_TIMER_MS : null
    };
  },

  reduce(state, action, players, _rng) {
    if (!action || typeof action.playerId !== 'string') {
      throw new Error('Invalid action.');
    }
    const payload = action.payload as BladeAction | null | undefined;
    if (!payload || typeof payload !== 'object' || payload.type !== 'LOCK_STANCE') {
      throw new Error('Invalid action payload.');
    }
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');

    const id = action.playerId;
    const fighter = state.fighters[id];
    if (!fighter) throw new Error('Unknown fighter.');
    if (!state.activeIds || !state.activeIds.includes(id)) {
      throw new Error('You are on deck — wait for your duel.');
    }
    if (fighter.stance !== null) throw new Error('Stance already locked.');
    const requested = payload.stance;
    if (!BLADE_STANCES.includes(requested)) throw new Error('Unknown stance.');

    const activeIds = state.activeIds;
    const next: BladeState = {
      ...state,
      fighters: cloneFighters(state.fighters)
    };
    applyLock(next.fighters[id], requested);

    const bothLocked = activeIds.every((aid) => next.fighters[aid]?.stance != null);
    if (bothLocked) return resolveClash(next, players);

    return {
      state: next,
      sfx: [],
      scheduleAlarmMs: CLASH_TIMER_MS
    };
  },

  onTimer(state, players, _rng) {
    if (state.phase === 'FINISHED' || !state.activeIds) {
      return { state, sfx: [], scheduleAlarmMs: null };
    }
    const next: BladeState = {
      ...state,
      fighters: cloneFighters(state.fighters)
    };
    for (const id of state.activeIds) {
      const f = next.fighters[id];
      if (!f || f.stance !== null) continue;
      // Deterministic auto-lock: throw a LIGHT if stamina allows, otherwise hold PARRY.
      applyLock(f, f.stamina >= STANCE_INFO.light.cost ? 'light' : 'parry');
    }
    return resolveClash(next, players);
  },

  onPlayerRemoved(state, removedId, players, _rng) {
    if (state.phase === 'FINISHED') return { state };
    if (!state.fighters[removedId]) return { state };

    const next: BladeState = {
      ...state,
      playerOrder: state.playerOrder.filter((id) => id !== removedId),
      fighters: cloneFighters(state.fighters),
      queue: state.queue.filter((id) => id !== removedId),
      activeIds: state.activeIds ? [state.activeIds[0], state.activeIds[1]] : null
    };
    delete next.fighters[removedId];
    const removedName = playerName(players, removedId);
    const remaining = next.playerOrder.filter((id) => Boolean(next.fighters[id]));

    if (remaining.length < 2) {
      next.phase = 'FINISHED';
      next.activeIds = null;
      next.queue = [];
      next.winners = remaining.length === 1 ? [remaining[0]] : null;
      next.lastEventText =
        remaining.length === 1
          ? `${removedName} left the arena — ${playerName(players, remaining[0])} wins Blade Clash by forfeit!`
          : `${removedName} left the arena — match cancelled.`;
      return {
        state: next,
        sfx: remaining.length === 1 ? ['leave', 'win'] : ['leave'],
        scheduleAlarmMs: null
      };
    }

    if (next.activeIds && next.activeIds.includes(removedId)) {
      const survivorId = next.activeIds[0] === removedId ? next.activeIds[1] : next.activeIds[0];
      const survivor = next.fighters[survivorId];
      if (survivor) {
        if (survivor.stance !== null) {
          // The pending clash is voided: refund the lock and restore stamina.
          survivor.stamina = MAX_STAMINA;
          survivor.stance = null;
          survivor.requestedStance = null;
          survivor.exhausted = false;
        }
        survivor.hp = Math.max(1, survivor.hp);
      }

      const challengerId = next.queue.shift();
      if (!challengerId) {
        next.phase = 'FINISHED';
        next.activeIds = null;
        next.winners = [survivorId];
        next.lastEventText = `${removedName} fled the ring — ${playerName(players, survivorId)} wins Blade Clash!`;
        return { state: next, sfx: ['leave', 'win'], scheduleAlarmMs: null };
      }
      const challenger = next.fighters[challengerId];
      if (challenger) resetFighter(challenger, state.settings.startHp);
      next.activeIds = [survivorId, challengerId];
      next.lastEventText = `${removedName} fled the ring! ${playerName(players, challengerId)} steps up against ${playerName(players, survivorId)}.`;
    } else {
      next.lastEventText = `${removedName} left the queue.`;
    }

    return { state: next, sfx: ['leave'], scheduleAlarmMs: CLASH_TIMER_MS };
  },

  getPublicView(state): BladePublicView {
    const fighters: Record<string, BladeFighterPublic> = {};
    for (const [id, f] of Object.entries(state.fighters)) {
      fighters[id] = {
        playerId: f.playerId,
        hp: f.hp,
        stamina: f.stamina,
        combo: f.combo,
        koCount: f.koCount,
        eliminated: f.eliminated,
        locked: f.stance !== null,
        exhausted: f.exhausted,
        lastStance: f.lastStance,
        lastOutcome: f.lastOutcome
      };
    }
    return {
      phase: state.phase,
      settings: state.settings,
      playerOrder: [...state.playerOrder],
      fighters,
      activeIds: state.activeIds ? [state.activeIds[0], state.activeIds[1]] : null,
      queue: [...state.queue],
      clashNumber: state.clashNumber,
      kosToWin: state.kosToWin,
      lastClash: state.lastClash,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): BladePrivateView {
    const me = state.fighters[playerId] ?? null;
    const isActive = Boolean(me && state.activeIds?.includes(playerId));
    const opponentId =
      isActive && state.activeIds
        ? state.activeIds[0] === playerId
          ? state.activeIds[1]
          : state.activeIds[0]
        : null;
    const opponent = opponentId ? state.fighters[opponentId] ?? null : null;
    const queueIdx = state.queue.indexOf(playerId);
    return {
      me,
      isActive,
      isMyTurn: Boolean(state.phase === 'DUEL' && isActive && me && me.stance === null),
      lockedStance: me?.stance ?? null,
      requestedStance: me?.requestedStance ?? null,
      isExhausted: me?.exhausted ?? false,
      opponentId,
      opponentLocked: opponent ? opponent.stance !== null : false,
      queuePosition: queueIdx >= 0 ? queueIdx : null,
      nextUpId: state.queue[0] ?? null,
      kosToWin: state.kosToWin
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
