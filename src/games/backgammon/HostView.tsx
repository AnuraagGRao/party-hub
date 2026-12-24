import React from 'react';
import type { BgPublicView } from '../../../shared/games/backgammon/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function CheckerStack({
  count,
  color,
  align
}: {
  count: number;
  color: 'w' | 'b';
  align: 'top' | 'bottom';
}) {
  if (count === 0) return null;
  const visible = Math.min(count, 5);
  return (
    <div
      className={`flex h-full w-full flex-col items-center gap-0.5 py-1.5 ${
        align === 'top' ? 'justify-start' : 'justify-end'
      }`}
    >
      {Array.from({ length: visible }).map((_, i) => (
        <div
          key={i}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 shadow-[0_3px_6px_rgba(0,0,0,0.65)] ${
            color === 'w'
              ? 'border-stone-400 bg-gradient-to-br from-amber-50 to-stone-300 text-stone-900'
              : 'border-slate-500 bg-gradient-to-br from-slate-700 to-slate-950 text-slate-100'
          }`}
        >
          {i === (align === 'top' ? visible - 1 : 0) && count > 5 && (
            <span className="font-mono text-[10px] font-black">{count}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function PointColumn({
  idx,
  val,
  isTop,
  isFrom,
  isTo
}: {
  idx: number;
  val: number;
  isTop: boolean;
  isFrom: boolean;
  isTo: boolean;
}) {
  const isLightTri = idx % 2 === 0;
  const fill = isLightTri ? '#d6c3a3' : '#5b2b20';
  const count = Math.abs(val);
  const color: 'w' | 'b' = val > 0 ? 'w' : 'b';

  return (
    <div
      className={`relative flex h-full flex-1 flex-col items-center overflow-hidden ${
        isTo ? 'bg-amber-400/20' : isFrom ? 'bg-cyan-400/15' : ''
      }`}
    >
      <svg
        viewBox="0 0 100 220"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <polygon
          points={isTop ? '4,0 96,0 50,205' : '4,220 96,220 50,15'}
          fill={fill}
          fillOpacity="0.92"
        />
      </svg>
      <span
        className={`relative z-10 font-mono text-[9px] font-bold text-amber-100/70 ${
          isTop ? 'pt-0.5' : 'order-2 pb-0.5'
        }`}
      >
        {idx + 1}
      </span>
      <div className={`relative z-10 flex-1 w-full ${isTop ? '' : 'order-1'}`}>
        <CheckerStack count={count} color={color} align={isTop ? 'top' : 'bottom'} />
      </div>
    </div>
  );
}

export const BackgammonHostView: React.FC<HostGameViewProps<BgPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-8">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);
  const whitePlayer = players.find((p) => p.id === state.playerIds[0]);
  const blackPlayer = players.find((p) => p.id === state.playerIds[1]);

  const topLeft = [12, 13, 14, 15, 16, 17];
  const topRight = [18, 19, 20, 21, 22, 23];
  const botLeft = [11, 10, 9, 8, 7, 6];
  const botRight = [5, 4, 3, 2, 1, 0];

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-5 lg:grid-cols-12">
      {/* Main Walnut Backgammon Board */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-9">
        <div className="relative aspect-[16/10] w-full max-w-[min(900px,110vh)] overflow-hidden rounded-[2rem] border-4 border-amber-800/80 bg-slate-950 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.82)]">
          <img
            src="/boards/codenames-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60"
          />
          <div className="relative grid h-full min-h-0 min-w-0 grid-cols-[1fr_54px_1fr_72px] gap-2 overflow-hidden rounded-2xl border-2 border-amber-950/90 bg-slate-950/55 p-2">
            {/* Left Half */}
            <div className="flex min-h-0 min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-xl bg-emerald-950/55 p-1">
              <div className="flex flex-1 gap-0.5">
                {topLeft.map((idx) => (
                  <PointColumn
                    key={idx}
                    idx={idx}
                    val={state.points[idx]}
                    isTop
                    isFrom={state.lastMove?.from === idx}
                    isTo={state.lastMove?.to === idx}
                  />
                ))}
              </div>
              <div className="flex flex-1 gap-0.5">
                {botLeft.map((idx) => (
                  <PointColumn
                    key={idx}
                    idx={idx}
                    val={state.points[idx]}
                    isTop={false}
                    isFrom={state.lastMove?.from === idx}
                    isTo={state.lastMove?.to === idx}
                  />
                ))}
              </div>
            </div>

            {/* Center Bar */}
            <div className="flex min-h-0 min-w-0 flex-col items-center justify-between overflow-hidden rounded-xl border border-amber-900/70 bg-[#2b1a12]/90 py-3">
              <div className="flex flex-col items-center gap-1">
                <span className="font-mono text-[9px] font-bold uppercase text-amber-200/80">BAR</span>
                {state.bar.b > 0 && (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-500 bg-slate-900 font-mono text-xs font-bold text-white">
                    {state.bar.b}
                  </div>
                )}
              </div>
              <div className="flex flex-col items-center gap-1">
                {state.bar.w > 0 && (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-stone-400 bg-amber-50 font-mono text-xs font-bold text-stone-900">
                    {state.bar.w}
                  </div>
                )}
                <span className="font-mono text-[9px] font-bold uppercase text-amber-200/80">BAR</span>
              </div>
            </div>

            {/* Right Half (White home bottom, Black home top) */}
            <div className="flex min-h-0 min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-xl bg-emerald-950/55 p-1">
              <div className="flex flex-1 gap-0.5">
                {topRight.map((idx) => (
                  <PointColumn
                    key={idx}
                    idx={idx}
                    val={state.points[idx]}
                    isTop
                    isFrom={state.lastMove?.from === idx}
                    isTo={state.lastMove?.to === idx}
                  />
                ))}
              </div>
              <div className="flex flex-1 gap-0.5">
                {botRight.map((idx) => (
                  <PointColumn
                    key={idx}
                    idx={idx}
                    val={state.points[idx]}
                    isTop={false}
                    isFrom={state.lastMove?.from === idx}
                    isTo={state.lastMove?.to === idx}
                  />
                ))}
              </div>
            </div>

            {/* Borne-Off Tray */}
            <div className="flex min-h-0 min-w-0 flex-col justify-between gap-2 overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-900/85 p-1 text-center">
                <span className="font-mono text-[9px] font-bold uppercase text-slate-300">OFF</span>
                <span className="font-display text-2xl font-black text-slate-200">{state.borneOff.b}</span>
                <span className="font-mono text-[9px] text-slate-400">/15</span>
              </div>
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-xl border border-amber-700/60 bg-slate-900/85 p-1 text-center">
                <span className="font-mono text-[9px] font-bold uppercase text-amber-300/80">OFF</span>
                <span className="font-display text-2xl font-black text-amber-100">{state.borneOff.w}</span>
                <span className="font-mono text-[9px] text-slate-400">/15</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:col-span-3">
        <TurnBanner
          player={currentPlayer}
          subtitle={`${state.turn === 'w' ? 'Ivory (→1)' : 'Obsidian (→24)'} • ${state.phase}`}
        />

        <div className="flex shrink-0 flex-col items-center gap-3 rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-card">
          <div className="flex shrink-0 gap-3">
            <DiceWidget value={state.dice[0] ?? null} accentColor="#fbbf24" size="sm" />
            <DiceWidget value={state.dice[1] ?? null} accentColor="#fbbf24" size="sm" />
          </div>
          {state.remainingDice.length > 0 && (
            <div className="font-mono text-xs text-amber-200">
              Left: [{state.remainingDice.join(', ')}]
            </div>
          )}
          <div className="min-w-0 max-w-full break-words text-center text-xs text-slate-300">{state.lastEventText}</div>
        </div>

        <div className="min-h-0 min-w-0 space-y-2.5 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
          {[
            { p: whitePlayer, label: 'Ivory (24→1)', off: state.borneOff.w, bar: state.bar.w, swatch: 'bg-amber-50' },
            { p: blackPlayer, label: 'Obsidian (1→24)', off: state.borneOff.b, bar: state.bar.b, swatch: 'bg-slate-800 border border-slate-500' }
          ].map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${s.swatch}`} />
                <span className="truncate font-semibold text-white">{s.p?.name ?? s.label}</span>
              </div>
              <span className="shrink-0 font-mono text-slate-300">
                {s.off}/15{s.bar > 0 ? ` • ${s.bar} bar` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
