import React from 'react';
import { ArrowUpCircle, Building2, Dices } from 'lucide-react';
import {
  MONEY_BOARD,
  type MoneyAction,
  type MoneyPrivateView,
  type MoneyPublicView
} from '../../../shared/games/money-game/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const MoneyGameControllerView: React.FC<
  ControllerGameViewProps<MoneyPublicView, MoneyPrivateView, MoneyAction>
> = ({ publicState, privateState, me, players, winners, isVip, dispatch, onReturnToLobby }) => {
  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const pState = privateState.me;
  const myDeeds = Object.entries(publicState.owned)
    .filter(([, prop]) => prop.ownerId === me.id)
    .map(([idx, prop]) => ({ tile: MONEY_BOARD[Number(idx)], level: prop.level }));

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3 sm:p-4">
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-slate-900/90 px-4 py-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase text-emerald-300">Cash</div>
          <div className="truncate font-display text-2xl font-black text-white">
            ${pState?.cash ?? 0}
          </div>
        </div>
        <div className="min-w-0 text-right">
          <div className="font-mono text-[10px] uppercase text-amber-300">Net Worth</div>
          <div className="font-display text-xl font-bold text-amber-200">
            {pState?.bankrupt ? 'BANKRUPT' : `$${publicState.netWorths[me.id] ?? 0}`}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto py-1">
        <div className="flex shrink-0 gap-3">
          <DiceWidget value={publicState.lastRoll?.[0] ?? null} accentColor="#22c55e" size="sm" />
          <DiceWidget value={publicState.lastRoll?.[1] ?? null} accentColor="#22c55e" size="sm" />
        </div>

        {!privateState.isMyTurn ? (
          <p className="text-center font-display text-base font-bold text-slate-300">
            Waiting for your turn…
          </p>
        ) : privateState.canRoll ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('alert');
              dispatch({ type: 'ROLL_DICE' });
            }}
            className="tactile-btn inline-flex touch-manipulation items-center gap-3 rounded-3xl bg-emerald-400 px-10 py-4 font-display text-2xl font-black text-slate-950 shadow-[0_0_24px_rgba(34,197,94,0.45)]"
          >
            <Dices className="h-7 w-7" />
            ROLL DICE
          </button>
        ) : publicState.phase === 'BUY_OR_PASS' ? (
          <div className="w-full max-w-xs space-y-2.5 rounded-3xl border border-amber-400/50 bg-slate-900 p-4 text-center">
            <div className="truncate font-display text-lg font-extrabold text-white">
              {publicState.pendingTile !== null ? MONEY_BOARD[publicState.pendingTile].name : 'Property'}
            </div>
            <div className="font-mono text-xs text-slate-300">
              Price: ${publicState.pendingTile !== null ? MONEY_BOARD[publicState.pendingTile].price : 0} • Rent: $
              {publicState.pendingTile !== null ? MONEY_BOARD[publicState.pendingTile].rent : 0}
            </div>
            <button
              type="button"
              disabled={!privateState.canBuyTile}
              onClick={() => {
                triggerHaptic('alert');
                dispatch({ type: 'BUY_PROPERTY' });
              }}
              className="tactile-btn inline-flex w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3 font-display text-base font-black text-slate-950 disabled:opacity-40"
            >
              <Building2 className="h-5 w-5" />
              Buy Deed
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'SKIP_BUY' });
              }}
              className="tactile-btn w-full touch-manipulation rounded-2xl border border-slate-700 bg-slate-800 py-2.5 font-display text-sm font-bold text-slate-200"
            >
              Pass
            </button>
          </div>
        ) : (
          <div className="w-full max-w-xs space-y-2.5 rounded-3xl border border-emerald-400/50 bg-slate-900 p-4 text-center">
            <div className="truncate font-display text-lg font-extrabold text-white">
              Upgrade {privateState.canUpgradeTile?.tile.name}?
            </div>
            {privateState.canUpgradeTile && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('alert');
                  dispatch({ type: 'UPGRADE_PROPERTY' });
                }}
                className="tactile-btn inline-flex w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3 font-display text-base font-black text-slate-950"
              >
                <ArrowUpCircle className="h-5 w-5" />
                Upgrade ($100 → Lv.{privateState.canUpgradeTile.level + 1})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'END_TURN' });
              }}
              className="tactile-btn w-full touch-manipulation rounded-2xl border border-slate-700 bg-slate-800 py-2.5 font-display text-sm font-bold text-slate-200"
            >
              End Turn
            </button>
          </div>
        )}
      </div>

      {/* Owned Deeds Strip */}
      <div className="flex min-w-0 shrink-0 gap-1.5 overflow-x-auto pb-1">
        {myDeeds.length === 0 ? (
          <span className="w-full text-center font-mono text-[11px] text-slate-400">
            No deeds owned yet
          </span>
        ) : (
          myDeeds.map(({ tile, level }) => (
            <span
              key={tile.index}
              className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[10px] font-bold text-white"
              style={{ borderTopWidth: 4, borderTopColor: tile.color ?? '#94a3b8' }}
            >
              {tile.name} {level > 0 ? `★${level}` : ''}
            </span>
          ))
        )}
      </div>
    </div>
  );
};
