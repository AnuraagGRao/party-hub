import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Crown,
  Crosshair,
  Flame,
  Radio,
  RotateCcw,
  Skull,
  Swords,
  Target,
  Trophy,
  Users,
  Zap
} from 'lucide-react';
import {
  LOADOUTS,
  MAP_SIZE,
  type CrossfirePublicView
} from '../../../shared/games/crossfire-protocol/types.ts';
import { castRay } from '../../../shared/games/crossfire-protocol/engine.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const TAU = Math.PI * 2;
const FLOOR_COLOR = '#050a14';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = (hex ?? '').replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if ([r, g, b].every(Number.isFinite)) return [r, g, b];
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if ([r, g, b].every(Number.isFinite)) return [r, g, b];
  }
  return [239, 68, 68];
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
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

function hpFill(hp: number): string {
  if (hp > 60) return '#34d399';
  if (hp > 30) return '#fbbf24';
  return '#f87171';
}

interface ParsedKill {
  shooter: string;
  weapon: string;
  victim: string;
}

function parseKillEntry(entry: string): ParsedKill | null {
  const open = entry.indexOf('[');
  const close = entry.indexOf(']', open + 1);
  if (open <= 0 || close <= open) return null;
  const shooter = entry.slice(0, open).trim();
  const weapon = entry.slice(open + 1, close).trim();
  const victim = entry.slice(close + 1).trim();
  if (!shooter || !victim) return null;
  return { shooter, weapon, victim };
}

function streakCallout(streak: number): string {
  if (streak >= 5) return 'UNSTOPPABLE!';
  if (streak === 4) return 'RAMPAGE!';
  if (streak === 3) return 'TRIPLE KILL!';
  return 'DOUBLE KILL!';
}

function drawCrownGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const s = size;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-s * 0.62, s * 0.36);
  ctx.lineTo(-s * 0.72, -s * 0.28);
  ctx.lineTo(-s * 0.28, s * 0.02);
  ctx.lineTo(0, -s * 0.52);
  ctx.lineTo(s * 0.28, s * 0.02);
  ctx.lineTo(s * 0.72, -s * 0.28);
  ctx.lineTo(s * 0.62, s * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-s * 0.62, s * 0.44, s * 1.24, s * 0.2);
  ctx.restore();
}

function rankPlayerIds(state: CrossfirePublicView): string[] {
  return [...state.playerOrder].sort((a, b) => {
    const pa = state.players[a];
    const pb = state.players[b];
    const ka = pa?.kills ?? 0;
    const kb = pb?.kills ?? 0;
    if (kb !== ka) return kb - ka;
    const da = pa?.deaths ?? 0;
    const db = pb?.deaths ?? 0;
    if (da !== db) return da - db;
    const sa = pa?.streak ?? 0;
    const sb = pb?.streak ?? 0;
    if (sb !== sa) return sb - sa;
    return state.playerOrder.indexOf(a) - state.playerOrder.indexOf(b);
  });
}

const TacticalMinimapCanvas: React.FC<{
  state: CrossfirePublicView;
  players: Player[];
}> = ({ state, players }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const playersRef = useRef(players);
  const playerMapRef = useRef<Map<string, Player>>(new Map());
  const tracerSeenRef = useRef<Map<string, number>>(new Map());
  const lastFeedRef = useRef({
    len: state.killFeed.length,
    last: state.killFeed[state.killFeed.length - 1] ?? ''
  });
  const killPulsesRef = useRef<
    { x: number; y: number; color: string; start: number }[]
  >([]);
  const prevMapIdRef = useRef(state.mapId);

  stateRef.current = state;
  if (playersRef.current !== players || playerMapRef.current.size === 0) {
    playersRef.current = players;
    const nextMap = new Map<string, Player>();
    for (const pl of players) nextMap.set(pl.id, pl);
    playerMapRef.current = nextMap;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let staticCanvas: HTMLCanvasElement | null = null;
    let staticKey = '';

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      cssW = Math.max(1, Math.round(rect.width));
      cssH = Math.max(1, Math.round(rect.height));
      const rawDpr = window.devicePixelRatio || 1;
      dpr = cssW >= 1100 ? Math.min(rawDpr, 1.35) : Math.min(rawDpr, 1.6);
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      staticKey = '';
    };
    resize();

    const rebuildStatic = (
      map: number[][],
      mapId: string,
      ox: number,
      oy: number,
      board: number,
      cell: number,
      scale: number
    ) => {
      const key = `${mapId}:${cssW}x${cssH}:${dpr}`;
      if (staticKey === key && staticCanvas) return;
      staticKey = key;
      if (!staticCanvas) staticCanvas = document.createElement('canvas');
      staticCanvas.width = Math.max(1, Math.round(cssW * dpr));
      staticCanvas.height = Math.max(1, Math.round(cssH * dpr));
      const sctx = staticCanvas.getContext('2d');
      if (!sctx) return;

      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.fillStyle = '#04060c';
      sctx.fillRect(0, 0, cssW, cssH);

      const halo = sctx.createRadialGradient(
        cssW / 2,
        cssH / 2,
        10,
        cssW / 2,
        cssH / 2,
        Math.max(cssW, cssH) * 0.62
      );
      halo.addColorStop(0, 'rgba(239,68,68,0.12)');
      halo.addColorStop(0.55, 'rgba(56,189,248,0.05)');
      halo.addColorStop(1, 'rgba(4,6,12,0)');
      sctx.fillStyle = halo;
      sctx.fillRect(0, 0, cssW, cssH);

      // Cheap layered border glow instead of shadowBlur = 34.
      sctx.fillStyle = 'rgba(239,68,68,0.12)';
      sctx.fillRect(ox - 5, oy - 5, board + 10, board + 10);
      sctx.fillStyle = '#08101d';
      sctx.fillRect(ox, oy, board, board);

      const floor = sctx.createRadialGradient(
        ox + board / 2,
        oy + board / 2,
        board * 0.04,
        ox + board / 2,
        oy + board / 2,
        board * 0.76
      );
      floor.addColorStop(0, '#13223a');
      floor.addColorStop(0.55, '#0a1424');
      floor.addColorStop(1, FLOOR_COLOR);
      sctx.fillStyle = floor;
      sctx.fillRect(ox, oy, board, board);

      sctx.strokeStyle = 'rgba(56,189,248,0.08)';
      sctx.lineWidth = 1;
      sctx.beginPath();
      for (let i = 0; i <= MAP_SIZE; i++) {
        const gx = ox + i * cell;
        const gy = oy + i * cell;
        sctx.moveTo(gx, oy);
        sctx.lineTo(gx, oy + board);
        sctx.moveTo(ox, gy);
        sctx.lineTo(ox + board, gy);
      }
      sctx.stroke();

      const centerX = ox + board / 2;
      const centerY = oy + board / 2;
      sctx.strokeStyle = 'rgba(239,68,68,0.13)';
      sctx.lineWidth = 1.5;
      sctx.beginPath();
      sctx.arc(centerX, centerY, board * 0.17, 0, TAU);
      sctx.stroke();
      sctx.strokeStyle = 'rgba(56,189,248,0.1)';
      sctx.beginPath();
      sctx.arc(centerX, centerY, board * 0.3, 0, TAU);
      sctx.stroke();

      for (let ty = 0; ty < MAP_SIZE; ty++) {
        const row = map[ty];
        if (!row) continue;
        for (let tx = 0; tx < MAP_SIZE; tx++) {
          const tile = row[tx] ?? 1;
          const cx0 = ox + tx * cell;
          const cy0 = oy + ty * cell;
          if (tile === 1) {
            sctx.fillStyle = (tx + ty) % 2 === 0 ? '#172740' : '#142238';
            sctx.fillRect(cx0 + 0.5, cy0 + 0.5, cell - 1, cell - 1);
            sctx.strokeStyle = 'rgba(96,165,250,0.16)';
            sctx.lineWidth = 1;
            sctx.strokeRect(cx0 + 1.5, cy0 + 1.5, cell - 3, cell - 3);
            sctx.fillStyle = 'rgba(147,197,253,0.1)';
            sctx.fillRect(cx0 + 1.5, cy0 + 1.5, cell - 3, Math.max(1.5, cell * 0.08));
          } else if (tile === 2) {
            sctx.fillStyle = '#3b260c';
            sctx.fillRect(cx0 + 1.5, cy0 + 1.5, cell - 3, cell - 3);
            sctx.fillStyle = '#a16207';
            sctx.fillRect(cx0 + 3, cy0 + 3, cell - 6, cell - 6);
            sctx.strokeStyle = 'rgba(253,230,138,0.35)';
            sctx.lineWidth = Math.max(1, cell * 0.045);
            sctx.strokeRect(cx0 + 3.5, cy0 + 3.5, cell - 7, cell - 7);
            sctx.strokeStyle = 'rgba(66,32,6,0.65)';
            sctx.lineWidth = Math.max(1, cell * 0.05);
            sctx.beginPath();
            sctx.moveTo(cx0 + 4, cy0 + 4);
            sctx.lineTo(cx0 + cell - 4, cy0 + cell - 4);
            sctx.moveTo(cx0 + cell - 4, cy0 + 4);
            sctx.lineTo(cx0 + 4, cy0 + cell - 4);
            sctx.stroke();
          } else if (tile === 3) {
            sctx.fillStyle = 'rgba(45,212,191,0.08)';
            sctx.fillRect(cx0, cy0, cell, cell);
            sctx.strokeStyle = 'rgba(45,212,191,0.36)';
            sctx.lineWidth = 1.2;
            sctx.strokeRect(cx0 + 4, cy0 + 4, cell - 8, cell - 8);
          }
        }
      }

      sctx.strokeStyle = 'rgba(239,68,68,0.42)';
      sctx.lineWidth = 2;
      sctx.strokeRect(ox + 1, oy + 1, board - 2, board - 2);

      const bracket = Math.max(14, 22 * scale);
      const corners: [number, number, number, number][] = [
        [ox, oy, 1, 1],
        [ox + board, oy, -1, 1],
        [ox, oy + board, 1, -1],
        [ox + board, oy + board, -1, -1]
      ];
      sctx.strokeStyle = '#f87171';
      sctx.lineWidth = 3;
      sctx.beginPath();
      for (const [cx0, cy0, dx0, dy0] of corners) {
        sctx.moveTo(cx0 + dx0 * bracket, cy0);
        sctx.lineTo(cx0, cy0);
        sctx.lineTo(cx0, cy0 + dy0 * bracket);
      }
      sctx.stroke();

      sctx.font = `700 ${(9 * scale).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
      sctx.fillStyle = 'rgba(148,197,253,0.55)';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'bottom';
      for (let i = 0; i < MAP_SIZE; i++) {
        sctx.fillText(String.fromCharCode(65 + i), ox + (i + 0.5) * cell, oy - 7);
      }
      sctx.textAlign = 'right';
      sctx.textBaseline = 'middle';
      for (let i = 0; i < MAP_SIZE; i++) {
        sctx.fillText(String(i + 1), ox - 8, oy + (i + 0.5) * cell);
      }
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize);
      ro.observe(wrap);
    } else {
      window.addEventListener('resize', resize);
    }

    const start = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (cssW < 32 || cssH < 32) return;

      const st = stateRef.current;
      const pMap = playerMapRef.current;
      const map = st.map;
      const elapsed = (now - start) / 1000;
      const rankedIds = rankPlayerIds(st);
      const leaderId =
        rankedIds.length > 0 && (st.players[rankedIds[0]]?.kills ?? 0) > 0
          ? rankedIds[0]
          : null;

      const mapChanged = st.mapId !== prevMapIdRef.current;
      if (mapChanged) {
        prevMapIdRef.current = st.mapId;
        killPulsesRef.current = [];
      }

      // Detect fresh kill-feed entries and spawn impact ring pulses on the map.
      const feed = st.killFeed;
      const prevFeed = lastFeedRef.current;
      const freshEntries: string[] = [];
      if (feed.length > prevFeed.len) {
        for (let i = prevFeed.len; i < feed.length; i++) {
          const entry = feed[i];
          if (entry) freshEntries.push(entry);
        }
      } else if (
        feed.length === prevFeed.len &&
        feed.length > 0 &&
        feed[feed.length - 1] !== prevFeed.last &&
        feed.length <= prevFeed.len
      ) {
        const last = feed[feed.length - 1];
        if (last) freshEntries.push(last);
      }
      lastFeedRef.current = {
        len: feed.length,
        last: feed[feed.length - 1] ?? ''
      };
      for (const entry of mapChanged ? [] : freshEntries) {
        const parsed = parseKillEntry(entry);
        if (!parsed) continue;
        for (const [pid, pl] of pMap) {
          if (pl.name !== parsed.victim) continue;
          const vp = st.players[pid];
          if (!vp || !Number.isFinite(vp.x) || !Number.isFinite(vp.y)) continue;
          killPulsesRef.current.push({
            x: vp.x,
            y: vp.y,
            color: vp.color || pl.color || '#f87171',
            start: now
          });
        }
      }
      if (killPulsesRef.current.length > 24) {
        killPulsesRef.current = killPulsesRef.current.slice(-24);
      }

      const margin = Math.max(34, Math.min(52, Math.min(cssW, cssH) * 0.075));
      const board = Math.max(64, Math.min(cssW - margin * 2, cssH - margin * 2));
      const ox = (cssW - board) / 2;
      const oy = (cssH - board) / 2;
      const cell = board / MAP_SIZE;
      const scale = clamp(board / 540, 0.7, 1.75);
      const mx = (wx: number) => ox + clamp(wx, 0, MAP_SIZE) * cell;
      const my = (wy: number) => oy + clamp(wy, 0, MAP_SIZE) * cell;

      rebuildStatic(map, st.mapId || 'courtyard', ox, oy, board, cell, scale);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (staticCanvas) {
        ctx.drawImage(staticCanvas, 0, 0, cssW, cssH);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, board, board);
      ctx.clip();

      const centerX = ox + board / 2;
      const centerY = oy + board / 2;

      // Lightweight rotating radar sweep
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(elapsed * 0.55);
      ctx.fillStyle = 'rgba(239,68,68,0.09)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, board * 0.72, 0, 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Vision cones (raycast clipped wedges — zero per-frame radial gradients)
      for (const id of st.playerOrder) {
        const p = st.players[id];
        if (!p || !p.alive) continue;
        if (![p.x, p.y, p.angle].every(Number.isFinite)) continue;
        const meta = pMap.get(id);
        const color = p.color || meta?.color || '#ef4444';
        const px = p.x;
        const py = p.y;
        const halfFov = 0.56;
        const maxDist = 4.7;
        const rays = 12;

        ctx.beginPath();
        ctx.moveTo(mx(px), my(py));
        for (let r = 0; r <= rays; r++) {
          const a = p.angle - halfFov + (2 * halfFov * r) / rays;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          const ray = castRay(map, px, py, dx, dy, maxDist);
          const dist = clamp(ray.dist, 0.05, maxDist);
          ctx.lineTo(mx(px + dx * dist), my(py + dy * dist));
        }
        ctx.closePath();
        ctx.fillStyle = withAlpha(color, p.streak >= 2 ? 0.22 : 0.14);
        ctx.fill();
      }

      // Animated gunfire tracers
      const seen = tracerSeenRef.current;
      const activeKeys = new Set<string>();
      const TRACER_LIFE = 680;
      for (let i = 0; i < st.tracers.length; i++) {
        const tr = st.tracers[i];
        if (!tr) continue;
        if (![tr.x1, tr.y1, tr.x2, tr.y2].every(Number.isFinite)) continue;
        const key = `${tr.ts}:${tr.x1.toFixed(2)}:${tr.y1.toFixed(2)}:${tr.x2.toFixed(2)}:${tr.y2.toFixed(2)}:${i}`;
        activeKeys.add(key);
        let t0 = seen.get(key);
        if (t0 === undefined) {
          t0 = now;
          seen.set(key, t0);
        }
        const age = now - t0;
        if (age > TRACER_LIFE) continue;
        const fade = 1 - age / TRACER_LIFE;
        const color = tr.color || '#ef4444';
        const x1 = mx(tr.x1);
        const y1 = my(tr.y1);
        const x2 = mx(tr.x2);
        const y2 = my(tr.y2);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        // Layered tracer glow: wide halo -> colored beam -> hot white core.
        ctx.strokeStyle = withAlpha(color, fade * 0.22);
        ctx.lineWidth = Math.max(6, cell * 0.34);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = withAlpha(color, fade * 0.58);
        ctx.lineWidth = Math.max(3.5, cell * 0.15);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${(fade * 0.96).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.3, cell * 0.05);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (age < 150) {
          const fa = 1 - age / 150;
          ctx.fillStyle = withAlpha(color, fa * 0.55);
          ctx.beginPath();
          ctx.arc(x1, y1, cell * (0.24 + (1 - fa) * 0.42), 0, TAU);
          ctx.fill();
          ctx.fillStyle = `rgba(255,251,235,${(fa * 0.9).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x1, y1, cell * (0.1 + (1 - fa) * 0.16), 0, TAU);
          ctx.fill();
        }
        if (age < 260) {
          const ia = 1 - age / 260;
          const ringR = cell * (0.16 + (1 - ia) * 0.5);
          ctx.strokeStyle = `rgba(253,230,138,${(ia * 0.85).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(x2, y2, ringR, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,251,235,${(ia * 0.9).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x2, y2, Math.max(1.5, cell * 0.08), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      // Kill impact pulse rings (subtle expanding shockwave at elimination point).
      const PULSE_LIFE = 760;
      const pulses = killPulsesRef.current;
      if (pulses.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = pulses.length - 1; i >= 0; i--) {
          const pulse = pulses[i];
          if (!pulse) continue;
          const age = now - pulse.start;
          if (age > PULSE_LIFE) {
            pulses.splice(i, 1);
            continue;
          }
          const t = age / PULSE_LIFE;
          const px = mx(pulse.x);
          const py = my(pulse.y);
          const ease = 1 - (1 - t) * (1 - t);
          const ringColor = withAlpha(pulse.color, (1 - t) * 0.85);
          const goldColor = `rgba(253,224,71,${((1 - t) * 0.75).toFixed(3)})`;
          ctx.lineWidth = Math.max(2, 4.5 * (1 - t));
          ctx.strokeStyle = goldColor;
          ctx.beginPath();
          ctx.arc(px, py, cell * (0.3 + ease * 1.75), 0, TAU);
          ctx.stroke();
          if (t < 0.72) {
            const t2 = t / 0.72;
            ctx.lineWidth = Math.max(1.2, 2.5 * (1 - t2));
            ctx.strokeStyle = ringColor;
            ctx.beginPath();
            ctx.arc(px, py, cell * (0.18 + t2 * 1.05), 0, TAU);
            ctx.stroke();
          }
          if (t < 0.28) {
            const flash = 1 - t / 0.28;
            ctx.fillStyle = `rgba(255,251,235,${(flash * 0.75).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, cell * (0.22 + (1 - flash) * 0.35), 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      for (const key of Array.from(seen.keys())) {
        if (!activeKeys.has(key) && now - (seen.get(key) ?? 0) > 4000) seen.delete(key);
      }
      if (seen.size > 240) {
        for (const key of Array.from(seen.keys())) {
          if (!activeKeys.has(key)) seen.delete(key);
        }
      }

      // Players
      for (const id of st.playerOrder) {
        const p = st.players[id];
        if (!p) continue;
        const meta = pMap.get(id);
        const color = p.color || meta?.color || '#ef4444';
        const px = Number.isFinite(p.x) ? clamp(p.x, 0.2, MAP_SIZE - 0.2) : 1.5;
        const py = Number.isFinite(p.y) ? clamp(p.y, 0.2, MAP_SIZE - 0.2) : 1.5;
        const x = mx(px);
        const y = my(py);
        const name = meta?.name ?? id;

        if (!p.alive) {
          ctx.save();
          ctx.globalAlpha = 0.64;
          ctx.strokeStyle = withAlpha(color, 0.75);
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(x, y, cell * 0.32, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
          const xr = cell * 0.15;
          ctx.beginPath();
          ctx.moveTo(x - xr, y - xr);
          ctx.lineTo(x + xr, y + xr);
          ctx.moveTo(x + xr, y - xr);
          ctx.lineTo(x - xr, y + xr);
          ctx.stroke();
          ctx.font = `700 ${(10 * scale).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(203,213,225,0.88)';
          ctx.fillText(`${name} · DOWN`, x, y - cell * 0.42);
          ctx.restore();
          continue;
        }

        const radius = cell * 0.33;
        const pulse = 0.75 + 0.25 * Math.sin(elapsed * 4 + id.length);
        const angle = Number.isFinite(p.angle) ? p.angle : 0;
        const isLeader = id === leaderId;

        // Leader crown aura: layered gold glow + rotating segmented halo.
        if (isLeader) {
          const goldPulse = 0.65 + 0.35 * Math.sin(elapsed * 4.2);
          const auraR = radius + (13 + Math.sin(elapsed * 4.2) * 1.6) * scale;
          ctx.save();
          ctx.fillStyle = `rgba(251,191,36,${(0.12 + 0.08 * goldPulse).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, auraR + 4 * scale, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = `rgba(253,224,71,${(0.3 + 0.2 * goldPulse).toFixed(3)})`;
          ctx.lineWidth = 4.5 * scale;
          ctx.beginPath();
          ctx.arc(x, y, auraR + 2 * scale, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = `rgba(254,240,138,${(0.75 + 0.25 * goldPulse).toFixed(3)})`;
          ctx.lineWidth = 2.2 * scale;
          ctx.lineCap = 'round';
          for (let seg = 0; seg < 3; seg++) {
            const a0 = elapsed * 1.7 + (seg * TAU) / 3;
            ctx.beginPath();
            ctx.arc(x, y, auraR, a0, a0 + 0.72);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Colored glow disc (layered alpha circle instead of shadowBlur).
        ctx.fillStyle = withAlpha(color, p.streak >= 2 || isLeader ? 0.28 : 0.18);
        ctx.beginPath();
        ctx.arc(x, y, radius + 7.5 * scale * pulse, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(2,6,23,0.92)';
        ctx.beginPath();
        ctx.arc(x, y, radius + 3.5 * scale, 0, TAU);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();

        // Avatar
        if (meta?.avatar) {
          ctx.save();
          ctx.font = `${Math.max(10, radius * 1.15).toFixed(1)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(meta.avatar, x, y + 1);
          ctx.restore();
        }

        // Direction pointer
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, cell * 0.09);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + dirX * radius * 0.55, y + dirY * radius * 0.55);
        ctx.lineTo(x + dirX * (radius + cell * 0.25), y + dirY * (radius + cell * 0.25));
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x + dirX * (radius + cell * 0.25), y + dirY * (radius + cell * 0.25), Math.max(1.8, cell * 0.055), 0, TAU);
        ctx.fill();

        // Hot streak ring
        if (p.streak >= 2) {
          ctx.save();
          ctx.strokeStyle = `rgba(251,191,36,${(0.65 + 0.3 * Math.sin(elapsed * 6)).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, radius + 6 * scale + Math.sin(elapsed * 6) * 1.5, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }

        // Crown badge pinned to the leader marker.
        if (isLeader) {
          const crownX = x + radius * 0.82;
          const crownY = y - radius * 0.82;
          const badgeR = Math.max(6.5, 8 * scale);
          ctx.fillStyle = 'rgba(2,6,23,0.92)';
          ctx.beginPath();
          ctx.arc(crownX, crownY, badgeR, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(253,224,71,0.9)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          drawCrownGlyph(ctx, crownX, crownY + 0.4, badgeR * 0.95, '#fde047');
        }

        // Name pill + HP bar above marker
        const labelFont = 11 * scale;
        const pillH = 16 * scale;
        const barW = Math.max(34, cell * 0.95);
        const barH = Math.max(3.5, 4.5 * scale);
        const barY = y - radius - 9 * scale;
        const labelY = barY - pillH - 5 * scale;

        ctx.font = `700 ${labelFont.toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
        const textW = ctx.measureText(name).width + 14 * scale;
        ctx.fillStyle = isLeader ? 'rgba(30,20,4,0.92)' : 'rgba(2,6,23,0.85)';
        roundRectPath(ctx, x - textW / 2, labelY - pillH / 2, textW, pillH, 6 * scale);
        ctx.fill();
        ctx.strokeStyle = isLeader ? 'rgba(253,224,71,0.9)' : withAlpha(color, 0.55);
        ctx.lineWidth = isLeader ? 1.5 : 1;
        ctx.stroke();
        ctx.fillStyle = isLeader ? '#fef9c3' : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, x, labelY + 0.5);
        if (p.streak >= 2) {
          ctx.fillStyle = '#fbbf24';
          ctx.font = `800 ${(labelFont * 0.92).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'left';
          ctx.fillText(`x${p.streak}`, x + textW / 2 + 4 * scale, labelY + 0.5);
        }

        ctx.fillStyle = 'rgba(2,6,23,0.9)';
        roundRectPath(ctx, x - barW / 2 - 1, barY - 1, barW + 2, barH + 2, (barH + 2) / 2);
        ctx.fill();
        const hpPct = clamp(p.hp / 100, 0, 1);
        if (hpPct > 0) {
          ctx.fillStyle = hpFill(p.hp);
          roundRectPath(ctx, x - barW / 2, barY, Math.max(barH, barW * hpPct), barH, barH / 2);
          ctx.fill();
        }
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
};

const Leaderboard: React.FC<{ state: CrossfirePublicView; players: Player[] }> = ({
  state,
  players
}) => {
  const ranked = rankPlayerIds(state);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3 shadow-card">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-400/70 to-transparent" />
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.24em] text-red-300">
          <Trophy className="h-3.5 w-3.5" /> Leaderboard
        </div>
        <div className="rounded-md border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-[0.16em] text-amber-200 tabular-nums">
          FT {state.scoreLimit}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {ranked.map((pid, rank) => {
          const p = state.players[pid];
          if (!p) return null;
          const meta = players.find((pl) => pl.id === pid);
          const color = p.color || meta?.color || '#ef4444';
          const spec = LOADOUTS[p.loadout];
          const hpPct = clamp(p.hp, 0, 100);
          const isLeader = rank === 0 && p.kills > 0;
          return (
            <div
              key={pid}
              className={`relative flex items-center gap-2.5 overflow-hidden rounded-xl border px-2.5 py-1.5 transition-colors ${
                p.alive ? '' : 'opacity-60'
              }`}
              style={{
                borderColor: isLeader ? 'rgba(251,191,36,0.7)' : withAlpha(color, 0.24),
                background: isLeader
                  ? `linear-gradient(90deg, ${withAlpha(color, 0.28)} 0%, rgba(15,23,42,0.94) 52%, rgba(45,31,4,0.92) 100%)`
                  : `linear-gradient(90deg, ${withAlpha(color, 0.11)} 0%, rgba(2,6,23,0.52) 55%)`,
                boxShadow: isLeader
                  ? `0 0 0 1px rgba(251,191,36,0.35), 0 0 22px ${withAlpha(color, 0.32)}`
                  : undefined
              }}
            >
              {isLeader && (
                <span
                  className="pointer-events-none absolute inset-0 animate-pulse"
                  style={{
                    background:
                      'radial-gradient(ellipse at 88% 50%, rgba(251,191,36,0.2), transparent 62%)'
                  }}
                />
              )}
              <span
                className="absolute inset-y-0 left-0 w-1"
                style={{ backgroundColor: color }}
              />
              <span className="relative flex w-5 shrink-0 items-center justify-center">
                {isLeader ? (
                  <Crown
                    className="h-4 w-4 text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]"
                    strokeWidth={2.6}
                  />
                ) : (
                  <span
                    className={`font-mono text-xs font-black tabular-nums ${
                      rank === 1
                        ? 'text-slate-200'
                        : rank === 2
                          ? 'text-orange-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {rank + 1}
                  </span>
                )}
              </span>

              <div
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-base"
                style={{
                  borderColor: withAlpha(color, isLeader ? 0.85 : 0.55),
                  backgroundColor: withAlpha(color, isLeader ? 0.26 : 0.16)
                }}
              >
                {meta?.avatar ?? '🎯'}
              </div>

              <div className="relative min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="truncate font-display text-sm font-bold leading-tight text-white"
                    style={{ textShadow: isLeader ? `0 0 14px ${withAlpha(color, 0.6)}` : undefined }}
                  >
                    {meta?.name ?? pid}
                  </span>
                  {p.streak >= 2 && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-1.5 py-px font-mono text-[9px] font-black text-amber-300 tabular-nums">
                      <Flame className="h-2.5 w-2.5" />
                      {p.streak}
                    </span>
                  )}
                  {isLeader && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/60 bg-amber-400/20 px-1.5 py-px font-mono text-[8px] font-black uppercase tracking-wider text-amber-200">
                      <Crown className="h-2.5 w-2.5" /> Lead
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className="shrink-0 rounded px-1.5 py-px font-mono text-[9px] font-black uppercase tracking-wide"
                    style={{
                      color: spec.accent,
                      backgroundColor: withAlpha(spec.accent, 0.14)
                    }}
                  >
                    {spec.shortName}
                  </span>
                  {p.alive ? (
                    <>
                      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-800/90">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{ width: `${hpPct}%`, backgroundColor: hpFill(hpPct) }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[9px] font-bold text-slate-400 tabular-nums">
                        {hpPct}
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-mono text-[9px] font-black uppercase tracking-wider text-rose-300/90">
                      <Skull className="h-3 w-3" /> Down
                    </span>
                  )}
                </div>
              </div>

              <div className="relative shrink-0 text-right font-mono text-lg font-black leading-none tabular-nums">
                <span style={{ color, textShadow: `0 0 14px ${withAlpha(color, 0.45)}` }}>
                  {p.kills}
                </span>
                <span className="mx-0.5 text-base text-slate-600">/</span>
                <span className="text-base text-slate-400">{p.deaths}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const KillFeedPanel: React.FC<{ state: CrossfirePublicView; players: Player[] }> = ({
  state,
  players
}) => {
  const feed = state.killFeed;
  const entries = feed
    .map((text, idx) => ({ text, idx }))
    .reverse()
    .slice(0, 6);

  const colorForName = (entry: string, name: string): string => {
    for (const pl of players) {
      if (pl.name === name) return pl.color || '#f87171';
    }
    if (entry.startsWith(`${name} [`)) return '#f87171';
    return '#94a3b8';
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/75 p-3 shadow-card">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent" />
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.24em] text-red-300">
          <Swords className="h-3.5 w-3.5" /> Kill Feed
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-black uppercase tracking-[0.2em] text-red-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> Live
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 py-4 text-center">
          <Target className="h-6 w-6 text-slate-700" />
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
            Awaiting first blood
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
          {entries.map(({ text, idx }) => {
            const latest = idx === feed.length - 1;
            const bracketIdx = text.indexOf('[');
            const closeIdx = text.indexOf(']', bracketIdx + 1);
            const shooter = bracketIdx > 0 ? text.slice(0, bracketIdx).trim() : text;
            const weapon =
              bracketIdx >= 0 && closeIdx > bracketIdx ? text.slice(bracketIdx + 1, closeIdx) : '';
            const victim =
              bracketIdx >= 0 && closeIdx > bracketIdx ? text.slice(closeIdx + 1).trim() : '';
            const accent = colorForName(text, shooter);
            const victimColor = victim ? colorForName(text, victim) : '#e2e8f0';
            return (
              <motion.div
                key={`${idx}-${text}`}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: latest ? 1 : 0.7, x: 0 }}
                transition={{ duration: 0.2 }}
                className={`flex shrink-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                  latest
                    ? 'border-red-400/50 bg-red-500/10 text-white'
                    : 'border-slate-800/80 bg-slate-950/45 text-slate-300'
                }`}
              >
                <span
                  className="h-5 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: accent }}
                />
                <Crosshair
                  className={`h-3.5 w-3.5 shrink-0 ${latest ? 'text-red-300' : 'text-slate-500'}`}
                />
                <div className="min-w-0 flex-1 truncate font-mono text-[11px] font-bold">
                  {victim ? (
                    <>
                      <span style={{ color: accent }}>{shooter}</span>
                      <span className="mx-1.5 rounded bg-slate-800/90 px-1.5 py-px text-[9px] font-black tracking-wide text-amber-300">
                        {weapon}
                      </span>
                      <Skull className="mr-0.5 inline h-3 w-3 text-rose-400" />
                      <span style={{ color: victimColor }}>{victim}</span>
                    </>
                  ) : (
                    <span>{text}</span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

type CalloutTone = 'red' | 'gold' | 'cyan';

interface BroadcastCallout {
  id: number;
  title: string;
  sub: string;
  accent: string;
  tone: CalloutTone;
}

const CALLOUT_LIFE_MS = 2350;

const TONE_STYLES: Record<CalloutTone, { text: string; glow: string; back: string }> = {
  red: {
    text: '#fff1f2',
    glow: 'rgba(239,68,68,0.95)',
    back: 'linear-gradient(90deg, transparent, rgba(239,68,68,0.24), transparent)'
  },
  gold: {
    text: '#fef08a',
    glow: 'rgba(251,191,36,0.95)',
    back: 'linear-gradient(90deg, transparent, rgba(251,191,36,0.24), transparent)'
  },
  cyan: {
    text: '#e0f2fe',
    glow: 'rgba(56,189,248,0.95)',
    back: 'linear-gradient(90deg, transparent, rgba(56,189,248,0.24), transparent)'
  }
};

const LiveBroadcast: React.FC<{ state: CrossfirePublicView; players: Player[] }> = ({
  state,
  players
}) => {
  const ranked = rankPlayerIds(state);
  const topId = ranked[0] ?? null;
  const topPlayer = topId ? state.players[topId] : null;
  const topMeta = topId ? players.find((pl) => pl.id === topId) : undefined;
  const topColor = topPlayer?.color || topMeta?.color || '#fbbf24';
  const totalKills = state.playerOrder.reduce(
    (sum, id) => sum + (state.players[id]?.kills ?? 0),
    0
  );
  const aliveCount = state.playerOrder.filter((id) => state.players[id]?.alive).length;

  const [callout, setCallout] = useState<BroadcastCallout | null>(null);
  const calloutIdRef = useRef(0);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);
  const prevMapIdRef = useRef(state.mapId);
  const prevTopIdRef = useRef<string | null>(topId);
  const prevFeedRef = useRef({
    len: state.killFeed.length,
    last: state.killFeed[state.killFeed.length - 1] ?? ''
  });
  const paceRef = useRef({ startAt: Date.now(), startKills: totalKills });

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const now = Date.now();
    const rankedNow = rankPlayerIds(state);
    const topNow = rankedNow[0] ?? null;
    const topKills = topNow ? state.players[topNow]?.kills ?? 0 : 0;
    const total = state.playerOrder.reduce(
      (sum, id) => sum + (state.players[id]?.kills ?? 0),
      0
    );
    const feed = state.killFeed;
    const prevFeed = prevFeedRef.current;

    if (!initializedRef.current) {
      initializedRef.current = true;
      prevMapIdRef.current = state.mapId;
      prevTopIdRef.current = topNow;
      prevFeedRef.current = {
        len: feed.length,
        last: feed[feed.length - 1] ?? ''
      };
      paceRef.current = { startAt: now, startKills: total };
      return;
    }

    const fire = (title: string, sub: string, accent: string, tone: CalloutTone) => {
      calloutIdRef.current += 1;
      setCallout({ id: calloutIdRef.current, title, sub, accent, tone });
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      calloutTimerRef.current = setTimeout(() => {
        setCallout((current) =>
          current && current.id === calloutIdRef.current ? null : current
        );
      }, CALLOUT_LIFE_MS);
    };

    // Map rotation takes priority over everything else in the same tick.
    if (state.mapId !== prevMapIdRef.current) {
      prevMapIdRef.current = state.mapId;
      prevTopIdRef.current = topNow;
      prevFeedRef.current = {
        len: feed.length,
        last: feed[feed.length - 1] ?? ''
      };
      fire(
        'MAP ROTATING!',
        `${(state.mapName || 'NEW ARENA').toUpperCase()} · NEXT ARENA LIVE`,
        '#38bdf8',
        'cyan'
      );
      return;
    }

    const freshEntries: string[] = [];
    if (feed.length > prevFeed.len) {
      for (let i = prevFeed.len; i < feed.length; i++) {
        const entry = feed[i];
        if (entry) freshEntries.push(entry);
      }
    } else if (
      feed.length === prevFeed.len &&
      feed.length > 0 &&
      feed[feed.length - 1] !== prevFeed.last
    ) {
      const last = feed[feed.length - 1];
      if (last) freshEntries.push(last);
    }
    prevFeedRef.current = { len: feed.length, last: feed[feed.length - 1] ?? '' };

    const leaderChanged = topNow !== prevTopIdRef.current && topKills > 0;
    const leaderName = topNow
      ? players.find((pl) => pl.id === topNow)?.name ?? 'New Leader'
      : '';

    if (freshEntries.length > 0) {
      const parsed = parseKillEntry(freshEntries[freshEntries.length - 1] ?? '');
      if (parsed) {
        const shooterMeta = players.find((pl) => pl.name === parsed.shooter);
        const shooterState = shooterMeta ? state.players[shooterMeta.id] : undefined;
        const streak = shooterState?.streak ?? 1;
        const shooterColor = shooterState?.color || shooterMeta?.color || '#ef4444';
        let title = 'ELIMINATED!';
        let tone: CalloutTone = 'red';
        let accent = shooterColor;

        if (total <= 1) {
          title = 'FIRST BLOOD!';
          tone = 'gold';
          accent = '#fbbf24';
        } else if (streak >= 2) {
          title = streakCallout(streak);
          tone = 'gold';
          accent = '#fbbf24';
        }

        const subParts = [`${parsed.shooter} → ${parsed.victim} · ${parsed.weapon}`];
        if (leaderChanged && leaderName) {
          subParts.push(
            title === 'ELIMINATED!' ? `${leaderName} takes the lead` : `New leader: ${leaderName}`
          );
        }
        fire(title, subParts.join('   ·   '), accent, tone);
        prevTopIdRef.current = topNow;
        return;
      }
    }

    if (leaderChanged && leaderName) {
      fire('NEW LEADER!', `${leaderName} · ${topKills} kills`, topColor, 'gold');
    }
    prevTopIdRef.current = topNow;
  }, [state, players, topColor]);

  const elapsedMin = Math.max(0.25, (Date.now() - paceRef.current.startAt) / 60000);
  const sessionKills = Math.max(0, totalKills - paceRef.current.startKills);
  const pace = Math.min(99.9, sessionKills / elapsedMin);
  const scoreLimitSafe = Math.max(1, state.scoreLimit);
  const leaderPct = topPlayer ? clamp((topPlayer.kills / scoreLimitSafe) * 100, 0, 100) : 0;

  return (
    <div className="relative mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col gap-3">
      {/* Broadcast header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-400/60 bg-red-500/15 text-red-300 shadow-[0_0_22px_rgba(239,68,68,0.35)]">
            <Crosshair className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-black uppercase italic leading-none tracking-tight text-white sm:text-3xl">
              Crossfire <span className="text-red-400">Protocol</span>
            </h1>
            <div className="mt-1 font-mono text-[9px] font-bold uppercase tracking-[0.3em] text-cyan-200/70">
              Tactical Broadcast · {state.mapName || 'Courtyard'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-wider">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/45 bg-red-500/10 px-2.5 py-1.5 text-red-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]" />
            Live
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-slate-200 tabular-nums">
            <Users className="h-3.5 w-3.5 text-cyan-300" />
            {aliveCount}/{state.playerOrder.length} Up
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1.5 text-cyan-200 tabular-nums">
            <Activity className="h-3.5 w-3.5" />
            {pace.toFixed(1)} K/Min
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-amber-200 tabular-nums">
            <Trophy className="h-3.5 w-3.5" />
            FT {scoreLimitSafe}
          </span>
        </div>
      </div>

      {/* Score race strip */}
      <div className="flex items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-900/65 px-3 py-1.5">
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[9px] font-black uppercase tracking-[0.22em] text-slate-400">
          <Zap className="h-3 w-3 text-amber-300" /> Score Race
        </span>
        <div className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-950 ring-1 ring-white/5">
          {topPlayer && (
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${leaderPct}%`,
                background: `linear-gradient(90deg, ${withAlpha(topColor, 0.45)}, ${topColor})`,
                boxShadow: `0 0 12px ${withAlpha(topColor, 0.65)}`
              }}
            />
          )}
          {ranked.slice(0, 6).map((pid) => {
            const p = state.players[pid];
            if (!p) return null;
            const c = p.color || players.find((pl) => pl.id === pid)?.color || '#ef4444';
            const pct = clamp((p.kills / scoreLimitSafe) * 100, 0, 100);
            return (
              <span
                key={pid}
                className="absolute top-0 h-full w-0.5 -translate-x-1/2"
                style={{ left: `${pct}%`, backgroundColor: withAlpha(c, 0.95) }}
              />
            );
          })}
        </div>
        <span className="shrink-0 font-mono text-[10px] font-black uppercase tracking-wider tabular-nums">
          {topPlayer ? (
            <>
              <span style={{ color: topColor }}>{topMeta?.name ?? 'Leader'}</span>
              <span className="ml-1.5 text-white">
                {topPlayer.kills}
                <span className="text-slate-600">/</span>
                <span className="text-slate-400">{scoreLimitSafe}</span>
              </span>
            </>
          ) : (
            <span className="text-slate-500">Standby</span>
          )}
        </span>
      </div>

      {/* Main broadcast grid */}
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        {/* Tactical minimap with dedicated broadcast top bar (callout never covers the map) */}
        <div className="relative flex h-[min(64vh,620px)] flex-col overflow-hidden rounded-[2rem] border-2 border-red-500/35 bg-slate-950 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_46px_rgba(239,68,68,0.14)] lg:h-auto">
          <div className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/5 bg-gradient-to-r from-slate-950 via-slate-900/90 to-slate-950 px-4">
            <div className="relative z-10 hidden shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-red-300/90 sm:flex">
              <Radio className="h-3.5 w-3.5" /> {state.mapName || 'Courtyard'} · 16×16
            </div>
            <div className="relative z-10 hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400/35 bg-amber-400/10 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-widest text-amber-200 sm:flex">
              <Crown className="h-3 w-3 text-amber-300" />
              {topMeta?.name ?? 'Standby'}
              {topPlayer ? ` · ${topPlayer.kills}K` : ''}
            </div>

            <AnimatePresence>
              {callout && (
                <motion.div
                  key={callout.id}
                  initial={{ opacity: 0, scale: 0.8, y: 6 }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    scale: [0.8, 1.08, 1, 1.01],
                    y: [6, 0, 0, -5]
                  }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: CALLOUT_LIFE_MS / 1000,
                    times: [0, 0.12, 0.8, 1],
                    ease: 'easeOut'
                  }}
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-2"
                >
                  <div className="relative flex max-w-full flex-col items-center">
                    <span
                      className="pointer-events-none absolute inset-x-[-28px] top-1/2 h-9 -translate-y-1/2 sm:inset-x-[-60px]"
                      style={{ background: TONE_STYLES[callout.tone].back }}
                    />
                    <span
                      className="relative whitespace-nowrap font-display text-xl font-black uppercase italic leading-none tracking-tight sm:text-2xl lg:text-[28px]"
                      style={{
                        color: TONE_STYLES[callout.tone].text,
                        textShadow: `0 0 20px ${TONE_STYLES[callout.tone].glow}, 0 2px 0 rgba(0,0,0,0.7)`
                      }}
                    >
                      {callout.title}
                    </span>
                    <span className="relative mt-0.5 max-w-[70vw] truncate font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-slate-200/85 lg:max-w-[420px]">
                      {callout.sub}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="relative z-0 min-h-0 flex-1">
            <div className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_50%_50%,transparent_55%,rgba(2,6,23,0.55)_100%)]" />
            <TacticalMinimapCanvas state={state} players={players} />

            <div className="pointer-events-none absolute bottom-2.5 left-4 z-20 flex flex-wrap items-center gap-3 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#172740] ring-1 ring-blue-400/40" />
                Wall
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#a16207] ring-1 ring-amber-300/40" />
                Crate
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-teal-500/30 ring-1 ring-teal-300/60" />
                Spawn
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-5 rounded-full bg-gradient-to-r from-red-400 to-transparent" />
                Tracer
              </span>
            </div>
            <div className="pointer-events-none absolute bottom-2.5 right-4 z-20 rounded-md border border-slate-800 bg-slate-950/80 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400 tabular-nums">
              Tick {state.tick}
            </div>
          </div>
        </div>

        {/* Right column: leaderboard + kill feed */}
        <div className="flex min-h-0 flex-col gap-3">
          <Leaderboard state={state} players={players} />
          <KillFeedPanel state={state} players={players} />
        </div>
      </div>
    </div>
  );
};

export const CrossfireProtocolHostView: React.FC<HostGameViewProps<CrossfirePublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  if (state.phase === 'FINISHED') {
    const hasWinners = Boolean(winners && winners.length > 0);
    const finalStandings = rankPlayerIds(state);
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-5 py-8">
        {hasWinners ? (
          <ResultPodium
            winners={winners ?? state.winners ?? []}
            players={players}
            summary={state.lastEventText}
            onReturnToLobby={onExitToLobby}
            isHost
          />
        ) : (
          <div className="flex max-w-xl flex-col items-center rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center shadow-card">
            <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/15 text-red-300 ring-2 ring-red-400/40">
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="font-display text-3xl font-bold text-white">Match Complete</h2>
            <p className="mt-2 text-sm text-slate-300">{state.lastEventText}</p>
            <button
              type="button"
              data-tv-focus
              onClick={onExitToLobby}
              className="tactile-btn mt-6 inline-flex items-center gap-2 rounded-2xl bg-cyan-400 px-6 py-3 font-display text-base font-bold text-slate-950"
            >
              <RotateCcw className="h-4 w-4" /> Back to Lobby
            </button>
          </div>
        )}

        {finalStandings.length > 0 && (
          <div className="flex max-w-4xl flex-wrap items-center justify-center gap-2">
            {finalStandings.map((pid, rank) => {
              const p = state.players[pid];
              if (!p) return null;
              const meta = players.find((pl) => pl.id === pid);
              const color = p.color || meta?.color || '#ef4444';
              const spec = LOADOUTS[p.loadout];
              return (
                <div
                  key={pid}
                  className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-2"
                >
                  <span className="font-mono text-[10px] font-black text-slate-500">
                    #{rank + 1}
                  </span>
                  <span className="text-base">{meta?.avatar ?? '🎯'}</span>
                  <div className="leading-tight">
                    <div className="font-display text-xs font-bold text-white">
                      {meta?.name ?? pid}
                    </div>
                    <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {p.kills}K / {p.deaths}D · {spec.shortName}
                    </div>
                  </div>
                  <span
                    className="ml-1 h-6 w-1 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return <LiveBroadcast state={state} players={players} />;
};

export default CrossfireProtocolHostView;
