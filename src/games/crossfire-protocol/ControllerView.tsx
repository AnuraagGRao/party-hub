import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Crosshair,
  Flame,
  Heart,
  RotateCcw,
  Shield,
  Skull
} from 'lucide-react';
import {
  LOADOUTS,
  LOADOUT_ORDER,
  MAP,
  MAP_SIZE,
  isSolidTile,
  type CrossfireAction,
  type CrossfirePlayerState,
  type CrossfirePrivateView,
  type CrossfirePublicView,
  type LoadoutId
} from '../../../shared/games/crossfire-protocol/types.ts';
import { castRay } from '../../../shared/games/crossfire-protocol/engine.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

const TAU = Math.PI * 2;

const STICK_DEADZONE = 0.16;
const STICK_TRAVEL_PX = 30;
const POSE_INTERVAL_MS = 125;
const PLAYER_COLLISION_RADIUS = 0.29;
const MOVE_SPEED = 3.25;
const STRAFE_SPEED = 2.75;
const TURN_SPEED = 3.0;
const LOOK_DRAG_DEADZONE = 0.1;
const PLANE = 0.68;
const FOG_DIST = 15;
const SHADE_STEPS = 30;
const RELOAD_LOCK_MS = 320;
const RELOAD_UI_MS = 420;
const RING_CIRC = 2 * Math.PI * 45;
const HIT_MARKER_DIRS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
];

interface HitMarkerState {
  start: number;
  until: number;
  kill: boolean;
}

interface KillToastState {
  id: number;
  victim: string;
  streak: number;
  firstBlood: boolean;
}

function streakWord(streak: number): string {
  if (streak >= 5) return 'UNSTOPPABLE';
  if (streak === 4) return 'RAMPAGE';
  if (streak === 3) return 'TRIPLE KILL';
  return 'DOUBLE KILL';
}
const MOVE_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight'
]);

const FOG_RGB: [number, number, number] = [9, 14, 26];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = angle % TAU;
  if (a < 0) a += TAU;
  return a;
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

function tileAt(map: number[][], tx: number, ty: number): number {
  const row = map[ty];
  if (!row || tx < 0 || tx >= row.length) return 1;
  return row[tx] ?? 1;
}

function isWalkable(map: number[][], x: number, y: number, radius: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x - radius < 0 || y - radius < 0 || x + radius > MAP_SIZE || y + radius > MAP_SIZE) {
    return false;
  }
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (isSolidTile(tileAt(map, tx, ty))) return false;
    }
  }
  return true;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function buildShadeTable(base: [number, number, number]): string[][] {
  return [0, 1].map((side) => {
    const sideMul = side === 0 ? 1 : 0.7;
    const arr: string[] = [];
    for (let i = 0; i < SHADE_STEPS; i++) {
      const ratio = (i + 0.5) / SHADE_STEPS;
      const visible = 1 - Math.pow(ratio, 1.15) * 0.86;
      const fogMix = ratio * 0.55;
      const lit = sideMul * visible * (1 - fogMix);
      const r = Math.round(base[0] * lit + FOG_RGB[0] * fogMix + FOG_RGB[0] * 0.25);
      const g = Math.round(base[1] * lit + FOG_RGB[1] * fogMix + FOG_RGB[1] * 0.25);
      const b = Math.round(base[2] * lit + FOG_RGB[2] * fogMix + FOG_RGB[2] * 0.25);
      arr.push(`rgb(${r},${g},${b})`);
    }
    return arr;
  });
}

/** [tileKind 0=wall/1=crate][side 0=E-W face/1=N-S face][fog shade step] */
const WALL_PALETTE: string[][][] = [
  buildShadeTable([82, 106, 140]),
  buildShadeTable([158, 96, 40])
];

function strokeCrosshair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  gap: number,
  len: number,
  color: string,
  width: number
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(cx - gap - len, cy);
  ctx.lineTo(cx - gap, cy);
  ctx.moveTo(cx + gap, cy);
  ctx.lineTo(cx + gap + len, cy);
  ctx.moveTo(cx, cy - gap - len);
  ctx.lineTo(cx, cy - gap);
  ctx.moveTo(cx, cy + gap);
  ctx.lineTo(cx, cy + gap + len);
  ctx.stroke();
}

interface EnemySprite {
  id: string;
  color: string;
  hp: number;
  loadout: LoadoutId;
  depth: number;
  sx: number;
  top: number;
  bottom: number;
  width: number;
  name: string;
  flashUntil: number;
}

function drawOperative(
  ctx: CanvasRenderingContext2D,
  s: EnemySprite,
  now: number,
  aimed: boolean
): void {
  const H = s.bottom - s.top;
  const W = s.width;
  const cx = s.sx;
  const y0 = s.top;
  const color = s.color;
  const fogAlpha = clamp(1.15 - s.depth / 16, 0.35, 1);

  ctx.save();
  ctx.globalAlpha = fogAlpha;

  // Ground shadow
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx, s.bottom, W * 0.42, Math.max(2, H * 0.035), 0, 0, TAU);
  ctx.fill();

  // Colored shoulder glow (layered alpha — zero shadowBlur for mobile FPS)
  ctx.fillStyle = color;
  roundRectPath(ctx, cx - W * 0.5, y0 + H * 0.25, W, H * 0.2, H * 0.08);
  ctx.globalAlpha = fogAlpha * 0.35;
  ctx.fill();
  ctx.globalAlpha = fogAlpha;
  roundRectPath(ctx, cx - W * 0.46, y0 + H * 0.28, W * 0.92, H * 0.14, H * 0.06);
  ctx.fill();

  // Legs
  ctx.fillStyle = '#0b1220';
  roundRectPath(ctx, cx - W * 0.34, y0 + H * 0.68, W * 0.26, H * 0.32, W * 0.08);
  ctx.fill();
  roundRectPath(ctx, cx + W * 0.08, y0 + H * 0.68, W * 0.26, H * 0.32, W * 0.08);
  ctx.fill();
  // Knee pads
  ctx.fillStyle = color;
  ctx.fillRect(cx - W * 0.3, y0 + H * 0.82, W * 0.18, H * 0.035);
  ctx.fillRect(cx + W * 0.12, y0 + H * 0.82, W * 0.18, H * 0.035);

  // Torso armor
  ctx.fillStyle = '#111c2e';
  roundRectPath(ctx, cx - W * 0.36, y0 + H * 0.3, W * 0.72, H * 0.42, W * 0.12);
  ctx.fill();
  // Team color chest plate + shoulders
  ctx.fillStyle = color;
  roundRectPath(ctx, cx - W * 0.3, y0 + H * 0.33, W * 0.6, H * 0.13, W * 0.06);
  ctx.fill();
  roundRectPath(ctx, cx - W * 0.5, y0 + H * 0.31, W * 0.22, H * 0.14, W * 0.07);
  ctx.fill();
  roundRectPath(ctx, cx + W * 0.28, y0 + H * 0.31, W * 0.22, H * 0.14, W * 0.07);
  ctx.fill();
  // Dark tactical vest
  ctx.fillStyle = 'rgba(2,6,23,0.65)';
  roundRectPath(ctx, cx - W * 0.2, y0 + H * 0.47, W * 0.4, H * 0.2, W * 0.05);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(cx - W * 0.2, y0 + H * 0.54, W * 0.4, H * 0.028);

  // Rifle held across chest
  ctx.save();
  ctx.translate(cx, y0 + H * 0.5);
  ctx.rotate(-0.22);
  ctx.fillStyle = '#05080f';
  roundRectPath(ctx, -W * 0.56, -H * 0.035, W * 1.12, H * 0.075, H * 0.02);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillRect(-W * 0.56, -H * 0.05, W * 0.14, H * 0.1);
  ctx.fillStyle = color;
  ctx.fillRect(W * 0.08, -H * 0.052, W * 0.16, H * 0.026);
  ctx.restore();

  // Hands
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx - W * 0.3, y0 + H * 0.6, W * 0.09, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + W * 0.26, y0 + H * 0.44, W * 0.09, 0, TAU);
  ctx.fill();

  // Helmet
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, y0 + H * 0.15, W * 0.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, W * 0.035);
  ctx.stroke();
  // Glowing visor (zero shadowBlur)
  ctx.fillStyle = '#e2f3ff';
  roundRectPath(ctx, cx - W * 0.13, y0 + H * 0.135, W * 0.26, H * 0.032, H * 0.016);
  ctx.fill();
  // Antenna
  ctx.strokeStyle = 'rgba(148,163,184,0.7)';
  ctx.lineWidth = Math.max(1, W * 0.02);
  ctx.beginPath();
  ctx.moveTo(cx + W * 0.14, y0 + H * 0.05);
  ctx.lineTo(cx + W * 0.2, y0 - H * 0.04);
  ctx.stroke();

  // Hit flash overlay
  const flashAmt = clamp((s.flashUntil - now) / 180, 0, 1);
  if (flashAmt > 0) {
    ctx.globalAlpha = flashAmt * 0.85;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, cx - W * 0.42, y0 + H * 0.28, W * 0.84, H * 0.44, W * 0.12);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, y0 + H * 0.15, W * 0.2, 0, TAU);
    ctx.fill();
    roundRectPath(ctx, cx - W * 0.34, y0 + H * 0.68, W * 0.26, H * 0.32, W * 0.08);
    ctx.fill();
    roundRectPath(ctx, cx + W * 0.08, y0 + H * 0.68, W * 0.26, H * 0.32, W * 0.08);
    ctx.fill();
  }
  ctx.restore();

  // HP bar + name (full alpha)
  const barW = clamp(W * 0.95, 38, 110);
  const barH = Math.max(4, Math.min(7, H * 0.022));
  const barX = cx - barW / 2;
  const barY = s.top - barH - 6;
  const fontSize = Math.max(10, Math.min(15, H * 0.075));

  ctx.save();
  ctx.globalAlpha = clamp(1.2 - s.depth / 18, 0.5, 1);
  ctx.font = `700 ${fontSize.toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(2,6,23,0.85)';
  ctx.strokeText(s.name, cx, barY - 4);
  ctx.fillStyle = aimed ? '#fca5a5' : '#f8fafc';
  ctx.fillText(s.name, cx, barY - 4);

  ctx.fillStyle = 'rgba(2,6,23,0.85)';
  roundRectPath(ctx, barX - 1, barY - 1, barW + 2, barH + 2, (barH + 2) / 2);
  ctx.fill();
  const hpPct = clamp(s.hp / 100, 0, 1);
  if (hpPct > 0) {
    ctx.fillStyle = hpPct > 0.6 ? '#34d399' : hpPct > 0.3 ? '#fbbf24' : '#f87171';
    roundRectPath(ctx, barX, barY, Math.max(barH, barW * hpPct), barH, barH / 2);
    ctx.fill();
  }

  if (aimed) {
    const bl = cx - W * 0.5 - 5;
    const br = cx + W * 0.5 + 5;
    const bt = Math.max(2, s.top - 2);
    const bb = Math.min(s.bottom, s.bottom);
    const len = Math.max(8, W * 0.16);
    ctx.strokeStyle = 'rgba(248,113,113,0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bl + len, bt);
    ctx.lineTo(bl, bt);
    ctx.lineTo(bl, bt + len);
    ctx.moveTo(br - len, bt);
    ctx.lineTo(br, bt);
    ctx.lineTo(br, bt + len);
    ctx.moveTo(bl + len, bb);
    ctx.lineTo(bl, bb);
    ctx.lineTo(bl, bb - len);
    ctx.moveTo(br - len, bb);
    ctx.lineTo(br, bb);
    ctx.lineTo(br, bb - len);
    ctx.stroke();
  }
  ctx.restore();
}

interface WeaponDrawOpts {
  w: number;
  h: number;
  loadout: LoadoutId;
  now: number;
  flashAmt: number;
  recoil: number;
  swayX: number;
  swayY: number;
  seed: number;
}

function drawWeapon(ctx: CanvasRenderingContext2D, o: WeaponDrawOpts): void {
  const spec = LOADOUTS[o.loadout];
  const s = clamp(Math.min(o.w, o.h) / 360, 0.72, 1.25);
  const ax = o.w * 0.63 + o.swayX;
  const ay = o.h + 6 + o.swayY + o.recoil * 11;

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(-0.06 + Math.sin(o.now / 1400) * 0.008 - o.recoil * 0.02);
  ctx.scale(s, s);

  // Drop shadow silhouette
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.beginPath();
  ctx.moveTo(-52, 4);
  ctx.lineTo(-44, -58);
  ctx.lineTo(-20, -98);
  ctx.lineTo(40, -88);
  ctx.lineTo(64, -30);
  ctx.lineTo(58, 4);
  ctx.closePath();
  ctx.fill();

  // Rifle body
  ctx.fillStyle = '#0b1322';
  ctx.strokeStyle = 'rgba(148,163,184,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(-44, -54);
  ctx.lineTo(-20, -92);
  ctx.lineTo(30, -84);
  ctx.lineTo(52, -34);
  ctx.lineTo(46, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top rail
  ctx.strokeStyle = 'rgba(100,116,139,0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-22, -88);
  ctx.lineTo(26, -80);
  ctx.stroke();

  // Barrel
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, -88);
  ctx.lineTo(-16, -150);
  ctx.lineTo(4, -150);
  ctx.lineTo(8, -82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Muzzle brake
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, -18, -158, 24, 12, 3);
  ctx.fill();
  // Accent barrel stripe
  ctx.fillStyle = spec.accent;
  ctx.fillRect(-16, -138, 4, 28);

  // Holo sight
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, -8, -118, 20, 14, 3);
  ctx.fill();
  ctx.fillStyle = spec.accent;
  ctx.beginPath();
  ctx.arc(2, -111, 2.2, 0, TAU);
  ctx.fill();

  // Loadout accent side panel
  ctx.fillStyle = spec.accent;
  ctx.beginPath();
  ctx.moveTo(-40, -48);
  ctx.lineTo(-32, -76);
  ctx.lineTo(-22, -82);
  ctx.lineTo(-26, -50);
  ctx.closePath();
  ctx.fill();

  // Magazine
  ctx.save();
  ctx.translate(14, -52);
  ctx.rotate(0.22);
  ctx.fillStyle = '#05080f';
  roundRectPath(ctx, -9, 0, 18, 44, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(148,163,184,0.3)';
  ctx.fillRect(-9, 30, 18, 3);
  ctx.restore();

  // Gloved forearm
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = 'rgba(71,85,105,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, 2);
  ctx.lineTo(22, -54);
  ctx.lineTo(48, -50);
  ctx.lineTo(62, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(148,163,184,0.25)';
  roundRectPath(ctx, 24, -46, 20, 10, 4);
  ctx.fill();

  // Charging handle detail
  ctx.fillStyle = 'rgba(51,65,85,0.9)';
  ctx.fillRect(-36, -36, 12, 4);

  // Muzzle flash
  if (o.flashAmt > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(-6, -160);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 44);
    g.addColorStop(0, `rgba(255,251,235,${(0.95 * o.flashAmt).toFixed(3)})`);
    g.addColorStop(0.35, `rgba(253,224,71,${(0.75 * o.flashAmt).toFixed(3)})`);
    g.addColorStop(0.65, `rgba(251,146,60,${(0.35 * o.flashAmt).toFixed(3)})`);
    g.addColorStop(1, 'rgba(251,146,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, TAU);
    ctx.fill();

    ctx.rotate((o.seed % 5) * 0.42);
    ctx.fillStyle = `rgba(254,240,138,${(0.9 * o.flashAmt).toFixed(3)})`;
    ctx.beginPath();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? (i % 4 === 0 ? 30 : 20) : 7;
      const a = (i * Math.PI) / spikes;
      const fx = Math.cos(a) * r;
      const fy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(fx, fy);
      else ctx.lineTo(fx, fy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

interface CrossfireFpsProps {
  publicState: CrossfirePublicView;
  privateState: CrossfirePrivateView;
  me: Player;
  players: Player[];
  dispatch: (action: CrossfireAction) => void;
}

const CrossfireFps: React.FC<CrossfireFpsProps> = ({
  publicState,
  privateState,
  me,
  players,
  dispatch
}) => {
  const [firing, setFiring] = useState(false);
  const [ads, setAds] = useState(false);
  const [keysActive, setKeysActive] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [killToast, setKillToast] = useState<KillToastState | null>(null);
  const adsRef = useRef(false);
  adsRef.current = ads;

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const movePadElRef = useRef<HTMLDivElement | null>(null);
  const lookPadElRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const lookKnobRef = useRef<HTMLDivElement | null>(null);

  const dispatchRef = useRef(dispatch);
  const myIdRef = useRef(me.id);
  const playersRef = useRef(players);
  const liveRef = useRef({
    phase: publicState.phase,
    alive: privateState.alive,
    hp: privateState.hp,
    serverAmmo: privateState.ammo,
    loadout: privateState.loadout,
    publicState
  });

  const poseRef = useRef({ x: 0, y: 0, angle: 0 });
  const lastSentPoseRef = useRef({ x: Number.NaN, y: Number.NaN, angle: Number.NaN });
  const hasPoseRef = useRef(false);
  const lastMoveSentAtRef = useRef(0);

  const moveStickRef = useRef({ x: 0, y: 0 });
  const lookStickRef = useRef({ x: 0, y: 0 });
  const lookCanvasRef = useRef({ x: 0 });
  const activeMovePointerRef = useRef<number | null>(null);
  const activeLookPointerRef = useRef<number | null>(null);
  const activeCanvasLookRef = useRef<{ id: number; lastX: number } | null>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const firingRef = useRef(false);
  const predAmmoRef = useRef(privateState.ammo);
  const prevAmmoSyncRef = useRef(privateState.ammo);
  const prevLoadoutSyncRef = useRef(privateState.loadout);
  const prevAliveSyncRef = useRef(privateState.alive);

  const prevHpRef = useRef(privateState.hp);
  const prevAliveFeedbackRef = useRef(privateState.alive);
  const prevAlivePoseRef = useRef(privateState.alive);
  const prevMapIdRef = useRef(publicState.mapId);
  const prevKillsRef = useRef(privateState.me?.kills ?? 0);

  const lastShotAtRef = useRef(0);
  const lastReloadAtRef = useRef(0);
  const lastRespawnAtRef = useRef(0);
  const lastHitHapticAtRef = useRef(0);
  const lastKillHapticAtRef = useRef(0);

  const recoilRef = useRef(0);
  const bobPhaseRef = useRef(0);
  const bobAmpRef = useRef(0);
  const muzzleFlashUntilRef = useRef(0);
  const hitMarkerRef = useRef<HitMarkerState>({ start: 0, until: 0, kill: false });
  const damageDirRef = useRef<{ rel: number; until: number }>({ rel: 0, until: 0 });
  const flashSeedRef = useRef(0);
  const hitFlashRef = useRef<Map<string, number>>(new Map());
  const killBannerRef = useRef<{ text: string; until: number }>({ text: '', until: 0 });
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const killToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const killToastIdRef = useRef(0);
  const sizeRef = useRef({ w: 0, h: 0 });

  dispatchRef.current = dispatch;
  myIdRef.current = me.id;
  playersRef.current = players;
  liveRef.current = {
    phase: publicState.phase,
    alive: privateState.alive,
    hp: privateState.hp,
    serverAmmo: privateState.ammo,
    loadout: privateState.loadout,
    publicState
  };

  const tryReload = useCallback(() => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    const spec = LOADOUTS[live.loadout];
    const now = performance.now();
    if (live.serverAmmo >= spec.mag) return;
    if (now - lastReloadAtRef.current < RELOAD_LOCK_MS) return;
    lastReloadAtRef.current = now;
    predAmmoRef.current = spec.mag;
    setReloadKey((k) => k + 1);
    setReloading(true);
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => setReloading(false), RELOAD_UI_MS);
    triggerHaptic('tap');
    dispatchRef.current({ type: 'RELOAD' });
  }, []);

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      if (killToastTimerRef.current) clearTimeout(killToastTimerRef.current);
    };
  }, []);

  const selectLoadout = useCallback((id: LoadoutId) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING') return;
    if (id === live.loadout) return;
    const spec = LOADOUTS[id];
    predAmmoRef.current = spec.mag;
    lastShotAtRef.current = 0;
    triggerHaptic('tap');
    dispatchRef.current({ type: 'SELECT_LOADOUT', loadout: id });
  }, []);

  const requestRespawn = useCallback(() => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || live.alive) return;
    const now = performance.now();
    if (now - lastRespawnAtRef.current < 450) return;
    lastRespawnAtRef.current = now;
    triggerHaptic('turn');
    dispatchRef.current({ type: 'RESPAWN' });
  }, []);

  // Keep predicted ammo in sync with authoritative reloads / loadout swaps / respawns.
  useEffect(() => {
    const prevAmmo = prevAmmoSyncRef.current;
    const prevLoadout = prevLoadoutSyncRef.current;
    const prevAlive = prevAliveSyncRef.current;
    const serverAmmo = privateState.ammo;
    const loadoutChanged = privateState.loadout !== prevLoadout;
    const respawned = privateState.alive && !prevAlive;
    if (
      loadoutChanged ||
      respawned ||
      serverAmmo > prevAmmo ||
      serverAmmo > predAmmoRef.current
    ) {
      predAmmoRef.current = serverAmmo;
    }
    prevAmmoSyncRef.current = serverAmmo;
    prevLoadoutSyncRef.current = privateState.loadout;
    prevAliveSyncRef.current = privateState.alive;
  }, [privateState.ammo, privateState.loadout, privateState.alive]);

  // Snap local pose on first spawn, respawn, or major server correction.
  useEffect(() => {
    const meState = privateState.me;
    if (!meState) return;
    const isAlive = privateState.alive;
    const wasAlive = prevAlivePoseRef.current;
    const local = poseRef.current;
    const sx = Number.isFinite(meState.x) ? meState.x : local.x || 1.5;
    const sy = Number.isFinite(meState.y) ? meState.y : local.y || 1.5;
    const sa = Number.isFinite(meState.angle) ? meState.angle : 0;
    const dist = Math.hypot(sx - local.x, sy - local.y);
    const mapChanged = publicState.mapId !== prevMapIdRef.current;
    const shouldSnap =
      !hasPoseRef.current ||
      mapChanged ||
      (isAlive && !wasAlive) ||
      (isAlive && dist > 3.5) ||
      (!isAlive && dist > 0.75);
    if (shouldSnap) {
      poseRef.current = { x: sx, y: sy, angle: sa };
      lastSentPoseRef.current = { x: sx, y: sy, angle: sa };
      hasPoseRef.current = true;
    }
    if (mapChanged && hasPoseRef.current) {
      killBannerRef.current = {
        text: `MAP → ${(publicState.mapName || 'NEW ARENA').toUpperCase()}`,
        until: performance.now() + 2000
      };
      triggerHaptic('turn');
    }
    prevMapIdRef.current = publicState.mapId;
    if (isAlive && !wasAlive) {
      firingRef.current = false;
      setFiring(false);
      lastShotAtRef.current = 0;
      lastReloadAtRef.current = 0;
      recoilRef.current = 0;
    }
    prevAlivePoseRef.current = isAlive;
  }, [privateState.me, privateState.alive, publicState.mapId, publicState.mapName]);

  // Infer the screen-space direction of the nearest attacker for directional damage feedback.
  const resolveDamageRelAngle = (): number => {
    const ps = liveRef.current.publicState?.players;
    const pose = poseRef.current;
    if (!ps) return 0;
    let best = Infinity;
    let rel = 0;
    for (const id of Object.keys(ps)) {
      const other = ps[id];
      if (!other || other.playerId === myIdRef.current || !other.alive) continue;
      if (!Number.isFinite(other.x) || !Number.isFinite(other.y)) continue;
      const dx = other.x - pose.x;
      const dy = other.y - pose.y;
      const dist = Math.hypot(dx, dy);
      if (dist < best) {
        best = dist;
        rel = angleDiff(Math.atan2(dy, dx), pose.angle);
      }
    }
    return rel;
  };

  // Damage, death, and elimination feedback.
  useEffect(() => {
    const now = performance.now();
    if (privateState.alive && privateState.hp < prevHpRef.current) {
      damageDirRef.current = { rel: resolveDamageRelAngle(), until: now + 540 };
      triggerHaptic('alert');
    }
    if (!privateState.alive && prevAliveFeedbackRef.current) {
      damageDirRef.current = { rel: resolveDamageRelAngle(), until: now + 760 };
      firingRef.current = false;
      setFiring(false);
      triggerHaptic('alert');
    }
    prevHpRef.current = privateState.hp;
    prevAliveFeedbackRef.current = privateState.alive;
  }, [privateState.hp, privateState.alive]);

  useEffect(() => {
    const kills = privateState.me?.kills ?? 0;
    if (kills > prevKillsRef.current) {
      const now = performance.now();
      if (now - lastKillHapticAtRef.current > 250) {
        lastKillHapticAtRef.current = now;
        triggerHaptic('alert');
      }
      const feed = publicState.killFeed;
      const latest = feed[feed.length - 1] ?? '';
      let victim = 'TARGET';
      if (latest.startsWith(`${me.name} [`)) {
        const idx = latest.indexOf('] ');
        if (idx >= 0) victim = latest.slice(idx + 2).trim();
      }
      const totalKills = Object.values(publicState.players).reduce(
        (sum, p) => sum + (p?.kills ?? 0),
        0
      );
      const streak = privateState.me?.streak ?? 1;
      killToastIdRef.current += 1;
      const toastId = killToastIdRef.current;
      setKillToast({
        id: toastId,
        victim,
        streak,
        firstBlood: totalKills <= 1
      });
      if (killToastTimerRef.current) clearTimeout(killToastTimerRef.current);
      killToastTimerRef.current = setTimeout(() => {
        setKillToast((current) => (current && current.id === toastId ? null : current));
      }, 1750);
    }
    prevKillsRef.current = kills;
  }, [
    privateState.me?.kills,
    privateState.me?.streak,
    publicState.killFeed,
    publicState.players,
    me.name
  ]);

  // Keyboard controls: WASD / arrows move & turn, Space fires, R reloads.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        const live = liveRef.current;
        if (live.phase !== 'PLAYING' || !live.alive) return;
        firingRef.current = true;
        setFiring(true);
        return;
      }
      if (e.code === 'KeyR') {
        if (!e.repeat) tryReload();
        return;
      }
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!MOVE_CODES.has(e.code)) return;
      keysRef.current.add(e.code);
      if (!e.repeat) setKeysActive(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        firingRef.current = false;
        setFiring(false);
        return;
      }
      if (keysRef.current.delete(e.code)) {
        if (keysRef.current.size === 0) setKeysActive(false);
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      firingRef.current = false;
      setFiring(false);
      setKeysActive(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [tryReload]);

  // 60fps local simulation + 2.5D DDA raycaster render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const size = sizeRef.current;
    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      size.w = Math.max(1, Math.round(rect.width));
      size.h = Math.max(1, Math.round(rect.height));
    };
    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(wrap);
    } else {
      window.addEventListener('resize', measure);
    }

    let raf = 0;
    let lastNow = performance.now();
    let dpr = 0;
    let cols = 0;
    let zbuf = new Float32Array(0);

    const sendPose = (
      pose: { x: number; y: number; angle: number },
      now: number
    ) => {
      if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.angle)) {
        return;
      }
      const snap = { x: pose.x, y: pose.y, angle: normalizeAngle(pose.angle) };
      pose.angle = snap.angle;
      lastSentPoseRef.current = snap;
      lastMoveSentAtRef.current = now;
      dispatchRef.current({ type: 'MOVE_POSE', x: snap.x, y: snap.y, angle: snap.angle });
    };

    const tryFire = (now: number) => {
      const live = liveRef.current;
      if (live.phase !== 'PLAYING' || !live.alive) return;
      if (predAmmoRef.current <= 0) return;
      const spec = LOADOUTS[live.loadout];
      if (now - lastShotAtRef.current < spec.fireRateMs) return;
      const pose = poseRef.current;
      if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.angle)) {
        return;
      }

      // Flush our current pose first so the server aims along our live view.
      const sent = lastSentPoseRef.current;
      const drift = Math.hypot(pose.x - sent.x, pose.y - sent.y);
      const angleDrift = Math.abs(angleDiff(pose.angle, sent.angle));
      if (drift > 0.0005 || angleDrift > 0.002) {
        sendPose(pose, now);
      }

      lastShotAtRef.current = now;
      predAmmoRef.current = Math.max(0, predAmmoRef.current - 1);

      const dirX = Math.cos(pose.angle);
      const dirY = Math.sin(pose.angle);
      const map = live.publicState?.map ?? MAP;

      // Mirror the server raycast for instant local hit feedback.
      const wallRay = castRay(map, pose.x, pose.y, dirX, dirY, spec.range);
      let victim: CrossfirePlayerState | null = null;
      let victimDist = 0;
      if (live.publicState) {
        let bestProj = Infinity;
        const ps = live.publicState.players;
        for (const id of Object.keys(ps)) {
          const other = ps[id];
          if (!other || other.playerId === myIdRef.current || !other.alive) continue;
          const rx = other.x - pose.x;
          const ry = other.y - pose.y;
          const proj = rx * dirX + ry * dirY;
          if (proj <= 0.05 || proj > spec.range) continue;
          if (wallRay.hit && proj > wallRay.dist + 0.05) continue;
          const perp = Math.abs(rx * -dirY + ry * dirX);
          if (perp > spec.hitRadius) continue;
          if (proj < bestProj) {
            bestProj = proj;
            victim = other;
            victimDist = proj;
          }
        }
      }

      dispatchRef.current({
        type: 'FIRE',
        targetX: pose.x + dirX * spec.range,
        targetY: pose.y + dirY * spec.range
      });

      const recoilAdd =
        spec.id === 'shotgun' ? 1.5 : spec.id === 'sniper' ? 1.4 : spec.id === 'smg' ? 0.5 : 0.8;
      recoilRef.current = Math.min(2, recoilRef.current + recoilAdd);
      muzzleFlashUntilRef.current = now + (spec.id === 'shotgun' ? 110 : 65);
      flashSeedRef.current += 1;

      if (victim) {
        let dmg = spec.damage;
        if (spec.id === 'shotgun' && victimDist > 3.5) dmg = Math.round(dmg * 0.5);
        const isKill = victim.hp - dmg <= 0;
        hitFlashRef.current.set(victim.playerId, now + (isKill ? 290 : 155));
        hitMarkerRef.current = {
          start: now,
          until: now + (isKill ? 560 : 220),
          kill: isKill
        };
        if (isKill) {
          lastKillHapticAtRef.current = now;
          triggerHaptic('alert');
        } else if (now - lastHitHapticAtRef.current > 130) {
          lastHitHapticAtRef.current = now;
          triggerHaptic('tap');
        }
      }
    };

    const step = (now: number, dt: number) => {
      const live = liveRef.current;
      const alive = live.phase === 'PLAYING' && live.alive;
      const pose = poseRef.current;
      const keys = keysRef.current;

      if (alive) {
        let fwd = -moveStickRef.current.y;
        let strafe = moveStickRef.current.x;
        let turn = 0;

        if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
        if (keys.has('KeyA')) strafe -= 1;
        if (keys.has('KeyD')) strafe += 1;
        if (keys.has('ArrowLeft')) turn -= 1;
        if (keys.has('ArrowRight')) turn += 1;

        const padLook = lookStickRef.current.x;
        const dragLook = lookCanvasRef.current.x;
        const look = Math.abs(padLook) > 0.02 ? padLook : dragLook;
        turn += look;

        const mag = Math.hypot(fwd, strafe);
        if (mag > 1) {
          fwd /= mag;
          strafe /= mag;
        }

        if (turn !== 0) {
          pose.angle = normalizeAngle(pose.angle + turn * TURN_SPEED * dt);
        }

        if (Math.abs(fwd) > 1e-4 || Math.abs(strafe) > 1e-4) {
          const map = live.publicState?.map ?? MAP;
          const dirX = Math.cos(pose.angle);
          const dirY = Math.sin(pose.angle);
          const rightX = -dirY;
          const rightY = dirX;
          const vx = (dirX * fwd * MOVE_SPEED + rightX * strafe * STRAFE_SPEED) * dt;
          const vy = (dirY * fwd * MOVE_SPEED + rightY * strafe * STRAFE_SPEED) * dt;
          const nx = pose.x + vx;
          const ny = pose.y + vy;
          if (isWalkable(map, nx, ny, PLAYER_COLLISION_RADIUS)) {
            pose.x = nx;
            pose.y = ny;
          } else if (isWalkable(map, nx, pose.y, PLAYER_COLLISION_RADIUS)) {
            pose.x = nx;
          } else if (isWalkable(map, pose.x, ny, PLAYER_COLLISION_RADIUS)) {
            pose.y = ny;
          }
          bobPhaseRef.current += dt * (6 + Math.min(1, Math.hypot(fwd, strafe)) * 9);
          bobAmpRef.current = Math.min(1, bobAmpRef.current + dt * 6);
        } else {
          bobAmpRef.current = Math.max(0, bobAmpRef.current - dt * 5);
        }

        // Throttled authoritative pose sync (~8Hz).
        const sent = lastSentPoseRef.current;
        const movedDist = Math.hypot(pose.x - sent.x, pose.y - sent.y);
        const movedAngle = Math.abs(angleDiff(pose.angle, sent.angle));
        if (
          (movedDist > 0.0005 || movedAngle > 0.002) &&
          now - lastMoveSentAtRef.current >= POSE_INTERVAL_MS
        ) {
          sendPose(pose, now);
        }

        if (firingRef.current) {
          if (predAmmoRef.current > 0) {
            tryFire(now);
          } else if (live.serverAmmo <= 0) {
            tryReload();
          }
        }
      } else {
        bobAmpRef.current = Math.max(0, bobAmpRef.current - dt * 5);
      }

      recoilRef.current *= Math.exp(-dt * 14);
      if (recoilRef.current < 0.001) recoilRef.current = 0;

      if (hitFlashRef.current.size > 0) {
        for (const [pid, until] of hitFlashRef.current) {
          if (until < now) hitFlashRef.current.delete(pid);
        }
      }
    };

    // Cached screen-space gradients so the 60fps loop never allocates vignette gradients.
    let fxCacheW = -1;
    let fxCacheH = -1;
    let edgeGradCache: CanvasGradient | null = null;
    let lowHpGradCache: CanvasGradient | null = null;
    let dmgGradsCache: {
      left: CanvasGradient;
      right: CanvasGradient;
      front: CanvasGradient;
      back: CanvasGradient;
    } | null = null;

    const ensureFxGradients = (w: number, h: number) => {
      if (
        w === fxCacheW &&
        h === fxCacheH &&
        edgeGradCache &&
        lowHpGradCache &&
        dmgGradsCache
      ) {
        return;
      }
      fxCacheW = w;
      fxCacheH = h;
      const cx = w / 2;
      const cy = h / 2;
      const edge = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(w, h) * 0.42,
        cx,
        cy,
        Math.max(w, h) * 0.78
      );
      edge.addColorStop(0, 'rgba(2,6,23,0)');
      edge.addColorStop(1, 'rgba(2,6,23,0.55)');
      edgeGradCache = edge;

      const low = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(w, h) * 0.3,
        cx,
        cy,
        Math.max(w, h) * 0.74
      );
      low.addColorStop(0, 'rgba(239,68,68,0)');
      low.addColorStop(0.58, 'rgba(239,68,68,0.05)');
      low.addColorStop(1, 'rgba(239,68,68,1)');
      lowHpGradCache = low;

      const left = ctx.createLinearGradient(0, 0, w * 0.56, 0);
      left.addColorStop(0, 'rgba(239,68,68,1)');
      left.addColorStop(0.4, 'rgba(239,68,68,0.45)');
      left.addColorStop(1, 'rgba(239,68,68,0)');

      const right = ctx.createLinearGradient(w, 0, w * 0.44, 0);
      right.addColorStop(0, 'rgba(239,68,68,1)');
      right.addColorStop(0.4, 'rgba(239,68,68,0.45)');
      right.addColorStop(1, 'rgba(239,68,68,0)');

      const front = ctx.createLinearGradient(0, 0, 0, h * 0.5);
      front.addColorStop(0, 'rgba(239,68,68,1)');
      front.addColorStop(0.4, 'rgba(239,68,68,0.45)');
      front.addColorStop(1, 'rgba(239,68,68,0)');

      const back = ctx.createLinearGradient(0, h, 0, h * 0.52);
      back.addColorStop(0, 'rgba(239,68,68,1)');
      back.addColorStop(0.4, 'rgba(239,68,68,0.45)');
      back.addColorStop(1, 'rgba(239,68,68,0)');

      dmgGradsCache = { left, right, front, back };
    };

    const render = (now: number) => {
      const live = liveRef.current;
      if (size.w < 2 || size.h < 2) return;

      const nextDpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      const bw = Math.max(1, Math.round(size.w * nextDpr));
      const bh = Math.max(1, Math.round(size.h * nextDpr));
      if (canvas.width !== bw || canvas.height !== bh || dpr !== nextDpr) {
        canvas.width = bw;
        canvas.height = bh;
        dpr = nextDpr;
      }
      const nextCols = Math.max(160, Math.min(340, Math.round(size.w * 0.45)));
      if (cols !== nextCols) {
        cols = nextCols;
        zbuf = new Float32Array(cols);
      }

      const w = size.w;
      const h = size.h;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineCap = 'butt';

      const pose = poseRef.current;
      const px = Number.isFinite(pose.x) ? pose.x : 1.5;
      const py = Number.isFinite(pose.y) ? pose.y : 1.5;
      const angle = Number.isFinite(pose.angle) ? pose.angle : 0;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      // Hor+ aspect-ratio-safe FOV: preserves vertical FOV across 16:9, 19.5:9, 20:9, and 4:3 tablets
      const aspect = w / Math.max(1, h);
      const basePlane = clamp((aspect / (16 / 9)) * 0.72, 0.56, 1.05);
      const activePlane = adsRef.current ? basePlane * 0.6 : basePlane;
      const planeX = -dirY * activePlane;
      const planeY = dirX * activePlane;
      const map = live.publicState?.map ?? MAP;
      const alive = live.phase === 'PLAYING' && live.alive;

      const bobAmp = alive ? bobAmpRef.current : 0;
      const bobY = Math.sin(bobPhaseRef.current) * 2.6 * bobAmp;
      const horizon = h * 0.5 + bobY;
      const hz = clamp(horizon, 1, h - 1);
      const proj = w / (2 * activePlane);
      const colW = w / cols;

      // Ceiling + floor gradients
      const ceilGrad = ctx.createLinearGradient(0, 0, 0, hz);
      ceilGrad.addColorStop(0, '#04060c');
      ceilGrad.addColorStop(0.55, '#0b1322');
      ceilGrad.addColorStop(1, '#1d2c47');
      ctx.fillStyle = ceilGrad;
      ctx.fillRect(0, 0, w, hz + 1);

      const floorGrad = ctx.createLinearGradient(0, hz, 0, h);
      floorGrad.addColorStop(0, '#1a2538');
      floorGrad.addColorStop(0.28, '#0d1522');
      floorGrad.addColorStop(1, '#04070d');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, Math.floor(hz), w, h - Math.floor(hz) + 1);

      // Walls: DDA raycaster
      for (let c = 0; c < cols; c++) {
        const camX = (2 * (c + 0.5)) / cols - 1;
        const rdx = dirX + planeX * camX;
        const rdy = dirY + planeY * camX;
        let mapX = Math.floor(px);
        let mapY = Math.floor(py);
        const deltaX = Math.abs(rdx) < 1e-9 ? 1e30 : Math.abs(1 / rdx);
        const deltaY = Math.abs(rdy) < 1e-9 ? 1e30 : Math.abs(1 / rdy);
        let stepX: number;
        let stepY: number;
        let sideDistX: number;
        let sideDistY: number;
        if (rdx < 0) {
          stepX = -1;
          sideDistX = (px - mapX) * deltaX;
        } else {
          stepX = 1;
          sideDistX = (mapX + 1 - px) * deltaX;
        }
        if (rdy < 0) {
          stepY = -1;
          sideDistY = (py - mapY) * deltaY;
        } else {
          stepY = 1;
          sideDistY = (mapY + 1 - py) * deltaY;
        }

        let side: 0 | 1 = 0;
        let perp = 0;
        let tile = 1;
        let hit = false;
        for (let i = 0; i < 72; i++) {
          if (sideDistX < sideDistY) {
            perp = sideDistX;
            sideDistX += deltaX;
            mapX += stepX;
            side = 0;
          } else {
            perp = sideDistY;
            sideDistY += deltaY;
            mapY += stepY;
            side = 1;
          }
          if (perp > 26) break;
          const t = tileAt(map, mapX, mapY);
          if (isSolidTile(t)) {
            tile = t;
            hit = true;
            break;
          }
        }
        if (!hit) {
          perp = 24;
          tile = 1;
        }
        if (perp < 0.04) perp = 0.04;
        zbuf[c] = perp;

        const lh = proj / perp;
        const top = horizon - lh / 2;
        const x0 = c * colW;
        const ratio = Math.min(1, perp / FOG_DIST);
        const stepIdx = Math.min(
          SHADE_STEPS - 1,
          Math.floor(Math.pow(ratio, 0.72) * SHADE_STEPS)
        );
        const ti = tile === 2 ? 1 : 0;
        ctx.fillStyle = WALL_PALETTE[ti][side][stepIdx];
        ctx.fillRect(x0, top, colW + 0.8, lh);

        // Panel seams + trim highlights on closer walls
        if (perp < 11) {
          let wallX = side === 0 ? py + perp * rdy : px + perp * rdx;
          wallX -= Math.floor(wallX);
          if (wallX < 0.035 || wallX > 0.965 || Math.abs(wallX - 0.5) < 0.024) {
            ctx.fillStyle = 'rgba(2,6,23,0.34)';
            ctx.fillRect(x0, top, colW + 0.8, lh);
          }
        }
        if (lh > 5) {
          const near = ratio < 0.45;
          if (tile === 2) {
            const trimH = Math.max(2, Math.min(lh * 0.07, 7));
            ctx.fillStyle = near ? 'rgba(253,230,138,0.42)' : 'rgba(253,230,138,0.24)';
            ctx.fillRect(x0, top, colW + 0.8, trimH);
            ctx.fillStyle = near ? 'rgba(2,6,23,0.28)' : 'rgba(2,6,23,0.15)';
            ctx.fillRect(x0, top + lh * 0.5, colW + 0.8, Math.max(1, lh * 0.045));
          } else {
            ctx.fillStyle = near ? 'rgba(191,219,254,0.26)' : 'rgba(191,219,254,0.13)';
            ctx.fillRect(x0, top, colW + 0.8, Math.max(1.2, Math.min(lh * 0.035, 4)));
          }
        }
      }

      // Enemy billboards (sorted far -> near)
      const sprites: EnemySprite[] = [];
      const ps = live.publicState?.players;
      if (ps) {
        const invDet = 1 / (planeX * dirY - dirX * planeY);
        for (const id of Object.keys(ps)) {
          const other = ps[id];
          if (!other || other.playerId === myIdRef.current || !other.alive) continue;
          if (![other.x, other.y, other.angle].every(Number.isFinite)) continue;
          const relX = other.x - px;
          const relY = other.y - py;
          const tX = invDet * (dirY * relX - dirX * relY);
          const tY = invDet * (-planeY * relX + planeX * relY);
          if (tY <= 0.18 || tY > 20) continue;
          const sx = (w / 2) * (1 + tX / tY);
          const lh = proj / tY;
          const spriteH = lh * 0.86;
          const spriteW = spriteH * 0.58;
          if (sx + spriteW / 2 < -24 || sx - spriteW / 2 > w + 24) continue;
          const bottom = horizon + lh / 2;
          const info = playersRef.current.find((pl) => pl.id === id);
          sprites.push({
            id,
            color: other.color || '#ef4444',
            hp: other.hp,
            loadout: other.loadout,
            depth: tY,
            sx,
            top: bottom - spriteH,
            bottom,
            width: spriteW,
            name: info?.name ?? 'Operative',
            flashUntil: hitFlashRef.current.get(id) ?? 0
          });
        }
        sprites.sort((a, b) => b.depth - a.depth);
      }

      // Crosshair target lock detection
      const centerCol = Math.min(cols - 1, Math.max(0, Math.floor(cols / 2)));
      let aimed: EnemySprite | null = null;
      for (const s of sprites) {
        if (
          Math.abs(s.sx - w / 2) <= Math.max(10, s.width * 0.22) &&
          zbuf[centerCol] > s.depth + 0.02
        ) {
          aimed = s;
        }
      }

      // Draw sprites clipped against the wall depth buffer
      for (const s of sprites) {
        const left = s.sx - s.width / 2;
        const right = s.sx + s.width / 2;
        const cLeft = Math.max(0, Math.floor((left / w) * cols));
        const cRight = Math.min(cols - 1, Math.floor((right / w) * cols));
        if (cRight < cLeft) continue;

        ctx.beginPath();
        let runStart = -1;
        let visible = false;
        for (let c = cLeft; c <= cRight + 1; c++) {
          const vis = c <= cRight && zbuf[c] > s.depth + 0.02;
          if (vis && runStart === -1) runStart = c;
          if (!vis && runStart !== -1) {
            const sx0 = (runStart / cols) * w - 0.5;
            const sx1 = (c / cols) * w + 0.5;
            ctx.rect(sx0, 0, sx1 - sx0, h);
            visible = true;
            runStart = -1;
          }
        }
        if (!visible) continue;
        ctx.save();
        ctx.clip();
        drawOperative(ctx, s, now, aimed?.id === s.id);
        ctx.restore();
      }

      // First-person weapon + muzzle flash
      const flashAmt = clamp((muzzleFlashUntilRef.current - now) / 70, 0, 1);
      const recoil = recoilRef.current;
      const swayX = Math.sin(bobPhaseRef.current * 0.5) * 4 * bobAmp;
      const swayY = Math.abs(Math.cos(bobPhaseRef.current)) * 3.2 * bobAmp;
      if (alive) {
        drawWeapon(ctx, {
          w,
          h,
          loadout: live.loadout,
          now,
          flashAmt,
          recoil,
          swayX,
          swayY,
          seed: flashSeedRef.current
        });
      }

      if (flashAmt > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(251,191,36,${(flashAmt * 0.07).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      const cx = w / 2;
      const cy = h * 0.5;

      // Crosshair
      if (alive) {
        const isOnTarget = Boolean(aimed);
        const gap = isOnTarget ? 5 : 8;
        ctx.save();
        ctx.lineCap = 'round';
        strokeCrosshair(ctx, cx, cy, gap, 7, 'rgba(2,6,23,0.72)', 4);
        strokeCrosshair(ctx, cx, cy, gap, 7, isOnTarget ? '#f87171' : '#f8fafc', 2);
        ctx.fillStyle = isOnTarget ? '#f87171' : '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx, cy, 1.6, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Crisp hitmarker / kill-confirm X burst (white/red on hit, bright gold on kill).
      const hm = hitMarkerRef.current;
      if (now < hm.until && hm.until > hm.start) {
        const hmDur = hm.kill ? 560 : 220;
        const t = clamp((now - hm.start) / hmDur, 0, 1);
        const fade = Math.pow(1 - t, 1.5);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const D = Math.SQRT1_2;
        const drawX = (gap: number, len: number, color: string, width: number) => {
          const r0 = gap * D;
          const r1 = (gap + len) * D;
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (const [sxDir, syDir] of HIT_MARKER_DIRS) {
            ctx.moveTo(cx + sxDir * r0, cy + syDir * r0);
            ctx.lineTo(cx + sxDir * r1, cy + syDir * r1);
          }
          ctx.stroke();
        };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.globalCompositeOperation = 'lighter';
        if (hm.kill) {
          const spread = 1 + easeOut * 0.5;
          const gap = 9.5 * spread;
          const len = 12.5 * (1 + easeOut * 0.18);
          // Wide amber bloom + saturated gold core + white-hot center.
          drawX(gap, len, `rgba(245,158,11,${(fade * 0.5).toFixed(3)})`, 8.5);
          drawX(gap, len, `rgba(253,224,71,${(fade * 0.98).toFixed(3)})`, 3.8);
          drawX(gap, len, `rgba(255,251,235,${(fade * 0.95).toFixed(3)})`, 1.4);
          // Expanding confirmation ring.
          ctx.strokeStyle = `rgba(253,224,71,${(fade * 0.7).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx, cy, 16 + easeOut * 30, 0, TAU);
          ctx.stroke();
          // Outer cardinal kill ticks.
          if (t < 0.65) {
            const tickAlpha = clamp(1 - t / 0.65, 0, 1);
            const inner = 30 + easeOut * 16;
            const outer = inner + 7;
            ctx.strokeStyle = `rgba(254,240,138,${(tickAlpha * 0.9).toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx - outer, cy);
            ctx.lineTo(cx - inner, cy);
            ctx.moveTo(cx + inner, cy);
            ctx.lineTo(cx + outer, cy);
            ctx.moveTo(cx, cy - outer);
            ctx.lineTo(cx, cy - inner);
            ctx.moveTo(cx, cy + inner);
            ctx.lineTo(cx, cy + outer);
            ctx.stroke();
          }
        } else {
          const spread = 1 + easeOut * 0.38;
          const gap = 6.5 * spread;
          const len = 9 - easeOut * 1.5;
          drawX(gap, len, `rgba(248,113,113,${(fade * 0.85).toFixed(3)})`, 6);
          drawX(gap, len, `rgba(255,255,255,${(fade * 0.98).toFixed(3)})`, 2.5);
        }
        ctx.restore();
      }

      // Empty magazine prompt
      if (alive && live.serverAmmo <= 0) {
        ctx.save();
        ctx.font = '800 12px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pyPrompt = cy + 48 + Math.sin(now / 180) * 3;
        ctx.fillStyle = 'rgba(2,6,23,0.78)';
        roundRectPath(ctx, cx - 62, pyPrompt - 12, 124, 24, 8);
        ctx.fill();
        ctx.fillStyle = '#fca5a5';
        ctx.fillText('RELOAD [R]', cx, pyPrompt + 1);
        ctx.restore();
      }

      // Kill banner
      const banner = killBannerRef.current;
      if (banner.text && now < banner.until) {
        const fade = clamp((banner.until - now) / 250, 0, 1);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.font = '800 13px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textW = ctx.measureText(banner.text).width + 28;
        const by = Math.max(82, h * 0.27);
        ctx.fillStyle = 'rgba(127,29,29,0.88)';
        roundRectPath(ctx, cx - textW / 2, by - 14, textW, 28, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251,191,36,0.8)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.fillText(banner.text, cx, by + 1);
        ctx.restore();
      }

      // Screen-space edge FX (cached gradients — zero per-frame gradient allocations).
      ensureFxGradients(w, h);

      // Subtle permanent edge vignette.
      if (edgeGradCache) {
        ctx.fillStyle = edgeGradCache;
        ctx.fillRect(0, 0, w, h);
      }

      const hp = clamp(live.hp, 0, 100);

      // Directional red edge vignette toward the nearest attacker on damage taken.
      const dirDmg = damageDirRef.current;
      const dmgT = clamp((dirDmg.until - now) / 540, 0, 1);
      if (dmgT > 0 && dmgGradsCache) {
        const intensity = Math.pow(dmgT, 1.35) * 0.8;
        const sideX = Math.sin(dirDmg.rel);
        const frontZ = Math.cos(dirDmg.rel);
        let dmgGrad = dmgGradsCache.front;
        if (Math.abs(sideX) >= 0.45) {
          dmgGrad = sideX > 0 ? dmgGradsCache.right : dmgGradsCache.left;
        } else if (frontZ < 0) {
          dmgGrad = dmgGradsCache.back;
        }
        ctx.save();
        ctx.globalAlpha = intensity;
        ctx.fillStyle = dmgGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Crisp low-HP heartbeat edge pulse (double-beat rhythm) when HP <= 30.
      if (alive && hp <= 30 && lowHpGradCache) {
        const severity = clamp((30 - hp) / 30, 0.35, 1);
        const beat = now % 940;
        const beat1 = Math.exp(-beat / 105);
        const beat2 = beat >= 190 ? 0.72 * Math.exp(-(beat - 190) / 130) : 0;
        const heartbeat = clamp(Math.max(beat1, beat2), 0, 1);
        ctx.save();
        ctx.globalAlpha = (0.22 + 0.3 * severity) * (0.42 + 0.58 * heartbeat);
        ctx.fillStyle = lowHpGradCache;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = `rgba(248,113,113,${((0.16 + 0.5 * heartbeat) * severity).toFixed(3)})`;
        ctx.lineWidth = 2.5 + heartbeat * 3.5;
        ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        ctx.restore();
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.0001, (now - lastNow) / 1000));
      lastNow = now;
      step(now, dt);
      render(now);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [tryReload]);

  // ----- Touch / pointer handlers -----
  const updateMoveFromPointer = (clientX: number, clientY: number) => {
    const rect = movePadElRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(1, Math.min(rect.width, rect.height) * 0.36);
    let nx = (clientX - cx) / maxR;
    let ny = (clientY - cy) / maxR;
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    const active = mag >= STICK_DEADZONE;
    moveStickRef.current = active ? { x: nx, y: ny } : { x: 0, y: 0 };
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = `translate(calc(-50% + ${(nx * STICK_TRAVEL_PX).toFixed(1)}px), calc(-50% + ${(ny * STICK_TRAVEL_PX).toFixed(1)}px))`;
    }
  };

  const onMovePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    activeMovePointerRef.current = e.pointerId;
    updateMoveFromPointer(e.clientX, e.clientY);
  };
  const onMovePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeMovePointerRef.current !== e.pointerId) return;
    updateMoveFromPointer(e.clientX, e.clientY);
  };
  const endMovePad = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeMovePointerRef.current !== null && activeMovePointerRef.current !== e.pointerId) {
      return;
    }
    activeMovePointerRef.current = null;
    moveStickRef.current = { x: 0, y: 0 };
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = 'translate(-50%, -50%)';
    }
  };

  const updateLookFromPointer = (clientX: number) => {
    const rect = lookPadElRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const maxR = Math.max(1, Math.min(rect.width, rect.height) * 0.36);
    const nx = clamp((clientX - cx) / maxR, -1, 1);
    const active = Math.abs(nx) >= LOOK_DRAG_DEADZONE;
    lookStickRef.current = { x: active ? nx : 0, y: 0 };
    if (lookKnobRef.current) {
      lookKnobRef.current.style.transform = `translate(calc(-50% + ${(nx * STICK_TRAVEL_PX).toFixed(1)}px), -50%)`;
    }
  };

  const onLookPadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    activeLookPointerRef.current = e.pointerId;
    updateLookFromPointer(e.clientX);
  };
  const onLookPadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeLookPointerRef.current !== e.pointerId) return;
    updateLookFromPointer(e.clientX);
  };
  const endLookPad = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeLookPointerRef.current !== null && activeLookPointerRef.current !== e.pointerId) {
      return;
    }
    activeLookPointerRef.current = null;
    lookStickRef.current = { x: 0, y: 0 };
    if (lookKnobRef.current) {
      lookKnobRef.current.style.transform = 'translate(-50%, -50%)';
    }
  };

  // Direct 1:1 COD-Mobile style delta-swipe aiming anywhere on the canvas.
  const onViewportDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('button') || target.closest('[data-fps-control]'))) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    activeCanvasLookRef.current = { id: e.pointerId, lastX: e.clientX };
  };
  const onViewportMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = activeCanvasLookRef.current;
    if (!active || active.id !== e.pointerId) return;
    const dx = e.clientX - active.lastX;
    active.lastX = e.clientX;
    const widthScale = Math.max(240, sizeRef.current.w || window.innerWidth);
    const sens = adsRef.current ? 1.55 : 2.9;
    poseRef.current.angle = normalizeAngle(poseRef.current.angle + (dx / widthScale) * sens * Math.PI * 0.5);
  };
  const endViewportLook = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = activeCanvasLookRef.current;
    if (!active || active.id !== e.pointerId) return;
    activeCanvasLookRef.current = null;
    lookCanvasRef.current = { x: 0 };
  };

  const startFire = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    firingRef.current = true;
    setFiring(true);
    try {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    } catch {
      // pointer capture may be unavailable in some embedded webviews
    }
  };
  const stopFire = () => {
    firingRef.current = false;
    setFiring(false);
  };

  const spec = LOADOUTS[privateState.loadout];
  const alive = privateState.alive && publicState.phase === 'PLAYING';
  const hp = clamp(privateState.hp, 0, 100);
  const hpPct = Math.round(hp);
  const kills = privateState.me?.kills ?? 0;
  const deaths = privateState.me?.deaths ?? 0;
  const streak = privateState.me?.streak ?? 0;
  const ammo = privateState.ammo;
  const ammoLow = ammo <= Math.max(2, Math.ceil(spec.mag * 0.25));
  const canReload = alive && ammo < spec.mag;
  const ammoPct = clamp((ammo / Math.max(1, spec.mag)) * 100, 0, 100);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {/* True Fullscreen Edge-to-Edge POV Canvas + Right-Thumb Direct Aim */}
      <div
        ref={wrapRef}
        onPointerDown={onViewportDown}
        onPointerMove={onViewportMove}
        onPointerUp={endViewportLook}
        onPointerCancel={endViewportLook}
        onLostPointerCapture={endViewportLook}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute inset-0 h-full w-full touch-none select-none overflow-hidden bg-slate-950"
      >
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Subtle ADS Vignette */}
        {ads && alive && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_38%,rgba(2,6,23,0.68)_100%)]" />
        )}

        {/* Sleek kill / killstreak toast near top-center */}
        <AnimatePresence>
          {killToast && (
            <motion.div
              key={killToast.id}
              initial={{ opacity: 0, y: -14, scale: 0.9 }}
              animate={{
                opacity: [0, 1, 1, 0],
                y: [-14, 0, 0, -7],
                scale: [0.9, 1.04, 1, 1]
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.75, times: [0, 0.1, 0.76, 1], ease: 'easeOut' }}
              className="pointer-events-none fixed left-1/2 z-30 -translate-x-1/2"
              style={{ top: 'max(0.55rem, env(safe-area-inset-top))' }}
            >
              <div
                className="flex items-center gap-2 rounded-full border bg-slate-950/80 px-3 py-1.5 backdrop-blur-sm"
                style={{
                  borderColor: killToast.firstBlood
                    ? 'rgba(253,224,71,0.75)'
                    : 'rgba(248,113,113,0.6)',
                  boxShadow: killToast.firstBlood
                    ? '0 0 22px rgba(251,191,36,0.45)'
                    : '0 0 18px rgba(239,68,68,0.35)'
                }}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                    killToast.firstBlood
                      ? 'bg-amber-400/25 text-amber-200'
                      : 'bg-rose-500/25 text-rose-200'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 text-left leading-none">
                  <div
                    className={`font-mono text-[8px] font-black uppercase tracking-[0.26em] ${
                      killToast.firstBlood ? 'text-amber-300' : 'text-rose-300'
                    }`}
                  >
                    {killToast.firstBlood
                      ? 'First Blood'
                      : killToast.streak >= 2
                        ? streakWord(killToast.streak)
                        : 'Kill Confirmed'}
                  </div>
                  <div className="mt-1 max-w-[44vw] truncate font-display text-sm font-black uppercase italic tracking-wide text-white">
                    Eliminated <span className="text-amber-200">{killToast.victim}</span>
                  </div>
                </div>
                {killToast.streak >= 2 && (
                  <span className="flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-black text-amber-200">
                    <Flame className="h-3 w-3" />×{killToast.streak}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top-Left Translucent HP + K/D HUD (safe-area anchored) */}
        <div className="safe-top-left pointer-events-none fixed z-10 flex items-center gap-1.5">
          <div
            className={`rounded-xl border bg-slate-950/55 px-2.5 py-1.5 transition-colors ${
              hpPct <= 30
                ? 'animate-pulse border-rose-400/70 shadow-[0_0_16px_rgba(239,68,68,0.35)]'
                : 'border-white/15'
            }`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-slate-200">
              <Heart className="h-3 w-3 text-rose-400" />
              <span className={hpPct <= 30 ? 'text-rose-300' : 'text-emerald-300'}>
                {hpPct}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-white/15 sm:w-20">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  hpPct > 60 ? 'bg-emerald-400' : hpPct > 30 ? 'bg-amber-400' : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-slate-950/55 px-2.5 py-1.5 text-center">
            <div className="flex items-center justify-center gap-1.5 font-mono text-[11px] font-black leading-none">
              <span className="text-white">K {kills}</span>
              <span className="text-white/30">/</span>
              <span className="text-slate-300">D {deaths}</span>
            </div>
            <div className="mt-0.5 font-mono text-[8px] font-bold">
              {streak >= 2 ? (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Flame className="h-2.5 w-2.5" /> {streak}
                </span>
              ) : (
                <span className="text-slate-300/75">
                  {publicState.mapName || 'ARENA'} · FT {publicState.scoreLimit}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Top-Right Translucent Ammo Badge (leaves room for floating shell menu pill) */}
        <div
          className="pointer-events-none fixed z-10 flex items-center gap-1.5"
          style={{
            top: 'max(0.5rem, env(safe-area-inset-top))',
            right: 'calc(max(0.5rem, env(safe-area-inset-right)) + 2.75rem)'
          }}
        >
          <div
            className={`rounded-xl border px-2.5 py-1.5 text-right ${
              ammoLow
                ? 'border-rose-400/60 bg-rose-950/65'
                : 'border-white/15 bg-slate-950/55'
            }`}
          >
            <div
              className={`font-mono text-sm font-black leading-none ${
                ammoLow ? 'text-rose-300' : 'text-white'
              }`}
            >
              {ammo}
              <span className="text-[10px] font-bold text-white/50">/{spec.mag}</span>
            </div>
            <div
              className="mt-0.5 font-mono text-[8px] font-bold uppercase tracking-wider"
              style={{ color: spec.accent }}
            >
              {spec.shortName}
            </div>
          </div>
        </div>

        {/* Bottom-Left Floating Translucent MOVE Joystick */}
        {alive && (
          <div
            data-fps-control
            className="safe-bottom-left fixed z-20 flex flex-col items-center gap-1"
          >
            <div
              ref={movePadElRef}
              onPointerDown={onMovePadDown}
              onPointerMove={onMovePadMove}
              onPointerUp={endMovePad}
              onPointerCancel={endMovePad}
              onLostPointerCapture={endMovePad}
              onContextMenu={(e) => e.preventDefault()}
              className="relative aspect-square w-[clamp(104px,26vmin,148px)] touch-none select-none rounded-full border border-cyan-200/35 bg-slate-950/30"
            >
              <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/15" />
              <span className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 font-mono text-[8px] font-bold text-white/45">
                W
              </span>
              <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 font-mono text-[8px] font-bold text-white/45">
                S
              </span>
              <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[8px] font-bold text-white/45">
                A
              </span>
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[8px] font-bold text-white/45">
                D
              </span>
              <div
                ref={moveKnobRef}
                style={{ transform: 'translate(-50%, -50%)' }}
                className="pointer-events-none absolute left-1/2 top-1/2 flex h-[40%] w-[40%] items-center justify-center rounded-full border border-white/60 bg-cyan-300/40 shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
              >
                <Crosshair className="h-4 w-4 text-white/90" />
              </div>
            </div>
          </div>
        )}

        {/* Bottom-Center Compact Translucent Loadout Switcher Pill */}
        {alive && (
          <div
            data-fps-control
            className="fixed left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-slate-950/55 p-1"
            style={{ bottom: 'max(0.65rem, env(safe-area-inset-bottom))' }}
          >
            {LOADOUT_ORDER.map((id) => {
              const ls = LOADOUTS[id];
              const active = privateState.loadout === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={active}
                  onClick={() => selectLoadout(id)}
                  className={`rounded-full px-2.5 py-1 font-mono text-[9px] font-black uppercase tracking-wide transition ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'text-white/60 hover:text-white active:scale-95'
                  }`}
                  style={active ? { boxShadow: `inset 0 0 0 1px ${ls.accent}` } : undefined}
                >
                  {ls.shortName}
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom-Right Floating Translucent Action Cluster (FIRE + RELOAD + ADS) */}
        {alive && (
          <div
            data-fps-control
            className="safe-bottom-right fixed z-20 flex items-end gap-2.5"
          >
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setAds((v) => !v);
                }}
                className={`flex h-11 w-11 touch-none select-none items-center justify-center rounded-full border transition active:scale-95 ${
                  ads
                    ? 'border-cyan-300 bg-cyan-400/40 text-white shadow-[0_0_16px_rgba(34,211,238,0.4)]'
                    : 'border-white/25 bg-slate-950/45 text-white/85'
                }`}
                aria-label={ads ? 'Exit ADS scope' : 'Enter ADS scope'}
              >
                <Crosshair className="h-5 w-5" />
              </button>
              <div className="relative h-11 w-11">
                <svg
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[6px] h-[calc(100%+12px)] w-[calc(100%+12px)] -rotate-90"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="45"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="5"
                  />
                  {reloading ? (
                    <motion.circle
                      key={`rl-${reloadKey}`}
                      cx="50"
                      cy="50"
                      r="45"
                      fill="none"
                      stroke="#67e8f9"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRC}
                      initial={{ strokeDashoffset: RING_CIRC }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: RELOAD_UI_MS / 1000, ease: 'linear' }}
                    />
                  ) : (
                    <circle
                      cx="50"
                      cy="50"
                      r="45"
                      fill="none"
                      stroke={canReload ? '#fbbf24' : 'rgba(251,191,36,0.35)'}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={`${(ammoPct / 100) * RING_CIRC} ${RING_CIRC}`}
                      className="transition-all duration-150"
                    />
                  )}
                </svg>
                <button
                  type="button"
                  disabled={!canReload}
                  onClick={tryReload}
                  className={`flex h-full w-full touch-none select-none items-center justify-center rounded-full border transition active:scale-95 ${
                    canReload
                      ? 'border-amber-300/60 bg-amber-500/35 text-amber-100'
                      : 'border-white/15 bg-slate-950/30 text-white/30'
                  }`}
                  aria-label="Reload"
                >
                  <RotateCcw className={`h-4 w-4 ${reloading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="relative flex aspect-square w-[clamp(86px,22vmin,122px)] items-center justify-center">
              <svg
                viewBox="0 0 100 100"
                aria-hidden="true"
                className="pointer-events-none absolute -inset-[8px] h-[calc(100%+16px)] w-[calc(100%+16px)] -rotate-90"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="4.5"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  stroke={ammoLow ? '#fb7185' : '#fde047'}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(ammoPct / 100) * RING_CIRC} ${RING_CIRC}`}
                  opacity={reloading ? 0.35 : 0.95}
                  className="transition-all duration-150"
                />
                {reloading && (
                  <motion.circle
                    key={`fr-${reloadKey}`}
                    cx="50"
                    cy="50"
                    r="45"
                    fill="none"
                    stroke="#67e8f9"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRC}
                    initial={{ strokeDashoffset: RING_CIRC }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: RELOAD_UI_MS / 1000, ease: 'linear' }}
                  />
                )}
              </svg>
              {reloading && (
                <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-cyan-300/60 bg-slate-950/90 px-2 py-0.5 font-mono text-[8px] font-black uppercase tracking-[0.2em] text-cyan-200">
                  Reloading
                </span>
              )}
              <button
                type="button"
                onPointerDown={startFire}
                onPointerUp={stopFire}
                onPointerCancel={stopFire}
                onLostPointerCapture={stopFire}
                onContextMenu={(e) => e.preventDefault()}
                className={`relative flex h-full w-full touch-none select-none flex-col items-center justify-center gap-0.5 rounded-full border-2 font-display font-black uppercase tracking-wider transition ${
                  firing
                    ? 'scale-95 border-amber-200 bg-red-500/65 text-white shadow-[0_0_24px_rgba(239,68,68,0.6)]'
                    : 'border-red-300/55 bg-red-500/38 text-white/95 shadow-[0_0_14px_rgba(239,68,68,0.28)]'
                }`}
                aria-label="Fire weapon"
              >
                <Crosshair className="h-7 w-7" />
                <span className="text-[11px] leading-none">FIRE</span>
              </button>
            </div>
          </div>
        )}

        {/* Eliminated / respawn overlay */}
        {!alive && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5 bg-slate-950/88 p-4 text-center">
            <Skull className="h-8 w-8 text-rose-400" />
            <div>
              <div className="font-display text-xl font-black tracking-wide text-white">
                ELIMINATED
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-300">
                Pick a loadout and redeploy
              </div>
            </div>
            <div className="grid w-full max-w-md grid-cols-2 gap-1.5 landscape:grid-cols-4">
              {LOADOUT_ORDER.map((id) => {
                const ls = LOADOUTS[id];
                const active = privateState.loadout === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={active}
                    onClick={() => selectLoadout(id)}
                    className={`rounded-xl border px-2 py-2 text-left transition-all ${
                      active
                        ? 'bg-red-500/15'
                        : 'border-slate-700 bg-slate-900/90 active:scale-[0.97]'
                    }`}
                    style={active ? { borderColor: ls.accent } : undefined}
                  >
                    <div
                      className="flex items-center justify-between font-mono text-[11px] font-black"
                      style={{ color: ls.accent }}
                    >
                      {ls.shortName}
                      <span className="font-bold text-slate-400">{ls.mag}</span>
                    </div>
                    <div className="truncate text-[10px] font-semibold text-slate-300">
                      {ls.name}
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={!privateState.canRespawn}
              onClick={requestRespawn}
              className="tactile-btn mt-1 inline-flex w-full max-w-[280px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-500 to-orange-500 py-3 font-display text-lg font-black text-white shadow-[0_0_26px_rgba(239,68,68,0.5)] disabled:opacity-40"
            >
              <Shield className="h-5 w-5" /> RESPAWN
            </button>
          </div>
        )}

        {/* Hidden keyboard indicator on desktop */}
        {keysActive && (
          <div className="pointer-events-none fixed left-1/2 top-16 z-10 -translate-x-1/2 rounded-full border border-cyan-400/30 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[9px] font-bold text-cyan-200">
            WASD · ←→ AIM · SPACE FIRE · R RELOAD
          </div>
        )}
      </div>
    </div>
  );
};

export const CrossfireProtocolControllerView: React.FC<
  ControllerGameViewProps<CrossfirePublicView, CrossfirePrivateView, CrossfireAction>
> = ({
  publicState,
  privateState,
  me,
  players,
  winners,
  isVip,
  dispatch,
  onReturnToLobby
}) => {
  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED') {
    const hasWinners = Boolean(winners && winners.length > 0);
    return (
      <div className="flex h-full items-center justify-center p-4">
        {hasWinners ? (
          <ResultPodium
            winners={winners ?? publicState.winners ?? []}
            players={players}
            summary={publicState.lastEventText}
            onReturnToLobby={isVip ? onReturnToLobby : undefined}
          />
        ) : (
          <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-slate-800 bg-slate-900 p-6 text-center shadow-card">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-red-300 ring-2 ring-red-400/40">
              <Skull className="h-7 w-7" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white">Match Complete</h2>
            <p className="mt-2 text-sm text-slate-300">{publicState.lastEventText}</p>
            {isVip && (
              <button
                type="button"
                onClick={onReturnToLobby}
                className="tactile-btn mt-5 inline-flex items-center gap-2 rounded-2xl bg-cyan-400 px-6 py-3 font-display text-base font-bold text-slate-950"
              >
                <RotateCcw className="h-4 w-4" /> Back to Lobby
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="flex h-full min-h-0 flex-col"
    >
      <CrossfireFps
        publicState={publicState}
        privateState={privateState}
        me={me}
        players={players}
        dispatch={dispatch}
      />
    </motion.div>
  );
};

export default CrossfireProtocolControllerView;
