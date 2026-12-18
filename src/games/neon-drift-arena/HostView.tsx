import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Crown, Flame, Gauge, Sparkles, Trophy, Zap } from 'lucide-react';
import {
  ARENA_RADIUS,
  MIN_ARENA_RADIUS,
  NEON_PLAYER_RADIUS,
  type NeonDriftPublicView,
  type NeonPlayerState
} from '../../../shared/games/neon-drift-arena/types.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const CANVAS_PADDING_WORLD = 26;
const TRAIL_LIFETIME_MS = 680;
const HAZARD_COLORS = ['#22d3ee', '#f43f5e', '#f472b6', '#a78bfa', '#facc15'];
const ROUND_OVER_AUTO_TICKS = 25;

const STARS = (() => {
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: 84 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.5 + rand() * 1.25,
    a: 0.16 + rand() * 0.42,
    tw: 0.6 + rand() * 1.8,
    ph: rand() * Math.PI * 2
  }));
})();

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [34, 211, 238];
}

const RGB_CACHE = new Map<string, [number, number, number]>();
function getRgb(hex: string): [number, number, number] {
  let cached = RGB_CACHE.get(hex);
  if (!cached) {
    cached = hexToRgb(hex);
    RGB_CACHE.set(hex, cached);
  }
  return cached;
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = getRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

interface DisplayDrifter {
  x: number;
  y: number;
  angle: number;
  alive: boolean;
  color: string;
}

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

function NeonArenaCanvas({
  state,
  players
}: {
  state: NeonDriftPublicView;
  players: Player[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const playersRef = useRef(players);
  const playerMapRef = useRef<Map<string, Player>>(new Map());
  stateRef.current = state;
  if (playersRef.current !== players || playerMapRef.current.size === 0) {
    playersRef.current = players;
    const nextMap = new Map<string, Player>();
    for (const pl of players) nextMap.set(pl.id, pl);
    playerMapRef.current = nextMap;
  }

  const displayRef = useRef<Record<string, DisplayDrifter>>({});
  const trailsRef = useRef<Record<string, TrailPoint[]>>({});
  const sparksRef = useRef<Spark[]>([]);
  const collisionCooldownRef = useRef<Record<string, number>>({});
  const roundKeyRef = useRef(String(state.round));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let viewW = 0;
    let viewH = 0;
    let dpr = 1;
    let bgCanvas: HTMLCanvasElement | null = null;
    let bgW = 0;
    let bgH = 0;
    const pillWidthCache = new Map<string, number>();

    const rebuildBgCanvas = () => {
      if (viewW <= 1 || viewH <= 1) return;
      if (!bgCanvas) bgCanvas = document.createElement('canvas');
      bgW = Math.max(1, Math.round(viewW * dpr));
      bgH = Math.max(1, Math.round(viewH * dpr));
      bgCanvas.width = bgW;
      bgCanvas.height = bgH;
      const bctx = bgCanvas.getContext('2d');
      if (!bctx) return;
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = bctx.createRadialGradient(
        viewW / 2,
        viewH / 2,
        0,
        viewW / 2,
        viewH / 2,
        Math.max(viewW, viewH) * 0.72
      );
      bg.addColorStop(0, '#081629');
      bg.addColorStop(0.55, '#040b19');
      bg.addColorStop(1, '#01030a');
      bctx.fillStyle = bg;
      bctx.fillRect(0, 0, viewW, viewH);

      bctx.fillStyle = 'rgba(191, 232, 255, 0.42)';
      for (const star of STARS) {
        bctx.globalAlpha = star.a;
        bctx.beginPath();
        bctx.arc(star.x * viewW, star.y * viewH, star.r, 0, Math.PI * 2);
        bctx.fill();
      }
      bctx.globalAlpha = 1;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const rawDpr = window.devicePixelRatio || 1;
      viewW = Math.max(1, Math.round(rect.width));
      viewH = Math.max(1, Math.round(rect.height));
      // Cap DPR on large TV/Retina surfaces so 60 FPS stays locked.
      dpr = viewW >= 1200 ? Math.min(rawDpr, 1.35) : Math.min(rawDpr, 1.65);
      const bw = Math.max(1, Math.round(viewW * dpr));
      const bh = Math.max(1, Math.round(viewH * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      if (bgW !== bw || bgH !== bh) {
        rebuildBgCanvas();
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const spawnSpark = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      color: string,
      life: number,
      size: number
    ) => {
      const sparks = sparksRef.current;
      if (sparks.length >= 160) {
        sparks[0] = sparks[sparks.length - 1];
        sparks.pop();
      }
      sparks.push({ x, y, vx, vy, life, maxLife: life, size, color });
    };

    const drawPill = (
      px: number,
      py: number,
      text: string,
      color: string,
      radiusPx: number
    ) => {
      const fontSize = Math.round(Math.max(10, Math.min(16, radiusPx * 0.55)));
      const cacheKey = `${fontSize}:${text}`;
      ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;
      let textW = pillWidthCache.get(cacheKey);
      if (textW === undefined) {
        textW = ctx.measureText(text).width;
        if (pillWidthCache.size > 64) pillWidthCache.clear();
        pillWidthCache.set(cacheKey, textW);
      }
      const padX = 7;
      const pillH = fontSize + 7;
      const pillW = textW + padX * 2;
      const pillX = px - pillW / 2;
      const pillY = py + radiusPx + 8;
      roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fill();
      ctx.strokeStyle = hexToRgba(color, 0.85);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px, pillY + pillH / 2 + 0.5);
    };

    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const t = now / 1000;

      const st = stateRef.current;
      const playerMap = playerMapRef.current;

      // Snap / clear transient FX when the round changes.
      const roundKey = String(st.round);
      if (roundKeyRef.current !== roundKey) {
        roundKeyRef.current = roundKey;
        displayRef.current = {};
        trailsRef.current = {};
        sparksRef.current = [];
        collisionCooldownRef.current = {};
      }

      // Smoothly interpolate server positions between 10 Hz state updates.
      const k = 1 - Math.exp(-16 * dt);
      for (const id of st.playerOrder) {
        const target = st.players[id];
        if (!target) continue;
        const cur = displayRef.current[id];
        if (!cur) {
          displayRef.current[id] = {
            x: target.x,
            y: target.y,
            angle: target.angle,
            alive: target.alive,
            color: target.color
          };
          continue;
        }
        const dx = target.x - cur.x;
        const dy = target.y - cur.y;
        if (Math.hypot(dx, dy) > 34) {
          cur.x = target.x;
          cur.y = target.y;
        } else {
          cur.x += dx * k;
          cur.y += dy * k;
        }
        let da = target.angle - cur.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        cur.angle += da * Math.min(1, k * 1.8);
        cur.alive = target.alive;
        cur.color = target.color || cur.color;
      }
      for (const id of Object.keys(displayRef.current)) {
        if (!st.players[id]) delete displayRef.current[id];
      }

      // Record neon trails and high-speed exhaust sparks.
      for (const id of st.playerOrder) {
        const p = st.players[id];
        const d = displayRef.current[id];
        if (!p || !d) continue;
        if (!p.alive || st.phase !== 'PLAYING') continue;
        const color = playerMap.get(id)?.color ?? p.color ?? '#06b6d4';

        const trail = trailsRef.current[id] ?? (trailsRef.current[id] = []);
        const lastPoint = trail[trail.length - 1];
        if (!lastPoint || Math.hypot(d.x - lastPoint.x, d.y - lastPoint.y) > 1.2) {
          trail.push({ x: d.x, y: d.y, t: now });
        }
        while (trail.length > 0 && now - trail[0].t > TRAIL_LIFETIME_MS) trail.shift();
        if (trail.length > 30) trail.splice(0, trail.length - 30);

        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 34 && Math.random() < dt * 26) {
          const nx = p.vx / speed;
          const ny = p.vy / speed;
          spawnSpark(
            d.x - nx * NEON_PLAYER_RADIUS + (Math.random() - 0.5) * 5,
            d.y - ny * NEON_PLAYER_RADIUS + (Math.random() - 0.5) * 5,
            -nx * (10 + Math.random() * 18) + (Math.random() - 0.5) * 14,
            -ny * (10 + Math.random() * 18) + (Math.random() - 0.5) * 14,
            color,
            0.28 + Math.random() * 0.28,
            0.7 + Math.random() * 1.1
          );
        }
      }

      // Ambient plasma sparks peeling off the shrinking hazard ring.
      if (Math.random() < dt * 18) {
        const a = Math.random() * Math.PI * 2;
        const rr = st.arenaRadius + (Math.random() - 0.5) * 1.5;
        const tangent = a + Math.PI / 2;
        const speed = 8 + Math.random() * 22;
        spawnSpark(
          Math.cos(a) * rr,
          Math.sin(a) * rr,
          Math.cos(tangent) * speed + (Math.random() - 0.5) * 10,
          Math.sin(tangent) * speed + (Math.random() - 0.5) * 10,
          HAZARD_COLORS[Math.floor(Math.random() * HAZARD_COLORS.length)] ?? '#22d3ee',
          0.38 + Math.random() * 0.42,
          0.8 + Math.random() * 1.2
        );
      }

      // Bumper collision bursts.
      const aliveIds = st.playerOrder.filter((id) => {
        const p = st.players[id];
        const d = displayRef.current[id];
        return Boolean(p?.alive && d);
      });
      const minDist = NEON_PLAYER_RADIUS * 2;
      for (let i = 0; i < aliveIds.length; i++) {
        for (let j = i + 1; j < aliveIds.length; j++) {
          const aId = aliveIds[i];
          const bId = aliveIds[j];
          const a = displayRef.current[aId];
          const b = displayRef.current[bId];
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist >= minDist * 1.06 || dist < 1e-4) continue;
          const pairKey = aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`;
          const prevHit = collisionCooldownRef.current[pairKey] ?? -99999;
          if (now - prevHit < 280) continue;
          collisionCooldownRef.current[pairKey] = now;
          const nx = dx / dist;
          const ny = dy / dist;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const colorA = playerMap.get(aId)?.color ?? a.color ?? '#22d3ee';
          const colorB = playerMap.get(bId)?.color ?? b.color ?? '#f472b6';
          for (let n = 0; n < 12; n++) {
            const spread = (Math.random() - 0.5) * Math.PI;
            const baseAng = Math.atan2(ny, nx) + (n % 2 === 0 ? 0 : Math.PI) + spread;
            const speed = 16 + Math.random() * 36;
            spawnSpark(
              mx + (Math.random() - 0.5) * 6,
              my + (Math.random() - 0.5) * 6,
              Math.cos(baseAng) * speed,
              Math.sin(baseAng) * speed,
              n % 2 === 0 ? colorA : colorB,
              0.3 + Math.random() * 0.35,
              0.9 + Math.random() * 1.3
            );
          }
        }
      }

      // Advance sparks (O(1) swap-and-pop removal).
      const sparks = sparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt;
        if (s.life <= 0) {
          sparks[i] = sparks[sparks.length - 1];
          sparks.pop();
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const drag = Math.exp(-2.4 * dt);
        s.vx *= drag;
        s.vy *= drag;
      }

      if (viewW <= 1 || viewH <= 1) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Blit cached deep-space backdrop + static starfield.
      if (bgCanvas) {
        ctx.drawImage(bgCanvas, 0, 0, viewW, viewH);
      } else {
        ctx.fillStyle = '#040b19';
        ctx.fillRect(0, 0, viewW, viewH);
      }

      const scale = Math.min(viewW, viewH) / (ARENA_RADIUS * 2 + CANVAS_PADDING_WORLD * 2);
      const cx = viewW / 2;
      const cy = viewH / 2;
      const sx = (x: number) => cx + x * scale;
      const sy = (y: number) => cy + y * scale;

      const ringWorld = Number.isFinite(st.arenaRadius)
        ? Math.max(1, Math.min(ARENA_RADIUS, st.arenaRadius))
        : ARENA_RADIUS;
      const rPx = ringWorld * scale;
      const maxRPx = ARENA_RADIUS * scale;

      const shrinkDanger = clamp01(
        (ARENA_RADIUS - ringWorld) / (ARENA_RADIUS - MIN_ARENA_RADIUS)
      );
      const pulse = 0.5 + 0.5 * Math.sin(t * (4.4 + shrinkDanger * 3.4));

      // Outer guide ring at full starting radius.
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 9]);
      ctx.lineDashOffset = t * 8;
      ctx.beginPath();
      ctx.arc(cx, cy, maxRPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Lightweight outer halo ring (no expensive per-frame full-canvas radial gradient).
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.12 + shrinkDanger * 0.08 + pulse * 0.05})`;
      ctx.lineWidth = Math.max(14, rPx * 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy, rPx + 6, 0, Math.PI * 2);
      ctx.stroke();

      // Arena floor, clipped inside the shrinking ring.
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#071831';
      ctx.fillRect(cx - rPx - 2, cy - rPx - 2, rPx * 2 + 4, rPx * 2 + 4);

      // Cheap layered floor rings instead of 3 full-arena radial gradients per frame.
      ctx.fillStyle = 'rgba(20, 56, 94, 0.45)';
      ctx.beginPath();
      ctx.arc(cx - rPx * 0.12, cy - rPx * 0.14, rPx * 0.72, 0, Math.PI * 2);
      ctx.fill();

      // Tron floor grid clipped to the ring (single batched path).
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let g = -ARENA_RADIUS; g <= ARENA_RADIUS; g += 20) {
        const gx = sx(g);
        const gy = sy(g);
        ctx.moveTo(gx, cy - rPx);
        ctx.lineTo(gx, cy + rPx);
        ctx.moveTo(cx - rPx, gy);
        ctx.lineTo(cx + rPx, gy);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.1)';
      ctx.beginPath();
      for (let r = 20; r <= ringWorld; r += 20) {
        const rr = r * scale;
        ctx.moveTo(cx + rr, cy);
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      }
      ctx.stroke();

      // Soft central pulse disc + shrinking danger edge ring.
      ctx.fillStyle = `rgba(34, 211, 238, ${0.07 + 0.04 * Math.sin(t * 2.1)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(244, 63, 94, ${0.14 + shrinkDanger * 0.14 + pulse * 0.05})`;
      ctx.lineWidth = Math.max(18, rPx * 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore(); // end arena clip

      // Plasma hazard ring + rotating warning bands + tick teeth.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 18;
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.1 + shrinkDanger * 0.08 + pulse * 0.05})`;
      ctx.stroke();
      ctx.lineWidth = 9;
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.32 + pulse * 0.2})`;
      ctx.stroke();

      ctx.lineWidth = 3.4;
      ctx.strokeStyle = shrinkDanger > 0.72 ? '#fda4af' : '#fb7185';
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating cyan containment dashes just inside the ring.
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(0, rPx - 7), 0, Math.PI * 2);
      ctx.setLineDash([13, 10]);
      ctx.lineDashOffset = -t * 36;
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.68 + 0.22 * Math.sin(t * 5.5)})`;
      ctx.stroke();
      ctx.setLineDash([]);

      // Wavy magenta plasma arc just outside the ring.
      ctx.beginPath();
      ctx.arc(cx, cy, rPx + 3.2 + Math.sin(t * 3.6) * 1.3, 0, Math.PI * 2);
      ctx.setLineDash([3, 9]);
      ctx.lineDashOffset = t * 20;
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.62)';
      ctx.stroke();
      ctx.setLineDash([]);

      // Radial warning teeth (batched into 2 draw calls instead of 56).
      ctx.beginPath();
      for (let i = 0; i < 56; i += 4) {
        const a = (i / 56) * Math.PI * 2 + t * 0.16;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(cx + ca * (rPx + 3.5), cy + sa * (rPx + 3.5));
        ctx.lineTo(cx + ca * (rPx + 12), cy + sa * (rPx + 12));
      }
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.42 + pulse * 0.25})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < 56; i++) {
        if (i % 4 === 0) continue;
        const a = (i / 56) * Math.PI * 2 + t * 0.16;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(cx + ca * (rPx + 3.5), cy + sa * (rPx + 3.5));
        ctx.lineTo(cx + ca * (rPx + 7), cy + sa * (rPx + 7));
      }
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.24 + pulse * 0.16})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();

      // Neon speed trails.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const id of st.playerOrder) {
        const trail = trailsRef.current[id];
        if (!trail || trail.length < 2) continue;
        const p = st.players[id];
        const d = displayRef.current[id];
        const color = playerMap.get(id)?.color ?? p?.color ?? d?.color ?? '#22d3ee';
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1];
          const b = trail[i];
          const age = now - b.t;
          const progress = 1 - clamp01(age / TRAIL_LIFETIME_MS);
          if (progress <= 0) continue;
          ctx.beginPath();
          ctx.moveTo(sx(a.x), sy(a.y));
          ctx.lineTo(sx(b.x), sy(b.y));
          ctx.strokeStyle = hexToRgba(color, progress * 0.55);
          ctx.lineWidth = (0.8 + progress * 4.1) * scale;
          ctx.stroke();
        }
      }
      ctx.restore();

      // Velocity slipstreams straight from server velocity.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const id of st.playerOrder) {
        const p = st.players[id];
        const d = displayRef.current[id];
        if (!p || !d || !p.alive || st.phase !== 'PLAYING') continue;
        const speed = Math.hypot(p.vx, p.vy);
        if (speed < 16) continue;
        const color = playerMap.get(id)?.color ?? p.color ?? '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(sx(d.x - p.vx * 0.09), sy(d.y - p.vy * 0.09));
        ctx.lineTo(sx(d.x), sy(d.y));
        ctx.strokeStyle = hexToRgba(color, Math.min(0.5, speed / 170));
        ctx.lineWidth = Math.min(10 * scale, 1.2 + speed * 0.1 * scale);
        ctx.stroke();
      }
      ctx.restore();

      // Sparks.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of sparks) {
        const lifeRatio = clamp01(s.life / s.maxLife);
        const px = sx(s.x);
        const py = sy(s.y);
        ctx.globalAlpha = lifeRatio * 0.35;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(px, py, (1.5 + s.size * 1.6) * lifeRatio + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = lifeRatio;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.6, s.size * 0.65 * lifeRatio), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Drifters: glowing neon bumpers.
      const radiusPx = NEON_PLAYER_RADIUS * scale;
      for (const id of st.playerOrder) {
        const p = st.players[id];
        const d = displayRef.current[id];
        if (!p || !d) continue;
        const player = playerMap.get(id);
        const color = player?.color ?? p.color ?? d.color ?? '#06b6d4';
        const px = sx(d.x);
        const py = sy(d.y);

        if (!p.alive) {
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(px, py, radiusPx * 0.78, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(px - radiusPx * 0.28, py - radiusPx * 0.28);
          ctx.lineTo(px + radiusPx * 0.28, py + radiusPx * 0.28);
          ctx.moveTo(px + radiusPx * 0.28, py - radiusPx * 0.28);
          ctx.lineTo(px - radiusPx * 0.28, py + radiusPx * 0.28);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        // Colored aura (layered translucent discs instead of radial gradient + shadowBlur).
        ctx.fillStyle = hexToRgba(color, 0.16);
        ctx.beginPath();
        ctx.arc(px, py, radiusPx * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hexToRgba(color, 0.24);
        ctx.beginPath();
        ctx.arc(px, py, radiusPx * 1.48, 0, Math.PI * 2);
        ctx.fill();

        // Boost energy track + arc around the bumper.
        const arcR = radiusPx + 5;
        ctx.beginPath();
        ctx.arc(px, py, arcR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        const energyPct = clamp01((p.boostEnergy ?? 0) / 100);
        if (energyPct > 0.005) {
          ctx.beginPath();
          ctx.arc(px, py, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * energyPct);
          ctx.strokeStyle = p.boostEnergy >= 35 ? color : 'rgba(148, 163, 184, 0.6)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        // Bumper body (crisp flat neon disc + specular dot — zero shadowBlur).
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
        ctx.fill();

        // Inner dark disc for avatar contrast.
        ctx.fillStyle = 'rgba(2, 6, 23, 0.36)';
        ctx.beginPath();
        ctx.arc(px, py, radiusPx * 0.72, 0, Math.PI * 2);
        ctx.fill();

        // Subtle top-left specular highlight.
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.beginPath();
        ctx.arc(px - radiusPx * 0.3, py - radiusPx * 0.32, radiusPx * 0.24, 0, Math.PI * 2);
        ctx.fill();

        // Crisp rim.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, radiusPx - 0.8, 0, Math.PI * 2);
        ctx.stroke();

        // Facing chevron on the rim.
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(d.angle);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(radiusPx * 0.98, 0);
        ctx.lineTo(radiusPx * 0.52, -radiusPx * 0.27);
        ctx.lineTo(radiusPx * 0.52, radiusPx * 0.27);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Avatar glyph.
        ctx.font = `${Math.round(radiusPx * 0.92)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(player?.avatar ?? '?', px, py + radiusPx * 0.05);

        drawPill(px, py, player?.name ?? id, color, radiusPx);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

export const NeonDriftArenaHostView: React.FC<HostGameViewProps<NeonDriftPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  const winningIds = winners && winners.length > 0 ? winners : state.winners;
  if (state.phase === 'FINISHED' && winningIds && winningIds.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-8">
        <ResultPodium
          winners={winningIds}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const orderedIds = [...state.playerOrder].sort((a, b) => {
    const ra = state.players[a];
    const rb = state.players[b];
    const wonDiff = (rb?.roundsWon ?? 0) - (ra?.roundsWon ?? 0);
    if (wonDiff !== 0) return wonDiff;
    return Number(Boolean(rb?.alive)) - Number(Boolean(ra?.alive));
  });

  const roundWinner = state.roundWinnerId
    ? players.find((p) => p.id === state.roundWinnerId) ?? null
    : null;
  const roundWinnerState = state.roundWinnerId
    ? state.players[state.roundWinnerId] ?? null
    : null;
  const ringDanger = state.arenaRadius <= MIN_ARENA_RADIUS + 14;
  const roundOverPct = Math.min(100, (state.roundOverTicks / ROUND_OVER_AUTO_TICKS) * 100);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Broadcast header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/60 bg-cyan-500/15 text-cyan-300 shadow-[0_0_22px_rgba(6,182,212,0.35)]">
              <Zap className="h-5 w-5" />
            </span>
            <h1 className="truncate font-display text-2xl font-black tracking-wide text-white sm:text-3xl">
              NEON DRIFT <span className="text-cyan-400">// ARENA</span>
            </h1>
          </div>
          <p className="mt-1.5 truncate text-xs text-cyan-100/75 sm:text-sm">
            {state.lastEventText}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-2xl border border-cyan-400/30 bg-slate-900/80 px-4 py-2 text-center shadow-[0_0_24px_rgba(6,182,212,0.08)]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300/80">
              Round
            </div>
            <div className="font-display text-xl font-black leading-tight text-white">
              {state.round}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 px-4 py-2 text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              First to
            </div>
            <div className="font-display text-xl font-black leading-tight text-amber-300">
              {state.roundsToWin}
            </div>
          </div>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Plasma arena broadcast stage */}
        <div className="relative flex min-h-[22rem] items-center justify-center overflow-hidden rounded-[2rem] border-2 border-cyan-400/30 bg-slate-950 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_46px_rgba(6,182,212,0.14),inset_0_0_70px_rgba(244,63,94,0.06)]">
          <NeonArenaCanvas state={state} players={players} />

          {/* Corner broadcast chips */}
          <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-full border border-cyan-400/30 bg-slate-950/85 px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200">
            <span className="relative flex h-2 w-2">
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
            </span>
            Live • Round {state.round}
          </div>

          <div
            className={`pointer-events-none absolute right-4 top-4 flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-[0.18em] ${
              ringDanger
                ? 'border-rose-400/60 bg-rose-950/85 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.3)]'
                : 'border-cyan-400/30 bg-slate-950/85 text-cyan-200'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" />
            Ring {Math.round(state.arenaRadius)}%
          </div>

          <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-950/85 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
            Shrinks to {MIN_ARENA_RADIUS}% • Boost Ram to eject rivals
          </div>

          {/* Round-over banner */}
          {state.phase === 'ROUND_OVER' && (
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className="pointer-events-none absolute inset-x-4 bottom-16 mx-auto max-w-md rounded-3xl border-2 border-amber-300/70 bg-slate-950/95 px-5 py-4 text-center shadow-[0_16px_44px_rgba(0,0,0,0.8),0_0_34px_rgba(251,191,36,0.22)]"
            >
              <div className="font-mono text-[10px] font-black uppercase tracking-[0.24em] text-amber-300">
                Round {state.round} Complete
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-2.5">
                {roundWinnerState ? (
                  <>
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full border-2 text-xl"
                      style={{
                        borderColor: roundWinner?.color ?? roundWinnerState.color,
                        backgroundColor: `${roundWinner?.color ?? roundWinnerState.color}26`
                      }}
                    >
                      {roundWinner?.avatar ?? '🏆'}
                    </span>
                    <span className="truncate font-display text-2xl font-black text-white">
                      {roundWinner?.name ?? 'Drifter'}
                    </span>
                    <Crown className="h-5 w-5 shrink-0 text-amber-300" />
                  </>
                ) : (
                  <>
                    <Flame className="h-6 w-6 text-rose-400" />
                    <span className="font-display text-2xl font-black text-white">
                      Double Ring-Out!
                    </span>
                  </>
                )}
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-400 transition-all duration-100"
                  style={{ width: `${roundOverPct}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Next round loading…
              </div>
            </motion.div>
          )}
        </div>

        {/* Live drifter scoreboard */}
        <div className="flex min-h-0 flex-col rounded-3xl border border-slate-800 bg-slate-900/75 p-3.5 shadow-card">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
              <Trophy className="h-3.5 w-3.5" /> Drifters
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Round Wins
            </span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
            {orderedIds.map((pid, rank) => {
              const p: NeonPlayerState | undefined = state.players[pid];
              const player = players.find((pl) => pl.id === pid);
              if (!p) return null;
              const color = player?.color ?? p.color ?? '#06b6d4';
              const alive = Boolean(p.alive);
              const leads = rank === 0 && p.roundsWon > 0;
              const pips = Math.max(1, state.roundsToWin);

              return (
                <div
                  key={pid}
                  className={`relative overflow-hidden rounded-2xl border p-2.5 transition-colors ${
                    alive
                      ? 'border-slate-700/80 bg-slate-950/70'
                      : 'border-slate-800/60 bg-slate-950/35 opacity-60'
                  }`}
                  style={
                    alive
                      ? {
                          borderColor: hexToRgba(color, 0.55),
                          boxShadow: `0 0 20px ${hexToRgba(color, 0.11)}`
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-base shadow-[0_4px_12px_rgba(0,0,0,0.55)]"
                      style={{
                        borderColor: color,
                        backgroundColor: hexToRgba(color, 0.2),
                        boxShadow: alive ? `0 0 14px ${hexToRgba(color, 0.45)}` : undefined
                      }}
                    >
                      {player?.avatar ?? '👾'}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-display text-sm font-bold text-white">
                          {player?.name ?? pid}
                        </span>
                        {leads && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                        <span className={alive ? 'text-emerald-300' : 'text-rose-300'}>
                          {alive ? 'In Ring' : 'Eliminated'}
                        </span>
                        <span className="text-slate-600">•</span>
                        <span className="text-slate-400">Boost {Math.round(p.boostEnergy)}%</span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono">
                      <span className="text-lg font-black text-white">{p.roundsWon}</span>
                      <span className="text-xs font-bold text-slate-500">/{state.roundsToWin}</span>
                    </div>
                  </div>

                  {/* Round pips */}
                  <div className="mt-2 flex items-center gap-1">
                    {Array.from({ length: pips }).map((_, i) => {
                      const earned = i < p.roundsWon;
                      return (
                        <span
                          key={i}
                          className="h-1.5 flex-1 rounded-full transition-all duration-300"
                          style={{
                            backgroundColor: earned ? color : 'rgba(148, 163, 184, 0.16)',
                            boxShadow: earned ? `0 0 8px ${hexToRgba(color, 0.75)}` : undefined
                          }}
                        />
                      );
                    })}
                  </div>

                  {/* Boost energy bar */}
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-800/80">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${Math.max(0, Math.min(100, p.boostEnergy))}%`,
                        backgroundColor: p.boostEnergy >= 35 ? color : '#64748b'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
