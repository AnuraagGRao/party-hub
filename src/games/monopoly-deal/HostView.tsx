import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Layers,
  ShieldAlert,
  Sparkles,
  Trophy
} from 'lucide-react';
import {
  PROPERTY_COLORS,
  PROPERTY_SETS,
  type MonopolyDealPublicView
} from '../../../shared/games/monopoly-deal/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

export const MonopolyDealHostView: React.FC<
  HostGameViewProps<MonopolyDealPublicView>
> = ({ state, players, winners, alarmAt, onExitToLobby }) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-6">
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

  const getPlayer = (id: string) => players.find((p) => p.id === id);
  const activePlayer = getPlayer(state.currentPlayerId);
  const debtor = state.currentDebt ? getPlayer(state.currentDebt.debtorId) : undefined;
  const creditor = state.currentDebt ? getPlayer(state.currentDebt.creditorId) : undefined;
  const pendingSrc = state.pendingAction
    ? getPlayer(state.pendingAction.sourcePlayerId)
    : undefined;
  const pendingTgt = state.pendingAction
    ? getPlayer(state.pendingAction.targetPlayerId)
    : undefined;

  let turnSubtitle = `${state.playsRemaining} play${state.playsRemaining === 1 ? '' : 's'} remaining`;
  if (state.phase === 'DEBT_DUE' && debtor && state.currentDebt) {
    turnSubtitle = `Debt due: ${debtor.name} owes $${state.currentDebt.amount}M`;
  } else if (state.phase === 'PENDING_ACTION' && pendingTgt) {
    turnSubtitle = `Waiting on ${pendingTgt.name} (Just Say No window)`;
  } else if (state.phase === 'DISCARD' && activePlayer) {
    turnSubtitle = `${activePlayer.name} discarding down to 7 cards`;
  }

  const gridCols =
    state.players.length <= 2
      ? 'grid-cols-1 md:grid-cols-2'
      : state.players.length === 4
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnBanner player={activePlayer} subtitle={turnSubtitle} />

        <div className="flex flex-wrap items-center gap-3">
          <CountdownRing alarmAt={alarmAt} label="Respond" />

          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-emerald-300">
            <Trophy className="h-5 w-5" />
            <span className="font-display text-base font-bold">
              First to {state.setsToWin} Sets
            </span>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
              <Layers className="h-4 w-4 text-cyan-400" />
              <span>Deck: {state.deckCount}</span>
            </div>
            <span className="text-slate-500">|</span>
            <div className="flex items-center gap-2.5 text-sm text-slate-400">
              {state.discardTop && (
                <div className="h-10 w-7 shrink-0 overflow-hidden rounded-md border border-slate-700 bg-slate-950">
                  <img
                    src={
                      state.discardTop.kind === 'money'
                        ? '/cards/monopoly-deal/money.webp'
                        : state.discardTop.kind === 'property'
                        ? state.discardTop.isWild
                          ? '/cards/monopoly-deal/wild.webp'
                          : '/cards/monopoly-deal/property.webp'
                        : state.discardTop.action
                        ? `/cards/monopoly-deal/${state.discardTop.action}.webp`
                        : '/cards/monopoly-deal/property.webp'
                    }
                    alt={state.discardTop.name}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              )}
              <span>
                Discard:{' '}
                <span className="font-semibold text-slate-200">
                  {state.discardTop ? state.discardTop.name : 'Empty'}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Pending Debt / Just Say No Spotlight */}
      <AnimatePresence>
        {state.phase === 'DEBT_DUE' && state.currentDebt && debtor && creditor && (
          <motion.div
            key="debt-callout"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-amber-400/70 bg-amber-500/15 px-6 py-4 shadow-card"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-7 w-7 shrink-0 text-amber-300" />
              <div>
                <div className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                  Payment Required • {state.currentDebt.reason}
                </div>
                <div className="font-display text-2xl font-extrabold text-white">
                  {debtor.avatar} {debtor.name} owes {creditor.avatar} {creditor.name}{' '}
                  <span className="text-emerald-300">${state.currentDebt.amount}M</span>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-amber-300/30 bg-slate-950/70 px-4 py-2 font-mono text-sm font-bold text-amber-200">
              Pay on phone or drop Just Say No!
            </div>
          </motion.div>
        )}

        {state.phase === 'PENDING_ACTION' && state.pendingAction && pendingSrc && pendingTgt && (
          <motion.div
            key="pending-callout"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-rose-400/70 bg-rose-500/15 px-6 py-4 shadow-card"
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-7 w-7 shrink-0 text-rose-300" />
              <div>
                <div className="font-mono text-xs font-bold uppercase tracking-widest text-rose-300">
                  Just Say No Window
                </div>
                <div className="font-display text-2xl font-extrabold text-white">
                  {pendingSrc.avatar} {pendingSrc.name} targets {pendingTgt.avatar}{' '}
                  {pendingTgt.name} with{' '}
                  <span className="text-rose-300">
                    {state.pendingAction.kind === 'sly_deal' ? 'Sly Deal' : 'Deal Breaker'}
                  </span>
                  !
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-rose-300/30 bg-slate-950/70 px-4 py-2 font-mono text-sm font-bold text-rose-200">
              Waiting for {pendingTgt.name}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Player Tables Grid */}
      <div className={`grid min-h-0 flex-1 gap-4 ${gridCols}`}>
        {state.players.map((tbl) => {
          const p = getPlayer(tbl.playerId);
          if (!p) return null;
          const isTurn = tbl.playerId === state.currentPlayerId;
          const isDebtor = state.currentDebt?.debtorId === tbl.playerId;

          return (
            <div
              key={tbl.playerId}
              className={`flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-3xl border bg-slate-900/80 p-5 shadow-card transition-all ${
                isDebtor
                  ? 'border-amber-400 ring-2 ring-amber-400/30'
                  : isTurn
                  ? 'border-emerald-400/80 ring-2 ring-emerald-400/20'
                  : 'border-slate-800'
              }`}
            >
              {/* Player Header + Bank Total + Hand Count */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl"
                    style={{
                      backgroundColor: `${p.color}22`,
                      border: `2px solid ${p.color}`
                    }}
                  >
                    {p.avatar}
                  </div>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-display text-xl font-bold text-white">
                        {p.name}
                      </span>
                      {!p.connected && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          Offline
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{tbl.handCount} cards in hand</span>
                      <span>•</span>
                      <span className="font-semibold text-emerald-300">
                        🏆 {tbl.completeSets.length}/{state.setsToWin} sets
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bank Cash Pill */}
                <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2">
                  <Banknote className="h-5 w-5 text-emerald-400" />
                  <span className="font-mono text-xl font-extrabold text-emerald-300">
                    ${tbl.bankTotal}M
                  </span>
                </div>
              </div>

              {/* Bank Denomination Chips */}
              <div className="flex min-h-[28px] flex-wrap items-center gap-1.5">
                {tbl.bank.length === 0 ? (
                  <span className="text-xs italic text-slate-400">No cash in bank</span>
                ) : (
                  tbl.bank.map((c) => (
                    <span
                      key={c.id}
                      className="rounded-lg border border-emerald-500/30 bg-slate-950 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300"
                    >
                      ${c.value}M
                    </span>
                  ))
                )}
              </div>

              {/* Property Sets Grid */}
              <div className="grid min-w-0 grid-cols-3 gap-2">
                {PROPERTY_COLORS.map((color) => {
                  const meta = PROPERTY_SETS[color];
                  const cards = tbl.properties[color] ?? [];
                  const isComplete = cards.length >= meta.setSize;

                  return (
                    <div
                      key={color}
                      className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-2.5 transition-all ${
                        isComplete
                          ? 'bg-slate-950 shadow-neon'
                          : cards.length > 0
                          ? 'border-slate-700 bg-slate-950/85'
                          : 'border-slate-800/70 bg-slate-950/40 opacity-55'
                      }`}
                      style={{
                        borderColor: isComplete
                          ? meta.hex
                          : cards.length > 0
                          ? `${meta.hex}88`
                          : undefined
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.hex }}
                        />
                        <span className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-300">
                          {meta.label}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-400">
                          {cards.length}/{meta.setSize}
                        </span>
                      </div>

                      <div className="mt-1.5 space-y-1">
                        {cards.length === 0 ? (
                          <div className="text-[11px] text-slate-400">—</div>
                        ) : (
                          cards.map((card) => (
                            <div
                              key={card.id}
                              className="truncate rounded-md px-1.5 py-0.5 text-xs font-semibold text-white"
                              style={{ backgroundColor: `${meta.hex}33` }}
                            >
                              {card.isWild ? '★ Wild' : card.name}
                            </div>
                          ))
                        )}
                      </div>

                      {isComplete && (
                        <div
                          className="mt-1.5 flex items-center justify-center gap-1 rounded-md py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950"
                          style={{ backgroundColor: meta.hex }}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Set
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Central Action Log */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 px-5 py-3.5 shadow-card">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Sparkles className="h-5 w-5 shrink-0 text-emerald-400" />
            <span className="min-w-0 break-words font-display text-lg font-bold text-white">
              {state.lastEventText}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {state.actionLog.slice(1, 4).map((entry, i) => (
              <span
                key={`${i}-${entry}`}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-400"
              >
                {entry}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
