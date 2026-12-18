import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Crosshair,
  Flame,
  Radio,
  RotateCcw,
  Shield,
  Skull,
  Swords,
  Target,
  Trophy,
  Users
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
  const tracerSeenRef = useRef<Map<string, number>>(new Map());

  stateRef.current = state;
  playersRef.current = players;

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

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      cssW = Math.max(1, Math.round(rect.width));
      cssH = Math.max(1, Math.round(rect.height));
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
    };
    resize();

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
      const pls = playersRef.current;
      const map = st.map;
      const elapsed = (now - start) / 1000;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#04060c';
      ctx.fillRect(0, 0, cssW, cssH);

      // Soft backdrop glow behind the board
      const halo = ctx.createRadialGradient(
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
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, cssW, cssH);

      const margin = Math.max(34, Math.min(52, Math.min(cssW, cssH) * 0.075));
      const board = Math.max(64, Math.min(cssW - margin * 2, cssH - margin * 2));
      const ox = (cssW - board) / 2;
      const oy = (cssH - board) / 2;
      const cell = board / MAP_SIZE;
      const scale = clamp(board / 540, 0.7, 1.75);
      const mx = (wx: number) => ox + clamp(wx, 0, MAP_SIZE) * cell;
      const my = (wy: number) => oy + clamp(wy, 0, MAP_SIZE) * cell;

      // Board base shadow / plate
      ctx.save();
      ctx.shadowColor = 'rgba(239,68,68,0.28)';
      ctx.shadowBlur = 34;
      ctx.fillStyle = '#08101d';
      ctx.fillRect(ox, oy, board, board);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, board, board);
      ctx.clip();

      // Floor base gradient
      const floor = ctx.createRadialGradient(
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
      ctx.fillStyle = floor;
      ctx.fillRect(ox, oy, board, board);

      // Tactical floor grid
      ctx.strokeStyle = 'rgba(56,189,248,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= MAP_SIZE; i++) {
        const gx = ox + i * cell;
        const gy = oy + i * cell;
        ctx.moveTo(gx, oy);
        ctx.lineTo(gx, oy + board);
        ctx.moveTo(ox, gy);
        ctx.lineTo(ox + board, gy);
      }
      ctx.stroke();

      // Courtyard center rings + crosshair lines
      const centerX = ox + board / 2;
      const centerY = oy + board / 2;
      ctx.strokeStyle = 'rgba(239,68,68,0.13)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(centerX, centerY, board * 0.17, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(56,189,248,0.1)';
      ctx.beginPath();
      ctx.arc(centerX, centerY, board * 0.3, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(centerX - board * 0.36, centerY);
      ctx.lineTo(centerX + board * 0.36, centerY);
      ctx.moveTo(centerX, centerY - board * 0.36);
      ctx.lineTo(centerX, centerY + board * 0.36);
      ctx.stroke();

      // Rotating radar sweep
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(elapsed * 0.55);
      const sweep = ctx.createLinearGradient(0, 0, board * 0.72, 0);
      sweep.addColorStop(0, 'rgba(239,68,68,0.16)');
      sweep.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = sweep;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, board * 0.74, 0, 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Tiles: walls, crates, spawn pads
      for (let ty = 0; ty < MAP_SIZE; ty++) {
        const row = map[ty];
        if (!row) continue;
        for (let tx = 0; tx < MAP_SIZE; tx++) {
          const tile = row[tx] ?? 1;
          const cx0 = ox + tx * cell;
          const cy0 = oy + ty * cell;
          if (tile === 1) {
            ctx.fillStyle = (tx + ty) % 2 === 0 ? '#172740' : '#142238';
            ctx.fillRect(cx0 + 0.5, cy0 + 0.5, cell - 1, cell - 1);
            ctx.strokeStyle = 'rgba(96,165,250,0.16)';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx0 + 1.5, cy0 + 1.5, cell - 3, cell - 3);
            ctx.fillStyle = 'rgba(147,197,253,0.1)';
            ctx.fillRect(cx0 + 1.5, cy0 + 1.5, cell - 3, Math.max(1.5, cell * 0.08));
            if (tx === 0 || ty === 0 || tx === MAP_SIZE - 1 || ty === MAP_SIZE - 1) {
              ctx.strokeStyle = 'rgba(239,68,68,0.22)';
              ctx.strokeRect(cx0 + 1, cy0 + 1, cell - 2, cell - 2);
            }
          } else if (tile === 2) {
            ctx.fillStyle = '#3b260c';
            ctx.fillRect(cx0 + 1.5, cy0 + 1.5, cell - 3, cell - 3);
            ctx.fillStyle = '#a16207';
            ctx.fillRect(cx0 + 3, cy0 + 3, cell - 6, cell - 6);
            ctx.strokeStyle = 'rgba(253,230,138,0.35)';
            ctx.lineWidth = Math.max(1, cell * 0.045);
            ctx.strokeRect(cx0 + 3.5, cy0 + 3.5, cell - 7, cell - 7);
            ctx.strokeStyle = 'rgba(66,32,6,0.65)';
            ctx.lineWidth = Math.max(1, cell * 0.05);
            ctx.beginPath();
            ctx.moveTo(cx0 + 4, cy0 + 4);
            ctx.lineTo(cx0 + cell - 4, cy0 + cell - 4);
            ctx.moveTo(cx0 + cell - 4, cy0 + 4);
            ctx.lineTo(cx0 + 4, cy0 + cell - 4);
            ctx.stroke();
            ctx.fillStyle = 'rgba(254,240,138,0.55)';
            const br = Math.max(1, cell * 0.035);
            const bolts: [number, number][] = [
              [5, 5],
              [cell - 5, 5],
              [5, cell - 5],
              [cell - 5, cell - 5]
            ];
            for (const [bx, by] of bolts) {
              ctx.beginPath();
              ctx.arc(cx0 + bx, cy0 + by, br, 0, TAU);
              ctx.fill();
            }
          } else if (tile === 3) {
            const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2 + (tx + ty) * 0.6);
            ctx.fillStyle = `rgba(45,212,191,${(0.06 + 0.06 * pulse).toFixed(3)})`;
            ctx.fillRect(cx0, cy0, cell, cell);
            ctx.strokeStyle = `rgba(45,212,191,${(0.25 + 0.25 * pulse).toFixed(3)})`;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([Math.max(2, cell * 0.12), Math.max(2, cell * 0.1)]);
            ctx.strokeRect(cx0 + 4, cy0 + 4, cell - 8, cell - 8);
            ctx.setLineDash([]);
            const ccx = cx0 + cell / 2;
            const ccy = cy0 + cell / 2;
            const arm = cell * 0.14;
            ctx.strokeStyle = `rgba(94,234,212,${(0.4 + 0.3 * pulse).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.2, cell * 0.055);
            ctx.beginPath();
            ctx.moveTo(ccx - arm, ccy);
            ctx.lineTo(ccx + arm, ccy);
            ctx.moveTo(ccx, ccy - arm);
            ctx.lineTo(ccx, ccy + arm);
            ctx.stroke();
          }
        }
      }

      // Vision cones (raycast clipped wedges)
      for (const id of st.playerOrder) {
        const p = st.players[id];
        if (!p || !p.alive) continue;
        if (![p.x, p.y, p.angle].every(Number.isFinite)) continue;
        const meta = pls.find((pl) => pl.id === id);
        const color = p.color || meta?.color || '#ef4444';
        const px = p.x;
        const py = p.y;
        const halfFov = 0.56;
        const maxDist = 4.7;
        const rays = 16;

        ctx.save();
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
        const rg = ctx.createRadialGradient(
          mx(px),
          my(py),
          0,
          mx(px),
          my(py),
          maxDist * cell
        );
        rg.addColorStop(0, withAlpha(color, p.streak >= 2 ? 0.36 : 0.25));
        rg.addColorStop(0.55, withAlpha(color, 0.1));
        rg.addColorStop(1, withAlpha(color, 0));
        ctx.fillStyle = rg;
        ctx.fill();
        ctx.restore();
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
        ctx.strokeStyle = withAlpha(color, fade * 0.4);
        ctx.lineWidth = Math.max(4, cell * 0.2);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${(fade * 0.85).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, cell * 0.05);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (age < 150) {
          const fa = 1 - age / 150;
          ctx.fillStyle = withAlpha(color, fa * 0.7);
          ctx.beginPath();
          ctx.arc(x1, y1, cell * (0.22 + (1 - fa) * 0.36), 0, TAU);
          ctx.fill();
        }
        if (age < 220) {
          const ia = 1 - age / 220;
          ctx.fillStyle = `rgba(253,230,138,${(ia * 0.9).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x2, y2, cell * (0.1 + (1 - ia) * 0.22), 0, TAU);
          ctx.fill();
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
        const meta = pls.find((pl) => pl.id === id);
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

        // Colored glow disc
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = (p.streak >= 2 ? 22 : 14) * scale * pulse;
        ctx.fillStyle = 'rgba(2,6,23,0.92)';
        ctx.beginPath();
        ctx.arc(x, y, radius + 3.5 * scale, 0, TAU);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();
        ctx.restore();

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

        // Name pill + HP bar above marker
        const labelFont = 11 * scale;
        const pillH = 16 * scale;
        const barW = Math.max(34, cell * 0.95);
        const barH = Math.max(3.5, 4.5 * scale);
        const barY = y - radius - 9 * scale;
        const labelY = barY - pillH - 5 * scale;

        ctx.font = `700 ${labelFont.toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
        const textW = ctx.measureText(name).width + 14 * scale;
        ctx.fillStyle = 'rgba(2,6,23,0.85)';
        roundRectPath(ctx, x - textW / 2, labelY - pillH / 2, textW, pillH, 6 * scale);
        ctx.fill();
        ctx.strokeStyle = withAlpha(color, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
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

      // Board frame + corner brackets
      ctx.strokeStyle = 'rgba(239,68,68,0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 1, oy + 1, board - 2, board - 2);

      const bracket = Math.max(14, 22 * scale);
      const corners: { x: number; y: number; dx: number; dy: number }[] = [
        { x: ox, y: oy, dx: 1, dy: 1 },
        { x: ox + board, y: oy, dx: -1, dy: 1 },
        { x: ox, y: oy + board, dx: 1, dy: -1 },
        { x: ox + board, y: oy + board, dx: -1, dy: -1 }
      ];
      for (const c of corners) {
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(c.x + c.dx * bracket, c.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(c.x, c.y + c.dy * bracket);
        ctx.stroke();
      }

      // Coordinate labels
      ctx.font = `700 ${(9 * scale).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.fillStyle = 'rgba(148,197,253,0.55)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (let i = 0; i < MAP_SIZE; i++) {
        ctx.fillText(String.fromCharCode(65 + i), ox + (i + 0.5) * cell, oy - 7);
      }
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < MAP_SIZE; i++) {
        ctx.fillText(String(i + 1), ox - 8, oy + (i + 0.5) * cell);
      }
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
    <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-card">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-red-300">
          <Trophy className="h-3.5 w-3.5" /> K/D Leaderboard
        </div>
        <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-500">
          First to {state.scoreLimit}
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
              className={`relative flex items-center gap-2.5 overflow-hidden rounded-2xl border px-2.5 py-2 transition-colors ${
                isLeader
                  ? 'border-amber-400/45 bg-slate-900'
                  : 'border-slate-800 bg-slate-950/50'
              } ${p.alive ? '' : 'opacity-70'}`}
            >
              <span
                className="absolute inset-y-0 left-0 w-1"
                style={{ backgroundColor: color }}
              />
              <span
                className={`w-5 shrink-0 text-center font-mono text-xs font-black ${
                  rank === 0
                    ? 'text-amber-300'
                    : rank === 1
                      ? 'text-slate-200'
                      : rank === 2
                        ? 'text-orange-300'
                        : 'text-slate-500'
                }`}
              >
                {rank + 1}
              </span>

              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-base"
                style={{
                  borderColor: withAlpha(color, 0.55),
                  backgroundColor: withAlpha(color, 0.16)
                }}
              >
                {meta?.avatar ?? '🎯'}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-sm font-bold text-white">
                    {meta?.name ?? pid}
                  </span>
                  {p.streak >= 2 && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-300">
                      <Flame className="h-2.5 w-2.5" />
                      {p.streak}
                    </span>
                  )}
                  {isLeader && (
                    <span className="shrink-0 rounded-full bg-amber-400/15 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-amber-300">
                      LEAD
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wide"
                    style={{
                      color: spec.accent,
                      backgroundColor: withAlpha(spec.accent, 0.14)
                    }}
                  >
                    {spec.shortName}
                  </span>
                  {p.alive ? (
                    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{ width: `${hpPct}%`, backgroundColor: hpFill(hpPct) }}
                      />
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-rose-300/90">
                      <Skull className="h-3 w-3" /> Respawning
                    </span>
                  )}
                  {p.alive && (
                    <span className="shrink-0 font-mono text-[9px] font-bold text-slate-500">
                      {hpPct} HP
                    </span>
                  )}
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div className="font-mono text-sm font-black leading-none text-white">
                  {p.kills}
                  <span className="mx-0.5 text-slate-600">/</span>
                  <span className="text-slate-400">{p.deaths}</span>
                </div>
                <div className="mt-1 font-mono text-[8px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  Kills / Deaths
                </div>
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
    .slice(0, 8);

  const nameColor = (entry: string): string => {
    for (const pl of players) {
      if (entry.startsWith(`${pl.name} [`)) return pl.color || '#f87171';
    }
    return '#f87171';
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-3xl border border-slate-800 bg-slate-900/70 p-3.5 shadow-card">
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-red-300">
          <Swords className="h-3.5 w-3.5" /> Kill Feed
        </div>
        <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500">
          Live Eliminations
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 bg-slate-950/40 py-4 text-center">
          <Target className="h-7 w-7 text-slate-700" />
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
            No eliminations yet
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
          {entries.map(({ text, idx }) => {
            const latest = idx === feed.length - 1;
            const accent = nameColor(text);
            const bracketIdx = text.indexOf('[');
            const closeIdx = text.indexOf(']', bracketIdx + 1);
            const shooter = bracketIdx > 0 ? text.slice(0, bracketIdx).trim() : text;
            const weapon =
              bracketIdx >= 0 && closeIdx > bracketIdx ? text.slice(bracketIdx, closeIdx + 1) : '';
            const victim =
              bracketIdx >= 0 && closeIdx > bracketIdx ? text.slice(closeIdx + 1).trim() : '';
            return (
              <motion.div
                key={`${idx}-${text}`}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: latest ? 1 : 0.78, x: 0 }}
                transition={{ duration: 0.22 }}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                  latest
                    ? 'border-red-400/45 bg-red-500/10 text-white'
                    : 'border-slate-800 bg-slate-950/50 text-slate-300'
                }`}
              >
                <span
                  className="h-6 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: accent }}
                />
                <Crosshair
                  className={`h-3.5 w-3.5 shrink-0 ${latest ? 'text-red-300' : 'text-slate-500'}`}
                />
                <div className="min-w-0 flex-1 truncate">
                  {victim ? (
                    <>
                      <span className="font-bold" style={{ color: accent }}>
                        {shooter}
                      </span>
                      <span className="mx-1.5 rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-300">
                        {weapon}
                      </span>
                      <Skull className="mr-1 inline h-3 w-3 text-rose-400" />
                      <span className="font-semibold text-slate-200">{victim}</span>
                    </>
                  ) : (
                    <span className="font-semibold">{text}</span>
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

  const aliveCount = state.playerOrder.filter((id) => state.players[id]?.alive).length;
  const ranked = rankPlayerIds(state);
  const topId = ranked[0];

  return (
    <div className="mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col gap-4">
      {/* Broadcast header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-red-400/60 bg-red-500/15 text-red-300 shadow-[0_0_22px_rgba(239,68,68,0.35)]">
              <Crosshair className="h-5 w-5" />
            </span>
            <h1 className="truncate font-display text-2xl font-black tracking-wide text-white sm:text-3xl">
              CROSSFIRE PROTOCOL{' '}
              <span className="text-red-400">// TACTICAL BROADCAST</span>
            </h1>
          </div>
          <p className="mt-1.5 truncate text-xs text-cyan-100/75 sm:text-sm">
            {state.lastEventText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest sm:text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]" />
            LIVE
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-slate-300">
            <Users className="h-3.5 w-3.5 text-cyan-300" />
            {aliveCount}/{state.playerOrder.length} ACTIVE
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-amber-200">
            <Trophy className="h-3.5 w-3.5" />
            FIRST TO {state.scoreLimit}
          </span>
        </div>
      </div>

      {/* Main broadcast grid */}
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        {/* Tactical minimap */}
        <div className="relative flex h-[min(62vh,600px)] flex-col overflow-hidden rounded-[2rem] border-2 border-red-500/35 bg-slate-950 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_46px_rgba(239,68,68,0.14)] lg:h-auto">
          <div className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_50%_50%,transparent_55%,rgba(2,6,23,0.55)_100%)]" />
          <div className="relative z-0 min-h-0 flex-1">
            <TacticalMinimapCanvas state={state} players={players} />
          </div>

          <div className="pointer-events-none absolute left-4 top-3 z-20 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-red-300/90">
            <Radio className="h-3.5 w-3.5" /> Tactical Satcom · 16×16 Grid
          </div>
          <div className="pointer-events-none absolute right-4 top-3 z-20 flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-300">
            <Shield className="h-3 w-3 text-cyan-300" />
            {topId ? `${players.find((pl) => pl.id === topId)?.name ?? 'Leader'} leads` : 'Standby'}
          </div>
          <div className="pointer-events-none absolute bottom-3 left-4 z-20 flex flex-wrap items-center gap-3 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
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
          <div className="pointer-events-none absolute bottom-3 right-4 z-20 rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-400">
            Tick {state.tick}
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

export default CrossfireProtocolHostView;
