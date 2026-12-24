import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Check,
  Crosshair,
  Flame,
  Radar,
  RotateCw,
  Shield,
  Shuffle,
  Trash2,
  Waves
} from 'lucide-react';
import {
  GRID_SIZE,
  SHIPS,
  type BattleshipAction,
  type BattleshipPrivateView,
  type BattleshipPublicView,
  type Orientation,
  type ShipId
} from '../../../shared/games/battleship/types.ts';
import { computeShipCells } from '../../../shared/games/battleship/engine.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const BattleshipControllerView: React.FC<
  ControllerGameViewProps<
    BattleshipPublicView,
    BattleshipPrivateView,
    BattleshipAction
  >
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
  const [selectedShipId, setSelectedShipId] = useState<ShipId>('carrier');
  const [orientation, setOrientation] = useState<Orientation>('H');
  const [placementHint, setPlacementHint] = useState<string | null>(null);
  const [battleTab, setBattleTab] = useState<'TARGET' | 'FLEET'>('TARGET');

  const wasBattleTurnRef = useRef(false);

  useEffect(() => {
    const isBattleTurn =
      publicState?.phase === 'BATTLE' && Boolean(privateState?.isMyTurn);
    if (isBattleTurn && !wasBattleTurnRef.current) {
      triggerHaptic('turn');
      setBattleTab('TARGET');
    }
    wasBattleTurnRef.current = isBattleTurn;
  }, [publicState?.phase, privateState?.isMyTurn]);

  useEffect(() => {
    if (winners && winners.includes(me.id)) {
      triggerHaptic('win');
    }
  }, [winners, me.id]);

  const placedIds = useMemo(
    () => new Set((privateState?.myShips ?? []).map((s) => s.id)),
    [privateState?.myShips]
  );

  // Auto-advance selected ship if current one was just placed
  useEffect(() => {
    if (placedIds.has(selectedShipId)) {
      const nextUnplaced = SHIPS.find((s) => !placedIds.has(s.id));
      if (nextUnplaced) {
        setSelectedShipId(nextUnplaced.id);
      }
    }
  }, [placedIds, selectedShipId]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const opponent = players.find((p) => p.id === privateState.opponentId);

  // ========================
  // SETUP PHASE
  // ========================
  if (publicState.phase === 'SETUP') {
    const allPlaced = privateState.myShips.length === SHIPS.length;
    const selectedSpec =
      SHIPS.find((s) => s.id === selectedShipId) ?? SHIPS[0];

    const handleSetupCellTap = (row: number, col: number) => {
      if (privateState.myReady) return;
      setPlacementHint(null);

      // If all ships are placed and user taps an existing ship cell, select it for repositioning
      const tappedExisting = privateState.myShips.find((s) =>
        s.cells.some(([r, c]) => r === row && c === col)
      );
      if (allPlaced && tappedExisting && tappedExisting.id !== selectedShipId) {
        triggerHaptic('tap');
        setSelectedShipId(tappedExisting.id);
        setPlacementHint(
          `Selected ${tappedExisting.name} — tap a cell to move it.`
        );
        return;
      }

      const cells = computeShipCells(
        row,
        col,
        selectedSpec.length,
        orientation
      );
      if (!cells) {
        triggerHaptic('alert');
        setPlacementHint(
          `${selectedSpec.name} (${selectedSpec.length}) goes off-grid! Try rotating or moving left/up.`
        );
        return;
      }

      const occupiedByOther = new Set(
        privateState.myShips
          .filter((s) => s.id !== selectedSpec.id)
          .flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`))
      );
      if (cells.some(([r, c]) => occupiedByOther.has(`${r},${c}`))) {
        triggerHaptic('alert');
        setPlacementHint('Overlaps another ship! Choose clear water.');
        return;
      }

      triggerHaptic('tap');
      dispatch({
        type: 'PLACE_SHIP',
        shipId: selectedSpec.id,
        row,
        col,
        orientation
      });
    };

    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-3 landscape:grid landscape:grid-cols-2 landscape:items-center landscape:gap-x-3 landscape:gap-y-2">
        {/* Header */}
        <div
          className="shrink-0 rounded-2xl border px-4 py-3 text-center landscape:col-span-2 landscape:px-3 landscape:py-2"
          style={{
            borderColor: privateState.myReady ? '#34d39988' : '#38bdf866',
            backgroundColor: privateState.myReady
              ? 'rgba(16, 185, 129, 0.12)'
              : 'rgba(15, 23, 42, 0.85)'
          }}
        >
          <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
            {privateState.myReady
              ? 'Fleet Locked In'
              : `Deploy Fleet (${privateState.myShips.length}/5)`}
          </div>
          <p className="mt-0.5 text-xs text-slate-300">
            {privateState.myReady
              ? `Waiting for ${opponent?.name ?? 'opponent'} to finish deploying...`
              : placementHint ??
                `Tap grid to place ${selectedSpec.name} (${selectedSpec.length})`}
          </p>
        </div>

        {/* Ship Selector Pills */}
        {!privateState.myReady && (
          <div className="flex min-w-0 flex-wrap justify-center gap-1.5 landscape:col-start-1 landscape:row-start-2 landscape:self-end">
            {SHIPS.map((ship) => {
              const isPlaced = placedIds.has(ship.id);
              const isSelected = selectedShipId === ship.id;
              return (
                <button
                  key={ship.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setSelectedShipId(ship.id);
                    setPlacementHint(null);
                  }}
                  className={`touch-manipulation flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                    isSelected
                      ? 'border-sky-400 bg-sky-400/20 text-white'
                      : isPlaced
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  {isPlaced && <Check className="h-3.5 w-3.5" />}
                  <span>{ship.name}</span>
                  <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px]">
                    {ship.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Controls: Rotate, Auto-Place, Clear */}
        {!privateState.myReady && (
          <div className="grid min-w-0 grid-cols-3 gap-2 landscape:col-start-1 landscape:row-start-3 landscape:self-start">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setOrientation((prev) => (prev === 'H' ? 'V' : 'H'));
                setPlacementHint(null);
              }}
              className="tactile-btn touch-manipulation flex min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-800 py-3 text-xs font-bold text-white landscape:py-2"
            >
              <RotateCw className="h-4 w-4 text-sky-400" />
              {orientation === 'H' ? 'Horiz →' : 'Vert ↓'}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setPlacementHint(null);
                dispatch({ type: 'AUTO_PLACE' });
              }}
              className="tactile-btn touch-manipulation flex min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-sky-400/50 bg-sky-500/20 py-3 text-xs font-bold text-sky-200 landscape:py-2"
            >
              <Shuffle className="h-4 w-4 text-sky-300" />
              Auto-Place
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setPlacementHint(null);
                dispatch({ type: 'CLEAR_FLEET' });
              }}
              className="tactile-btn touch-manipulation flex min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-900 py-3 text-xs font-bold text-slate-300 landscape:py-2"
            >
              <Trash2 className="h-4 w-4 text-rose-400" />
              Clear
            </button>
          </div>
        )}

        {/* 10x10 Placement Grid */}
        <div className="mx-auto w-full min-w-0 max-w-[360px] landscape:col-start-2 landscape:row-start-2 landscape:row-span-2 landscape:max-w-[220px]">
          <div className="mb-1 grid grid-cols-[20px_repeat(10,1fr)] gap-1 text-center text-[10px] font-bold text-slate-400">
            <div />
            {COL_LABELS.map((c) => (
              <div key={c}>{c}</div>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            {Array.from({ length: GRID_SIZE }, (_, r) => (
              <div
                key={r}
                className="grid grid-cols-[20px_repeat(10,1fr)] items-center gap-1"
              >
                <div className="pr-1 text-right text-[10px] font-bold text-slate-400">
                  {r + 1}
                </div>
                {Array.from({ length: GRID_SIZE }, (_, c) => {
                  const ship = privateState.myShips.find((s) =>
                    s.cells.some(([sr, sc]) => sr === r && sc === c)
                  );
                  const isSelectedShip = ship?.id === selectedShipId;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      disabled={privateState.myReady}
                      onClick={() => handleSetupCellTap(r, c)}
                      className={`touch-manipulation flex aspect-square items-center justify-center rounded-md border text-[10px] font-extrabold transition active:scale-95 ${
                        ship
                          ? isSelectedShip
                            ? 'border-sky-300 bg-sky-400/45 text-white'
                            : 'border-cyan-400/80 bg-cyan-500/30 text-cyan-100'
                          : 'border-slate-800 bg-slate-950/90 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {ship ? ship.name[0] : ''}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Big Ready Button */}
        {!privateState.myReady ? (
          <button
            type="button"
            disabled={!allPlaced}
            onClick={() => {
              triggerHaptic('turn');
              dispatch({ type: 'READY_FLEET' });
            }}
            className={`tactile-btn touch-manipulation flex w-full items-center justify-center gap-2 rounded-3xl py-4 font-display text-lg font-extrabold transition landscape:col-start-1 landscape:row-start-4 landscape:py-2.5 landscape:text-base ${
              allPlaced
                ? 'bg-sky-400 text-slate-950 shadow-neon'
                : 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-400'
            }`}
          >
            <Anchor className="h-5 w-5 shrink-0" />
            {allPlaced ? 'Ready for battle' : `Place ${5 - privateState.myShips.length} more ships`}
          </button>
        ) : (
          <div className="rounded-3xl border border-emerald-400/40 bg-emerald-500/15 py-4 text-center font-display text-base font-bold text-emerald-300 landscape:col-start-1 landscape:row-start-4 landscape:py-2.5 landscape:text-sm">
            Waiting for opponent...
          </div>
        )}
      </div>
    );
  }

  // ========================
  // BATTLE PHASE
  // ========================
  const myBoardPub = publicState.boards[me.id];
  const oppBoardPub = privateState.opponentId
    ? publicState.boards[privateState.opponentId]
    : null;
  const oppSunkIds = new Set(privateState.opponentSunkShips.map((s) => s.id));

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-3 landscape:grid landscape:grid-cols-2 landscape:items-center landscape:gap-x-4 landscape:gap-y-2">
      {/* Turn Banner */}
      <div
        className="shrink-0 rounded-2xl border px-4 py-3 text-center transition landscape:col-span-2 landscape:px-3 landscape:py-1.5"
        style={{
          borderColor: privateState.canFire ? me.color : '#1e293b',
          backgroundColor: privateState.canFire
            ? `${me.color}1f`
            : 'rgba(15, 23, 42, 0.85)'
        }}
      >
        <div className="flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-widest landscape:text-[11px]">
          {privateState.canFire ? (
            <span style={{ color: me.color }}>
              Your Turn — Tap Enemy Grid to Fire!
            </span>
          ) : (
            <span className="text-slate-400">
              {opponent?.name ?? 'Enemy'}&apos;s Turn — Stand By
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-200 landscape:mt-0.5 landscape:text-[11px]">{publicState.lastEventText}</p>
      </div>

      {/* Tab Switcher */}
      <div className="grid min-w-0 grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-1.5 landscape:col-start-1 landscape:row-start-2 landscape:self-start landscape:p-1">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            setBattleTab('TARGET');
          }}
          className={`touch-manipulation flex min-w-0 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition landscape:py-2 landscape:text-[11px] ${
            battleTab === 'TARGET'
              ? 'bg-sky-400 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Crosshair className="h-4 w-4 shrink-0" />
          <span className="truncate">Target Radar ({oppBoardPub?.shipsRemaining ?? 5} left)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            setBattleTab('FLEET');
          }}
          className={`touch-manipulation flex min-w-0 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition landscape:py-2 landscape:text-[11px] ${
            battleTab === 'FLEET'
              ? 'bg-slate-700 text-white shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Shield className="h-4 w-4 shrink-0" />
          <span className="truncate">My Fleet ({myBoardPub?.shipsRemaining ?? 5} afloat)</span>
        </button>
      </div>

      {/* Active Grid View */}
      {battleTab === 'TARGET' ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 landscape:col-start-2 landscape:row-start-2 landscape:row-span-2 landscape:gap-2">
          <div className="w-full min-w-0 max-w-[380px] landscape:max-w-[220px]">
            <div className="mb-1 grid grid-cols-[20px_repeat(10,1fr)] gap-1 text-center text-[10px] font-bold text-slate-400">
              <div />
              {COL_LABELS.map((c) => (
                <div key={c}>{c}</div>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              {Array.from({ length: GRID_SIZE }, (_, r) => (
                <div
                  key={r}
                  className="grid grid-cols-[20px_repeat(10,1fr)] items-center gap-1"
                >
                  <div className="pr-1 text-right text-[10px] font-bold text-slate-400">
                    {r + 1}
                  </div>
                  {Array.from({ length: GRID_SIZE }, (_, c) => {
                    const cell = privateState.myShotsGrid[r][c];
                    const canTap = privateState.canFire && cell === 'EMPTY';
                    const isLastTarget =
                      publicState.lastShot?.shooterId === me.id &&
                      publicState.lastShot.row === r &&
                      publicState.lastShot.col === c;

                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        disabled={!canTap}
                        onClick={() => {
                          triggerHaptic('tap');
                          dispatch({ type: 'FIRE_SHOT', row: r, col: c });
                        }}
                        className={`touch-manipulation flex aspect-square items-center justify-center rounded-md border transition active:scale-90 ${
                          cell === 'SUNK'
                            ? 'border-rose-400 bg-rose-500/40'
                            : cell === 'HIT'
                              ? 'border-amber-400 bg-amber-500/30'
                              : cell === 'MISS'
                                ? 'border-sky-800/60 bg-sky-950/50'
                                : canTap
                                  ? 'border-slate-700 bg-slate-900 hover:border-sky-400 hover:bg-sky-500/20'
                                  : 'border-slate-800/80 bg-slate-950/90'
                        } ${isLastTarget ? 'ring-2 ring-white' : ''}`}
                      >
                        {cell === 'EMPTY' && (
                          <span
                            className={`h-1 w-1 rounded-full ${
                              canTap ? 'bg-sky-400/50' : 'bg-slate-800'
                            }`}
                          />
                        )}
                        {cell === 'MISS' && (
                          <Waves className="h-3.5 w-3.5 text-sky-400/70" />
                        )}
                        {cell === 'HIT' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                        )}
                        {cell === 'SUNK' && (
                          <Flame className="h-3.5 w-3.5 text-rose-300" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Enemy Sunk Ships Strip */}
          <div className="flex flex-wrap justify-center gap-1.5">
            {SHIPS.map((ship) => {
              const sunk = oppSunkIds.has(ship.id);
              return (
                <span
                  key={ship.id}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                    sunk
                      ? 'border-rose-500/50 bg-rose-950/50 text-rose-300 line-through'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  {ship.name} ({ship.length})
                </span>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 landscape:col-start-2 landscape:row-start-2 landscape:row-span-2 landscape:gap-2">
          <div className="w-full min-w-0 max-w-[380px] landscape:max-w-[220px]">
            <div className="mb-1 grid grid-cols-[20px_repeat(10,1fr)] gap-1 text-center text-[10px] font-bold text-slate-400">
              <div />
              {COL_LABELS.map((c) => (
                <div key={c}>{c}</div>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              {Array.from({ length: GRID_SIZE }, (_, r) => (
                <div
                  key={r}
                  className="grid grid-cols-[20px_repeat(10,1fr)] items-center gap-1"
                >
                  <div className="pr-1 text-right text-[10px] font-bold text-slate-400">
                    {r + 1}
                  </div>
                  {Array.from({ length: GRID_SIZE }, (_, c) => {
                    const cell = privateState.myFleetGrid[r][c];
                    const isLastIncoming =
                      publicState.lastShot?.targetId === me.id &&
                      publicState.lastShot.row === r &&
                      publicState.lastShot.col === c;

                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`flex aspect-square items-center justify-center rounded-md border ${
                          cell === 'SUNK'
                            ? 'border-rose-400 bg-rose-500/40'
                            : cell === 'HIT'
                              ? 'border-amber-400 bg-amber-500/35'
                              : cell === 'SHIP'
                                ? 'border-cyan-400/80 bg-cyan-500/30'
                                : cell === 'MISS'
                                  ? 'border-sky-800/60 bg-sky-950/50'
                                  : 'border-slate-800/80 bg-slate-950/90'
                        } ${isLastIncoming ? 'ring-2 ring-white' : ''}`}
                      >
                        {cell === 'MISS' && (
                          <Waves className="h-3.5 w-3.5 text-sky-400/65" />
                        )}
                        {cell === 'HIT' && (
                          <Flame className="h-3.5 w-3.5 text-amber-300" />
                        )}
                        {cell === 'SUNK' && (
                          <Flame className="h-3.5 w-3.5 text-rose-200" />
                        )}
                        {cell === 'SHIP' && (
                          <Radar className="h-3 w-3 text-cyan-200/70" />
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* My Ship Health Strip */}
          <div className="flex flex-wrap justify-center gap-1.5">
            {privateState.myShips.map((ship) => {
              const hits = ship.cells.filter(
                ([sr, sc]) =>
                  privateState.myFleetGrid[sr][sc] === 'HIT' ||
                  privateState.myFleetGrid[sr][sc] === 'SUNK'
              ).length;
              const sunk = hits === ship.length;
              return (
                <span
                  key={ship.id}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                    sunk
                      ? 'border-rose-500/50 bg-rose-950/50 text-rose-300 line-through'
                      : hits > 0
                        ? 'border-amber-500/50 bg-amber-950/40 text-amber-300'
                        : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-200'
                  }`}
                >
                  {ship.name} ({ship.length - hits}/{ship.length})
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
