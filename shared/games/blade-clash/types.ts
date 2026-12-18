export type BladeStance = 'light' | 'heavy' | 'parry' | 'dash';

export type BladePhase = 'DUEL' | 'FINISHED';

export type ClashOutcome =
  | 'interrupt'
  | 'guard_break'
  | 'counter'
  | 'dodge_counter'
  | 'dodge'
  | 'trade'
  | 'standoff';

export const BLADE_STANCES: readonly BladeStance[] = ['light', 'heavy', 'parry', 'dash'];

export const MAX_STAMINA = 100;
export const KOS_TO_WIN = 3;
export const CLASH_TIMER_MS = 8000;
export const DASH_COUNTER_DAMAGE = 10;
export const STAMINA_REGEN = { parry: 10, dash: 30 } as const;

export interface StanceInfo {
  label: string;
  cost: number;
  damage: number;
  beats: string;
  beatsStance: BladeStance;
  hint: string;
  glyph: string;
  color: string;
}

/**
 * Triangle: LIGHT interrupts HEAVY, HEAVY guard-breaks PARRY,
 * PARRY counters LIGHT for 22, and DASH evades LIGHT & HEAVY
 * (countering a whiffed HEAVY for 10) while recovering stamina.
 */
export const STANCE_INFO: Record<BladeStance, StanceInfo> = {
  light: {
    label: 'LIGHT',
    cost: 15,
    damage: 18,
    beats: 'HEAVY',
    beatsStance: 'heavy',
    hint: 'Interrupts HEAVY for 18',
    glyph: '⚡',
    color: '#38bdf8'
  },
  heavy: {
    label: 'HEAVY',
    cost: 30,
    damage: 34,
    beats: 'PARRY',
    beatsStance: 'parry',
    hint: 'Guard-breaks PARRY for 34',
    glyph: '🔥',
    color: '#fb923c'
  },
  parry: {
    label: 'PARRY',
    cost: 0,
    damage: 22,
    beats: 'LIGHT',
    beatsStance: 'light',
    hint: 'Counters LIGHT for 22 (+10 stamina)',
    glyph: '🛡️',
    color: '#34d399'
  },
  dash: {
    label: 'DASH',
    cost: 0,
    damage: DASH_COUNTER_DAMAGE,
    beats: 'EVADE',
    beatsStance: 'heavy',
    hint: 'Evades LIGHT & HEAVY (+30 stamina, 10 counter on HEAVY)',
    glyph: '💨',
    color: '#c084fc'
  }
};

export function stanceAffordable(stamina: number, stance: BladeStance): boolean {
  return stamina >= STANCE_INFO[stance].cost;
}

export interface BladeSettings {
  startHp: number;
}

export interface BladeFighterState {
  playerId: string;
  hp: number; // 0..startHp
  stamina: number; // 0..100
  /** Effective stance locked for the pending clash (null when waiting). */
  stance: BladeStance | null;
  /** What the player actually pressed (differs when winded fallback kicks in). */
  requestedStance: BladeStance | null;
  /** True when an unaffordable LIGHT/HEAVY fell back to a PARRY guard. */
  exhausted: boolean;
  combo: number;
  koCount: number;
  eliminated: boolean;
  lastStance: BladeStance | null;
  lastOutcome: ClashOutcome | null;
}

export interface ClashResult {
  clashId: number;
  aId: string;
  bId: string;
  aStance: BladeStance;
  bStance: BladeStance;
  exhaustedIds: string[];
  damageToA: number;
  damageToB: number;
  outcome: ClashOutcome;
  /** Clash damage winner (null on trade / neutral outcomes). */
  winnerId: string | null;
  ko: boolean;
  koWinnerId: string | null;
  text: string;
}

export interface BladeState {
  settings: BladeSettings;
  phase: BladePhase;
  playerOrder: string[];
  fighters: Record<string, BladeFighterState>;
  activeIds: [string, string] | null;
  queue: string[];
  clashNumber: number;
  kosToWin: number;
  lastClash: ClashResult | null;
  lastEventText: string;
  winners: string[] | null;
}

/** Public fighter info — hides a pending stance until both fighters have locked. */
export interface BladeFighterPublic {
  playerId: string;
  hp: number;
  stamina: number;
  combo: number;
  koCount: number;
  eliminated: boolean;
  locked: boolean;
  exhausted: boolean;
  lastStance: BladeStance | null;
  lastOutcome: ClashOutcome | null;
}

export interface BladePublicView {
  phase: BladePhase;
  settings: BladeSettings;
  playerOrder: string[];
  fighters: Record<string, BladeFighterPublic>;
  activeIds: [string, string] | null;
  queue: string[];
  clashNumber: number;
  kosToWin: number;
  lastClash: ClashResult | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface BladePrivateView {
  me: BladeFighterState | null;
  isActive: boolean;
  isMyTurn: boolean;
  lockedStance: BladeStance | null;
  requestedStance: BladeStance | null;
  isExhausted: boolean;
  opponentId: string | null;
  opponentLocked: boolean;
  queuePosition: number | null;
  nextUpId: string | null;
  kosToWin: number;
}

export type BladeAction = {
  type: 'LOCK_STANCE';
  stance: BladeStance;
};
