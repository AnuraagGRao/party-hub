import type { PerkId } from '../../../shared/games/zombie-siege/types.ts';

export type PerkTier = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export interface PerkVisual {
  /** One-glance stat callout shown big on the card. */
  power: string;
  tier: PerkTier;
  /** Vibrant tier color used for the rarity ribbon + glow. */
  tierColor: string;
}

export const PERK_VISUAL: Record<PerkId, PerkVisual> = {
  hollow_point: { power: '+25% DAMAGE', tier: 'RARE', tierColor: '#84cc16' },
  rapid_mag: { power: '+50% MAG SIZE', tier: 'RARE', tierColor: '#38bdf8' },
  welder: { power: '+50% REPAIR', tier: 'COMMON', tierColor: '#f59e0b' },
  juggernog_wall: { power: '-30% WALL DMG', tier: 'EPIC', tierColor: '#a78bfa' },
  bounty_hunter: { power: '+50% KILL PTS', tier: 'EPIC', tierColor: '#f472b6' },
  auto_turret: { power: 'AUTO SENTRY', tier: 'LEGENDARY', tierColor: '#22d3ee' }
};

export const MUZZLE_COLOR: Record<string, string> = {
  pistol: '#fde047',
  smg: '#fb923c',
  shotgun: '#f97316',
  rail_rifle: '#38bdf8',
  plasma_lmg: '#a3e635'
};
