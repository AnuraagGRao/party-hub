import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Ban,
  Flame,
  Layers,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles
} from 'lucide-react';
import {
  UNO_COLOR_META,
  type UnoCard,
  type UnoPublicView
} from '../../../shared/games/uno/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function getUnoSpecialArtUrl(card: UnoCard): string | null {
  switch (card.value) {
    case 'skip':
      return '/cards/uno/skip.webp';
    case 'reverse':
      return '/cards/uno/reverse.webp';
    case 'draw2':
      return '/cards/uno/draw2.webp';
    case 'wild':
      return '/cards/uno/wild.webp';
    case 'wild4':
      return '/cards/uno/wild4.webp';
    default:
      return null;
  }
}

function cardDisplayValue(card: UnoCard): string {
  switch (card.value) {
    case 'skip':
      return 'SKIP';
    case 'reverse':
      return 'REV';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'WILD';
    case 'wild4':
      return '+4';
    default:
      return card.value;
  }
}

function renderCardCenter(card: UnoCard) {
  switch (card.value) {
    case 'skip':
      return <Ban className="h-14 w-14 stroke-[2.5]" />;
    case 'reverse':
      return <RefreshCw className="h-14 w-14 stroke-[2.5]" />;
    case 'draw2':
      return <span className="font-display text-5xl font-black tracking-tight">+2</span>;
    case 'wild':
      return <Sparkles className="h-14 w-14 stroke-[2.5]" />;
    case 'wild4':
      return <span className="font-display text-5xl font-black tracking-tight">+4</span>;
    default:
      return <span className="font-display text-6xl font-black tracking-tight">{card.value}</span>;
  }
}

export const UnoHostView: React.FC<HostGameViewProps<UnoPublicView>> = ({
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
  const activeColorMeta = UNO_COLOR_META[state.activeColor];
  const topCardColorHex =
    state.topCard.color === 'wild'
      ? activeColorMeta.hex
      : UNO_COLOR_META[state.topCard.color].hex;
  const pip = cardDisplayValue(state.topCard);

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-4">
      {/* Top Turn Banner + Active Status */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {/* Direction Pill */}
          <div className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5 text-sm font-semibold text-slate-200 shadow-card">
            {state.direction === 1 ? (
              <RotateCw className="h-5 w-5 text-cyan-400" />
            ) : (
              <RotateCcw className="h-5 w-5 text-rose-400" />
            )}
            <span>{state.direction === 1 ? 'Clockwise' : 'Counter-Clockwise'}</span>
          </div>

          {/* Active Color Pill */}
          <div
            className="flex items-center gap-2.5 rounded-2xl border bg-slate-900/90 px-4 py-2.5 shadow-card"
            style={{
              borderColor: `${activeColorMeta.hex}88`
            }}
          >
            <span
              className="h-4 w-4 rounded-full"
              style={{ backgroundColor: activeColorMeta.hex }}
            />
            <span className="font-display text-sm font-bold uppercase tracking-wider text-white">
              {activeColorMeta.label}
            </span>
          </div>
        </div>
      </div>

      {/* Main Arena: Player Ring + Center Table */}
      <div className="relative flex min-h-[420px] flex-1 items-center justify-center overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/60 p-4 shadow-card">
        {/* Center Draw Stack + Top Discard Card */}
        <div className="relative z-10 flex items-center gap-8">
          {/* Draw Pile */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative flex h-44 w-32 flex-col items-center justify-center rounded-3xl border-2 border-slate-700 bg-slate-950 shadow-card">
              <div className="absolute inset-2 rounded-2xl border border-slate-800 bg-slate-950" />
              <Layers className="relative z-10 h-9 w-9 text-slate-400" />
              <span className="relative z-10 mt-2 font-mono text-xl font-extrabold text-white">
                {state.drawPileCount}
              </span>
              <span className="relative z-10 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Draw Deck
              </span>
            </div>
          </div>

          {/* Pending +2 Stack Alert */}
          {state.pendingDrawCount > 0 && (
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center rounded-2xl border-2 border-rose-400 bg-rose-500/20 px-4 py-2 text-center"
            >
              <Flame className="h-6 w-6 text-rose-400" />
              <span className="font-display text-2xl font-black text-white">
                +{state.pendingDrawCount}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-rose-200">
                Stack
              </span>
            </motion.div>
          )}

          {/* Top Discard Card */}
          <AnimatePresence mode="popLayout">
            <motion.div
              key={state.topCard.id}
              initial={{ scale: 0.78, rotate: -10, opacity: 0, y: -18 }}
              animate={{ scale: 1, rotate: 3, opacity: 1, y: 0 }}
              exit={{ scale: 0.88, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 22 }}
              className="relative flex h-48 w-36 flex-col items-center justify-between overflow-hidden rounded-3xl border-[3px] bg-slate-950 p-3.5 text-white"
              style={{
                borderColor: topCardColorHex
              }}
            >
              {getUnoSpecialArtUrl(state.topCard) ? (
                <img
                  src={getUnoSpecialArtUrl(state.topCard)!}
                  alt={cardDisplayValue(state.topCard)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-75"
                />
              ) : (
                state.topCard.color === 'wild' && (
                  <div
                    className="pointer-events-none absolute inset-0 opacity-20"
                    style={{
                      background:
                        'conic-gradient(from 45deg, #f43f5e, #fbbf24, #34d399, #22d3ee, #f43f5e)'
                    }}
                  />
                )
              )}
              {getUnoSpecialArtUrl(state.topCard) && (
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/85" />
              )}
              <div className="relative z-10 flex w-full items-center justify-between">
                <span
                  className="font-mono text-sm font-black drop-shadow"
                  style={{ color: topCardColorHex }}
                >
                  {pip}
                </span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: activeColorMeta.hex }}
                />
              </div>

              <div
                className="relative z-10 flex items-center justify-center"
                style={{ color: topCardColorHex }}
              >
                {getUnoSpecialArtUrl(state.topCard) ? null : renderCardCenter(state.topCard)}
              </div>

              <div className="relative z-10 flex w-full items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  {activeColorMeta.label}
                </span>
                <span
                  className="font-mono text-sm font-black"
                  style={{ color: topCardColorHex }}
                >
                  {pip}
                </span>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Radial Player Ring (Desktop/TV) */}
        <div className="pointer-events-none absolute inset-0 hidden md:block">
          {state.playerOrder.map((pid, idx) => {
            const p = players.find((pl) => pl.id === pid);
            if (!p) return null;
            const total = state.playerOrder.length;
            const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
            const rx = 40;
            const ry = 38;
            const left = `${50 + Math.cos(angle) * rx}%`;
            const top = `${50 + Math.sin(angle) * ry}%`;
            const count = state.cardCounts[pid] ?? 0;
            const isTurn = pid === state.currentPlayerId;
            const hasUno = state.unoCalledIds.includes(pid) && count === 1;
            const isVulnerable = state.unoVulnerableId === pid && count === 1;

            return (
              <div
                key={pid}
                style={{ left, top, transform: 'translate(-50%, -50%)' }}
                className="absolute z-20"
              >
                <div
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                    isTurn
                      ? 'scale-105 bg-slate-900/95 shadow-neon'
                      : 'border-slate-800 bg-slate-950/85'
                  }`}
                  style={{
                    borderColor: isTurn ? p.color : undefined
                  }}
                >
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                    style={{
                      backgroundColor: `${p.color}22`,
                      border: `2px solid ${p.color}`
                    }}
                  >
                    {p.avatar}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-[100px] truncate font-display text-sm font-bold text-white">
                        {p.name}
                      </span>
                      {hasUno && (
                        <span className="rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-white">
                          UNO!
                        </span>
                      )}
                      {isVulnerable && (
                        <span className="rounded-md bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950">
                          CATCH!
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                      <span className="font-mono text-sm font-extrabold text-white">
                        {count}
                      </span>
                      <span className="text-slate-400">
                        {count === 1 ? 'card' : 'cards'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Player Strip for Small Screens */}
      <div className="grid grid-cols-2 gap-2.5 md:hidden">
        {state.playerOrder.map((pid) => {
          const p = players.find((pl) => pl.id === pid);
          if (!p) return null;
          const count = state.cardCounts[pid] ?? 0;
          const isTurn = pid === state.currentPlayerId;
          const hasUno = state.unoCalledIds.includes(pid) && count === 1;
          const isVulnerable = state.unoVulnerableId === pid && count === 1;
          return (
            <div
              key={pid}
              className="flex items-center justify-between rounded-2xl border bg-slate-900/90 px-3 py-2"
              style={{ borderColor: isTurn ? p.color : '#1e293b' }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-xl">{p.avatar}</span>
                <span className="truncate font-display text-sm font-bold text-white">
                  {p.name}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {hasUno && (
                  <span className="rounded bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                    UNO!
                  </span>
                )}
                {isVulnerable && (
                  <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                    CATCH!
                  </span>
                )}
                <span className="font-mono text-sm font-extrabold text-slate-200">
                  {count}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
