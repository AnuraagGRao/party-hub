import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  ASCEND_BASE_COST,
  ASCEND_DAMAGE_BONUS,
  ASCEND_MAG_BONUS,
  COVER_THEMES,
  DRAFT_TIMER_MS,
  HEAD_MULT,
  HIT_POINTS,
  JUGGERNOG_DAMAGE_MULT,
  LANE_LABELS,
  LEGS_MULT,
  MAX_GUN_LEVEL,
  MYSTERY_BOX_COST,
  MYSTERY_BOX_WEAPONS,
  PERK_IDS,
  PERK_INFO,
  REPAIR_FREE_HEAL,
  REPAIR_PAID_COST,
  REPAIR_PAID_HEAL,
  TURRET_DAMAGE,
  WAVE_TICK_MS,
  WEAPONS,
  ZOMBIE_INFO,
  type AimMode,
  type CoverTheme,
  type FeedTone,
  type PerkId,
  type SiegeAction,
  type SiegeLane,
  type SiegeLayout,
  type SiegePlayerState,
  type SiegePrivateView,
  type SiegePublicView,
  type SiegeSettings,
  type SiegeState,
  type WeaponId,
  type ZombieKind,
  type ZombieState
} from './types.ts';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function safeRoll(rng: () => number): number {
  const roll = rng();
  if (!Number.isFinite(roll)) return 0;
  return clamp(roll, 0, 0.999999);
}

function randInt(rng: () => number, n: number): number {
  return Math.min(n - 1, Math.floor(safeRoll(rng) * n));
}

function pickFrom<T>(items: readonly T[], rng: () => number): T {
  return items[randInt(rng, items.length)];
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Survivor';
}

function dedupeSfx(cues: SfxCue[]): SfxCue[] {
  return cues.filter((cue, idx) => cues.indexOf(cue) === idx);
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function clonePlayers(
  players: Record<string, SiegePlayerState>
): Record<string, SiegePlayerState> {
  const out: Record<string, SiegePlayerState> = {};
  for (const [id, p] of Object.entries(players)) {
    out[id] = { ...p, perks: [...p.perks] };
  }
  return out;
}

function cloneState(state: SiegeState): SiegeState {
  const draftOptions: Record<string, PerkId[]> = {};
  for (const [id, opts] of Object.entries(state.draftOptions)) {
    draftOptions[id] = [...opts];
  }
  return {
    ...state,
    settings: { ...state.settings },
    playerOrder: [...state.playerOrder],
    players: clonePlayers(state.players),
    layout: { ...state.layout, lanes: [...state.layout.lanes] as [string, string, string] },
    zombies: state.zombies.map((z) => ({ ...z })),
    feed: state.feed.map((f) => ({ ...f })),
    lastShot: state.lastShot ? { ...state.lastShot } : null,
    draftOptions,
    draftPicks: { ...state.draftPicks },
    winners: state.winners ? [...state.winners] : null
  };
}

function pushFeed(state: SiegeState, text: string, tone: FeedTone): void {
  state.feed = [...state.feed, { id: state.nextEventId++, text, tone }].slice(-12);
}

function effectiveMagSize(p: SiegePlayerState): number {
  const def = WEAPONS[p.weapon];
  let mult = 1 + ASCEND_MAG_BONUS * p.gunLevel;
  if (p.perks.includes('rapid_mag')) mult *= 1.5;
  return Math.max(1, Math.round(def.mag * mult));
}

function computeShotDamage(p: SiegePlayerState, aim: AimMode): number {
  const def = WEAPONS[p.weapon];
  let dmg = def.damage * def.pellets * (1 + ASCEND_DAMAGE_BONUS * p.gunLevel);
  if (p.perks.includes('hollow_point')) dmg *= 1.25;
  dmg *= aim === 'head' ? HEAD_MULT : LEGS_MULT;
  return Math.max(1, Math.round(dmg));
}

function ascendCostFor(gunLevel: number): number {
  return ASCEND_BASE_COST * (gunLevel + 1);
}

function killPointsFor(kind: ZombieKind, p: SiegePlayerState): number {
  const base = ZOMBIE_INFO[kind].killPoints;
  return p.perks.includes('bounty_hunter') ? Math.round(base * 1.5) : base;
}

function generateLayout(rng: () => number): SiegeLayout {
  const layoutSeed = Math.floor(safeRoll(rng) * 0xffffffff);
  const altarLane = randInt(rng, 3) as SiegeLane;
  const otherLanes = ([0, 1, 2] as SiegeLane[]).filter((l) => l !== altarLane);
  const boxLane = otherLanes[randInt(rng, otherLanes.length)];
  const coverTheme = pickFrom<CoverTheme>(COVER_THEMES, rng);
  return {
    layoutSeed,
    lanes: [...LANE_LABELS] as [string, string, string],
    altarLane,
    boxLane,
    coverTheme
  };
}

function spawnWaveZombies(wave: number, rng: () => number): ZombieState[] {
  const count = Math.min(14, 3 + wave);
  const hpScale = 1 + 0.16 * (wave - 1);
  const zombies: ZombieState[] = [];
  let juggernauts = wave >= 3 ? 1 + Math.floor((wave - 3) / 3) : 0;
  const lopeChance = wave >= 2 ? 0.22 : 0;
  const skitterChance = 0.18 + Math.min(0.18, (wave - 1) * 0.02);

  for (let i = 0; i < count; i++) {
    let kind: ZombieKind;
    if (juggernauts > 0 && i === 0) {
      kind = 'juggernaut';
      juggernauts--;
    } else {
      const roll = safeRoll(rng);
      if (roll < lopeChance) kind = 'lope';
      else if (roll < lopeChance + skitterChance) kind = 'skitter';
      else kind = 'shambler';
    }
    const info = ZOMBIE_INFO[kind];
    const maxHp = Math.max(1, Math.round(info.baseHp * hpScale));
    zombies.push({
      id: `z-${wave}-${i + 1}`,
      kind,
      lane: randInt(rng, 3) as SiegeLane,
      dist: 100,
      hp: maxHp,
      maxHp,
      crippled: false
    });
  }
  return zombies;
}

function buildDraftOptions(state: SiegeState, rng: () => number): Record<string, PerkId[]> {
  const options: Record<string, PerkId[]> = {};
  for (const id of state.playerOrder) {
    const p = state.players[id];
    if (!p) continue;
    const unowned = PERK_IDS.filter((perk) => !p.perks.includes(perk));
    const owned = PERK_IDS.filter((perk) => p.perks.includes(perk));
    let pool: PerkId[];
    if (unowned.length >= 3) {
      pool = shuffle(unowned, rng).slice(0, 3);
    } else {
      pool = [...shuffle(unowned, rng), ...shuffle(owned, rng)].slice(0, 3);
    }
    options[id] = pool;
  }
  return options;
}

function enterDraft(state: SiegeState, rng: () => number): void {
  state.phase = 'DRAFT';
  state.draftRound += 1;
  state.draftPicks = {};
  state.draftOptions = buildDraftOptions(state, rng);
  state.lastEventText = `Wave ${state.wave} cleared! Draft one roguelite perk.`;
  pushFeed(state, `WAVE ${state.wave} CLEARED — perk draft open!`, 'draft');
}

function spawnNextWave(state: SiegeState, rng: () => number): void {
  state.wave += 1;
  state.bestWave = Math.max(state.bestWave, state.wave);
  state.zombies = spawnWaveZombies(state.wave, rng);
  state.phase = 'WAVE';
  state.draftOptions = {};
  state.draftPicks = {};
  state.lastShot = null;
  const juggCount = state.zombies.filter((z) => z.kind === 'juggernaut').length;
  const bossNote = juggCount > 0 ? ` • ${juggCount} JUGGERNAUT inbound!` : '';
  state.lastEventText = `Wave ${state.wave} incoming — ${state.zombies.length} hostiles${bossNote}`;
  pushFeed(state, `WAVE ${state.wave} — ${state.zombies.length} hostiles incoming${bossNote}`, 'system');
}

function mvpPlayerId(state: SiegeState): string | null {
  if (state.playerOrder.length === 0) return null;
  const ranked = [...state.playerOrder].sort((a, b) => {
    const pa = state.players[a];
    const pb = state.players[b];
    const scoreDiff = (pb?.score ?? 0) - (pa?.score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const killDiff = (pb?.kills ?? 0) - (pa?.kills ?? 0);
    if (killDiff !== 0) return killDiff;
    return state.playerOrder.indexOf(a) - state.playerOrder.indexOf(b);
  });
  return ranked[0] ?? null;
}

function finishDefeat(
  state: SiegeState,
  players: Player[],
  sfx: SfxCue[]
): EngineOutput<SiegeState> {
  state.phase = 'FINISHED';
  state.bestWave = Math.max(state.bestWave, state.wave);
  const mvp = mvpPlayerId(state);
  state.winners = mvp ? [mvp] : [];
  state.lastEventText = mvp
    ? `Barricade breached on Wave ${state.wave}! Squad MVP: ${playerName(players, mvp)} with ${
        state.players[mvp]?.score ?? 0
      } pts.`
    : `Barricade breached on Wave ${state.wave}!`;
  pushFeed(state, `BARRICADE BREACHED — squad wiped on Wave ${state.wave}`, 'barricade');
  sfx.push('explosion', 'win');
  return { state, sfx: dedupeSfx(sfx), scheduleAlarmMs: null };
}

function resolveTargetIndex(
  zombies: ZombieState[],
  orderIdx: number,
  payload: Extract<SiegeAction, { type: 'SHOOT' }>
): number {
  if (payload.zombieId !== undefined) {
    if (typeof payload.zombieId !== 'string') throw new Error('Invalid zombie target.');
    const idx = zombies.findIndex((z) => z.id === payload.zombieId);
    if (idx < 0) throw new Error('Target zombie is no longer alive.');
    return idx;
  }

  const closestInLane = (lane: number): number => {
    let best = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (z.lane === lane && z.dist < bestDist) {
        best = i;
        bestDist = z.dist;
      }
    }
    return best;
  };

  if (payload.lane !== undefined) {
    const lane = Number(payload.lane);
    if (!Number.isInteger(lane) || lane < 0 || lane > 2) {
      throw new Error('Invalid lane.');
    }
    const idx = closestInLane(lane);
    if (idx < 0) throw new Error('No zombies in that lane.');
    return idx;
  }

  const defaultLane = ((orderIdx % 3) + 3) % 3;
  const inDefault = closestInLane(defaultLane);
  if (inDefault >= 0) return inDefault;

  let best = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < zombies.length; i++) {
    if (zombies[i].dist < bestDist) {
      best = i;
      bestDist = zombies[i].dist;
    }
  }
  if (best < 0) throw new Error('No zombies remain.');
  return best;
}

function applyTickWave(
  state: SiegeState,
  players: Player[],
  rng: () => number
): EngineOutput<SiegeState> {
  const next = cloneState(state);
  const sfx: SfxCue[] = [];
  next.tick += 1;
  const hasJuggernog = next.playerOrder.some((id) =>
    next.players[id]?.perks.includes('juggernog_wall')
  );

  for (const z of next.zombies) {
    const info = ZOMBIE_INFO[z.kind];
    if (z.kind === 'lope' && safeRoll(rng) < 0.35) {
      z.lane = ((z.lane + 1 + randInt(rng, 2)) % 3) as SiegeLane;
    }
    const speed = info.speed * (z.crippled ? 0.5 : 1);
    z.dist = Math.max(0, z.dist - speed);
    if (z.dist <= 0) {
      let dmg = info.barricadeDamage;
      if (hasJuggernog) dmg = Math.max(1, Math.round(dmg * JUGGERNOG_DAMAGE_MULT));
      next.barricade = Math.max(0, next.barricade - dmg);
      pushFeed(next, `${info.label} attacks the barricade -${dmg} HP`, 'barricade');
      sfx.push('bomb_tick');
    }
  }

  if (next.barricade <= 0) {
    return finishDefeat(next, players, sfx);
  }

  // Auto-turret perk: each owner's sentry shoots the closest zombie each tick.
  const turretOwners = next.playerOrder.filter((id) =>
    next.players[id]?.perks.includes('auto_turret')
  );
  for (const ownerId of turretOwners) {
    if (next.zombies.length === 0) break;
    const owner = next.players[ownerId];
    if (!owner) continue;
    let targetIdx = 0;
    for (let i = 1; i < next.zombies.length; i++) {
      if (next.zombies[i].dist < next.zombies[targetIdx].dist) targetIdx = i;
    }
    const target = next.zombies[targetIdx];
    const info = ZOMBIE_INFO[target.kind];
    target.hp = Math.max(0, target.hp - TURRET_DAMAGE);
    sfx.push('capture');
    if (target.hp <= 0) {
      next.zombies.splice(targetIdx, 1);
      const bonus = killPointsFor(target.kind, owner);
      owner.points += bonus;
      owner.score += bonus;
      owner.kills += 1;
      pushFeed(
        next,
        `${playerName(players, ownerId)}'s AUTO TURRET shredded ${info.label} +${bonus} pts`,
        'turret'
      );
      sfx.push('explosion');
    } else {
      pushFeed(
        next,
        `${playerName(players, ownerId)}'s AUTO TURRET hits ${info.label} -${TURRET_DAMAGE} HP`,
        'turret'
      );
    }
  }

  if (next.zombies.length === 0) {
    enterDraft(next, rng);
    sfx.push('reveal');
    return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: DRAFT_TIMER_MS };
  }

  next.lastEventText = `Wave ${next.wave} — ${next.zombies.length} hostile(s) advancing • Barricade ${next.barricade}/${next.maxBarricade}`;
  sfx.push('tick');
  return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: WAVE_TICK_MS };
}

export const zombieSiegeEngine: GameEngineModule<
  SiegeState,
  SiegePublicView,
  SiegePrivateView,
  SiegeAction,
  SiegeSettings
> = {
  id: 'zombie-siege',
  name: 'Zombie Siege',
  tagline: 'Brutalist co-op wave survival with roguelite drafts',
  description:
    'Hold the barricade against escalating lanes of Shamblers, Skitters, Lopes, and Juggernauts. Shoot for headshots or cripple legs, reload, repair the wall, ascend your weapon at the Altar, roll the Mystery Box, and draft roguelite perks between waves.',
  category: 'party',
  accentColor: '#84cc16',
  minPlayers: 1,
  maxPlayers: 6,
  defaultSettings: {
    startBarricade: 100
  },
  settingsSchema: [
    {
      key: 'startBarricade',
      label: 'Starting Barricade',
      type: 'number',
      min: 80,
      max: 150
    }
  ],

  createInitialState(players, settings, rng) {
    const rawBarricade = Number(settings?.startBarricade ?? 100);
    const startBarricade = Number.isFinite(rawBarricade)
      ? clamp(Math.round(rawBarricade), 80, 150)
      : 100;

    const order = players.map((p) => p.id);
    const playerStates: Record<string, SiegePlayerState> = {};
    for (const id of order) {
      playerStates[id] = {
        playerId: id,
        points: 0,
        score: 0,
        kills: 0,
        weapon: 'pistol',
        ammo: WEAPONS.pistol.mag,
        gunLevel: 0,
        perks: []
      };
    }

    const layout = generateLayout(rng);
    const zombies = spawnWaveZombies(1, rng);
    const state: SiegeState = {
      settings: { startBarricade },
      phase: 'WAVE',
      playerOrder: order,
      players: playerStates,
      wave: 1,
      bestWave: 1,
      barricade: startBarricade,
      maxBarricade: startBarricade,
      layout,
      zombies,
      feed: [],
      nextEventId: 1,
      lastShot: null,
      draftRound: 0,
      draftOptions: {},
      draftPicks: {},
      tick: 0,
      lastEventText: `Wave 1 — ${zombies.length} hostiles converging on the ${layout.coverTheme} barricade!`,
      winners: null
    };
    pushFeed(
      state,
      `WAVE 1 — ${layout.coverTheme.toUpperCase()} SIEGE • Altar ${
        layout.lanes[layout.altarLane]
      } • Box ${layout.lanes[layout.boxLane]}`,
      'system'
    );

    return {
      state,
      sfx: ['start'],
      scheduleAlarmMs: WAVE_TICK_MS
    };
  },

  reduce(state, action, players, rng) {
    if (!action || typeof action.playerId !== 'string') {
      throw new Error('Invalid action.');
    }
    const payload = action.payload as SiegeAction | null | undefined;
    if (!payload || typeof payload !== 'object' || typeof payload.type !== 'string') {
      throw new Error('Invalid action payload.');
    }
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');

    const playerId = action.playerId;

    if (payload.type === 'TICK_WAVE') {
      if (state.phase !== 'WAVE') throw new Error('No wave is active.');
      if (!state.players[playerId]) throw new Error('Unknown survivor.');
      return applyTickWave(state, players, rng);
    }

    const me = state.players[playerId];
    if (!me) throw new Error('Unknown survivor.');

    switch (payload.type) {
      case 'SHOOT': {
        if (state.phase !== 'WAVE') throw new Error('Shooting is only available during a wave.');
        const aim = payload.aim;
        if (aim !== 'head' && aim !== 'legs') throw new Error('Invalid aim mode.');
        if (me.ammo <= 0) throw new Error('Magazine empty — reload!');

        const next = cloneState(state);
        const p = next.players[playerId];
        const orderIdx = next.playerOrder.indexOf(playerId);
        const targetIdx = resolveTargetIndex(next.zombies, orderIdx, payload);
        const target = next.zombies[targetIdx];
        const info = ZOMBIE_INFO[target.kind];
        const weapon = p.weapon;

        p.ammo = Math.max(0, p.ammo - 1);
        const damage = computeShotDamage(p, aim);
        target.hp = Math.max(0, target.hp - damage);
        if (aim === 'legs') target.crippled = true;

        const fxId = next.nextEventId;
        p.points += HIT_POINTS;
        p.score += HIT_POINTS;
        const sfx: SfxCue[] = ['capture'];
        let killed = false;

        if (target.hp <= 0) {
          killed = true;
          next.zombies.splice(targetIdx, 1);
          const bonus = killPointsFor(target.kind, p);
          p.points += bonus;
          p.score += bonus;
          p.kills += 1;
          pushFeed(
            next,
            `${playerName(players, playerId)} ${
              aim === 'head' ? 'HEADSHOT' : 'CRIPPLED'
            } ${info.label} +${HIT_POINTS + bonus} pts`,
            'kill'
          );
          sfx.push('explosion');
        } else if (aim === 'legs') {
          pushFeed(
            next,
            `${playerName(players, playerId)} shot ${info.label}'s LEGS -${damage} HP — CRAWLING!`,
            'hit'
          );
        } else {
          pushFeed(
            next,
            `${playerName(players, playerId)} HEADSHOT ${info.label} -${damage} HP`,
            'hit'
          );
        }

        next.lastShot = {
          id: fxId,
          playerId,
          zombieId: target.id,
          lane: target.lane,
          aim,
          damage,
          killed,
          dist: target.dist,
          weapon
        };

        if (next.zombies.length === 0) {
          enterDraft(next, rng);
          sfx.push('reveal');
          return { state: next, sfx: dedupeSfx(sfx), scheduleAlarmMs: DRAFT_TIMER_MS };
        }

        next.lastEventText = killed
          ? `${playerName(players, playerId)} killed ${info.label}! Wave ${next.wave} remaining: ${next.zombies.length}`
          : `${playerName(players, playerId)} hit ${info.label} for ${damage} (${aim.toUpperCase()}).`;
        return { state: next, sfx: dedupeSfx(sfx) };
      }

      case 'RELOAD': {
        const next = cloneState(state);
        const p = next.players[playerId];
        p.ammo = effectiveMagSize(p);
        next.lastEventText = `${playerName(players, playerId)} reloaded ${WEAPONS[p.weapon].label}.`;
        return { state: next, sfx: ['chute'] };
      }

      case 'REPAIR_BARRICADE': {
        if (state.barricade >= state.maxBarricade) {
          throw new Error('Barricade already at full health.');
        }
        const next = cloneState(state);
        const p = next.players[playerId];
        const paid = p.points >= REPAIR_PAID_COST;
        if (paid) p.points -= REPAIR_PAID_COST;
        let heal = paid ? REPAIR_PAID_HEAL : REPAIR_FREE_HEAL;
        if (p.perks.includes('welder')) heal = Math.round(heal * 1.5);
        const before = next.barricade;
        next.barricade = Math.min(next.maxBarricade, next.barricade + heal);
        const healed = next.barricade - before;
        pushFeed(
          next,
          `${playerName(players, playerId)} ${
            paid ? 'welded' : 'jury-rigged'
          } the barricade +${healed} HP${paid ? ` (-${REPAIR_PAID_COST} pts)` : ' (FREE)'}`,
          'repair'
        );
        next.lastEventText = paid
          ? `${playerName(players, playerId)} repaired the barricade +${healed} HP (-${REPAIR_PAID_COST} pts).`
          : `${playerName(players, playerId)} emergency patch +${healed} HP!`;
        return { state: next, sfx: ['defuse'] };
      }

      case 'ASCEND_GUN': {
        if (me.gunLevel >= MAX_GUN_LEVEL) throw new Error('Weapon is already fully ascended.');
        const cost = ascendCostFor(me.gunLevel);
        if (me.points < cost) throw new Error(`Need ${cost} points to ascend.`);
        const next = cloneState(state);
        const p = next.players[playerId];
        p.points -= cost;
        p.gunLevel += 1;
        p.ammo = effectiveMagSize(p);
        pushFeed(
          next,
          `${playerName(players, playerId)} ascended ${WEAPONS[p.weapon].label} to Lv.${p.gunLevel}! (-${cost} pts)`,
          'repair'
        );
        next.lastEventText = `${playerName(players, playerId)} ascended to Lv.${p.gunLevel}/${MAX_GUN_LEVEL}!`;
        return { state: next, sfx: ['cash', 'reveal'] };
      }

      case 'MYSTERY_BOX': {
        if (me.points < MYSTERY_BOX_COST) {
          throw new Error(`Need ${MYSTERY_BOX_COST} points for the Mystery Box.`);
        }
        const next = cloneState(state);
        const p = next.players[playerId];
        p.points -= MYSTERY_BOX_COST;
        const rolled = pickFrom<WeaponId>(MYSTERY_BOX_WEAPONS, rng);
        p.weapon = rolled;
        p.ammo = effectiveMagSize(p);
        pushFeed(
          next,
          `${playerName(players, playerId)} rolled ${WEAPONS[rolled].label} from the Mystery Box! (-${MYSTERY_BOX_COST} pts)`,
          'draft'
        );
        next.lastEventText = `${playerName(players, playerId)} pulled ${WEAPONS[rolled].label} from the Mystery Box!`;
        return { state: next, sfx: ['cash', 'card_draw'] };
      }

      case 'PICK_PERK': {
        if (state.phase !== 'DRAFT') throw new Error('Perks can only be drafted between waves.');
        const perkId = payload.perkId;
        if (!PERK_IDS.includes(perkId)) throw new Error('Unknown perk.');
        if (state.draftPicks[playerId]) throw new Error('Perk already drafted this round.');
        const options = state.draftOptions[playerId] ?? [];
        if (!options.includes(perkId)) throw new Error('Perk not offered in this draft.');

        const next = cloneState(state);
        const p = next.players[playerId];
        next.draftPicks[playerId] = perkId;
        p.perks = [...p.perks, perkId];
        p.ammo = effectiveMagSize(p);
        pushFeed(
          next,
          `${playerName(players, playerId)} drafted ${PERK_INFO[perkId].label}!`,
          'draft'
        );
        const allPicked = next.playerOrder.every(
          (id) => Boolean(next.players[id]) && Boolean(next.draftPicks[id])
        );
        if (allPicked) {
          spawnNextWave(next, rng);
          return {
            state: next,
            sfx: ['card_play', 'turn'],
            scheduleAlarmMs: WAVE_TICK_MS
          };
        }
        const remaining = next.playerOrder.filter((id) => !next.draftPicks[id]).length;
        next.lastEventText = `${playerName(players, playerId)} drafted ${
          PERK_INFO[perkId].label
        } — waiting on ${remaining} survivor(s)…`;
        return { state: next, sfx: ['card_play'] };
      }

      default:
        throw new Error('Unknown action.');
    }
  },

  onTimer(state, players, rng) {
    if (state.phase === 'FINISHED') {
      return { state, sfx: [], scheduleAlarmMs: null };
    }
    if (state.phase === 'DRAFT') {
      const next = cloneState(state);
      let changed = false;
      for (const id of next.playerOrder) {
        const p = next.players[id];
        if (!p || next.draftPicks[id]) continue;
        const options = next.draftOptions[id] ?? [];
        const choice = options[0] ?? PERK_IDS.find((perk) => !p.perks.includes(perk)) ?? PERK_IDS[0];
        next.draftPicks[id] = choice;
        p.perks = [...p.perks, choice];
        p.ammo = effectiveMagSize(p);
        pushFeed(next, `${playerName(players, id)} auto-drafted ${PERK_INFO[choice].label}`, 'draft');
        changed = true;
      }
      spawnNextWave(next, rng);
      const sfx: SfxCue[] = changed ? ['card_play', 'turn'] : ['turn'];
      return { state: next, sfx, scheduleAlarmMs: WAVE_TICK_MS };
    }
    return applyTickWave(state, players, rng);
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    if (state.phase === 'FINISHED') return { state };
    if (!state.players[removedPlayerId]) return { state };
    const next = cloneState(state);
    const removedName = playerName(players, removedPlayerId);
    delete next.players[removedPlayerId];
    next.playerOrder = next.playerOrder.filter((id) => id !== removedPlayerId);
    delete next.draftOptions[removedPlayerId];
    delete next.draftPicks[removedPlayerId];
    pushFeed(next, `${removedName} left the siege.`, 'system');

    if (next.playerOrder.length === 0) {
      next.phase = 'FINISHED';
      next.winners = [];
      next.lastEventText = 'The last survivor left the siege.';
      return { state: next, sfx: ['leave'], scheduleAlarmMs: null };
    }

    if (next.phase === 'DRAFT') {
      const allPicked = next.playerOrder.every(
        (id) => Boolean(next.players[id]) && Boolean(next.draftPicks[id])
      );
      if (allPicked) {
        spawnNextWave(next, rng);
        return { state: next, sfx: ['leave', 'turn'], scheduleAlarmMs: WAVE_TICK_MS };
      }
    }
    return { state: next, sfx: ['leave'] };
  },

  getPublicView(state): SiegePublicView {
    const draftOptions: Record<string, PerkId[]> = {};
    for (const [id, opts] of Object.entries(state.draftOptions)) {
      draftOptions[id] = [...opts];
    }
    return {
      phase: state.phase,
      settings: { ...state.settings },
      playerOrder: [...state.playerOrder],
      players: clonePlayers(state.players),
      wave: state.wave,
      bestWave: state.bestWave,
      barricade: state.barricade,
      maxBarricade: state.maxBarricade,
      layout: {
        ...state.layout,
        lanes: [...state.layout.lanes] as [string, string, string]
      },
      zombies: state.zombies.map((z) => ({ ...z })),
      feed: state.feed.map((f) => ({ ...f })),
      lastShot: state.lastShot ? { ...state.lastShot } : null,
      draftRound: state.draftRound,
      draftOptions,
      draftPicks: { ...state.draftPicks },
      tick: state.tick,
      lastEventText: state.lastEventText,
      winners: state.winners ? [...state.winners] : null
    };
  },

  getPrivateView(state, playerId): SiegePrivateView {
    const me = state.players[playerId] ?? null;
    const orderIdx = state.playerOrder.indexOf(playerId);
    const myLane = (orderIdx >= 0 ? orderIdx % 3 : 1) as SiegeLane;
    const weaponInfo = WEAPONS[me?.weapon ?? 'pistol'];
    const effectiveMag = me ? effectiveMagSize(me) : weaponInfo.mag;
    const fallbackPlayer: SiegePlayerState = {
      playerId: '',
      points: 0,
      score: 0,
      kills: 0,
      weapon: 'pistol',
      ammo: 0,
      gunLevel: 0,
      perks: []
    };
    const effectiveDamage = computeShotDamage(me ?? fallbackPlayer, 'head');
    const myDraftOptions =
      state.phase === 'DRAFT' && me ? [...(state.draftOptions[playerId] ?? [])] : [];
    const hasPickedPerk = Boolean(state.draftPicks[playerId]);
    const ascendMaxed = Boolean(me && me.gunLevel >= MAX_GUN_LEVEL);
    const ascendCost = me && !ascendMaxed ? ascendCostFor(me.gunLevel) : null;
    return {
      me: me ? { ...me, perks: [...me.perks] } : null,
      myLane,
      weaponInfo: { ...weaponInfo },
      effectiveMag,
      effectiveDamage,
      myDraftOptions,
      hasPickedPerk,
      canPickPerk:
        state.phase === 'DRAFT' && Boolean(me) && !hasPickedPerk && myDraftOptions.length > 0,
      ascendCost,
      ascendMaxed,
      canAffordAscend: Boolean(me && ascendCost !== null && me.points >= ascendCost),
      canAffordBox: Boolean(me && me.points >= MYSTERY_BOX_COST),
      hasAutoTurret: Boolean(me?.perks.includes('auto_turret'))
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
