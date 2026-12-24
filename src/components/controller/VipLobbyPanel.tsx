import React, { useMemo, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Crown,
  Play,
  Plus,
  Settings2,
  Sparkles,
  Trophy,
  UserX
} from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/catalog.ts';
import { getGameCoverUrl } from '../../../shared/comingSoon.ts';
import type { ClientMessage, Player, RoomMeta } from '../../../shared/protocol.ts';
import { triggerHaptic } from '../../lib/pwa.ts';
import { FLAGSHIP_GAME_IDS } from '../host/HostLobby.tsx';

interface VipLobbyPanelProps {
  meta: RoomMeta;
  players: Player[];
  me: Player;
  send: (msg: ClientMessage) => void;
}

const FLAGSHIP_SET = new Set<string>(FLAGSHIP_GAME_IDS);
type ShelfId = 'featured' | 'classics' | 'all';

export const VipLobbyPanel: React.FC<VipLobbyPanelProps> = ({
  meta,
  players,
  me,
  send
}) => {
  const [shelf, setShelf] = useState<ShelfId>(() =>
    FLAGSHIP_SET.has(meta.selectedGameId) ? 'featured' : 'classics'
  );
  const [rulesOpen, setRulesOpen] = useState(false);
  const isVip = meta.vipPlayerId === me.id;

  const featuredGames = useMemo(
    () =>
      FLAGSHIP_GAME_IDS.map((id) => GAME_CATALOG.find((g) => g.id === id)).filter(
        (g): g is NonNullable<typeof g> => Boolean(g)
      ),
    []
  );
  const classicGames = useMemo(
    () => GAME_CATALOG.filter((g) => !FLAGSHIP_SET.has(g.id)),
    []
  );

  const activeShelfGames =
    shelf === 'featured'
      ? featuredGames
      : shelf === 'classics'
      ? classicGames
      : GAME_CATALOG;

  const selected =
    GAME_CATALOG.find((g) => g.id === meta.selectedGameId) ?? featuredGames[0] ?? GAME_CATALOG[0];
  const currentSettings = {
    ...selected.defaultSettings,
    ...(meta.settingsByGame[selected.id] ?? {})
  };
  const connectedCount = players.filter((p) => p.connected).length;
  const canStart =
    connectedCount >= selected.minPlayers && connectedCount <= selected.maxPlayers;
  const accent = selected.accentColor;

  if (!isVip) {
    const vip = players.find((p) => p.id === meta.vipPlayerId);
    return (
      <div className="space-y-4">
        <div
          className="relative overflow-hidden rounded-3xl border-2 bg-slate-950 shadow-2xl"
          style={{
            borderColor: `${accent}cc`,
            boxShadow: `0 0 36px ${accent}38`
          }}
        >
          <div className="relative aspect-[16/9] w-full">
            <img
              src={getGameCoverUrl(selected.id)}
              alt={selected.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
            <span
              className="absolute left-3 top-3 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950"
              style={{ backgroundColor: accent }}
            >
              Up Next
            </span>
            <div className="absolute inset-x-4 bottom-3">
              <h2 className="font-display text-2xl font-black text-white drop-shadow">
                {selected.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-200">{selected.tagline}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4 text-sm text-amber-200">
          <Crown className="h-5 w-5 shrink-0 text-amber-300" />
          <span>
            Waiting for <strong>{vip?.name ?? 'VIP'}</strong> to press Play.
          </span>
        </div>
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    activeShelfGames.findIndex((g) => g.id === selected.id)
  );
  const stepCarousel = (delta: -1 | 1) => {
    if (activeShelfGames.length === 0) return;
    triggerHaptic('tap');
    const nextIdx = (activeIdx + delta + activeShelfGames.length) % activeShelfGames.length;
    send({ type: 'SELECT_GAME', gameId: activeShelfGames[nextIdx].id });
  };

  const switchShelf = (nextShelf: ShelfId) => {
    triggerHaptic('tap');
    setShelf(nextShelf);
    const list =
      nextShelf === 'featured'
        ? featuredGames
        : nextShelf === 'classics'
        ? classicGames
        : GAME_CATALOG;
    if (!list.some((g) => g.id === selected.id) && list[0]) {
      send({ type: 'SELECT_GAME', gameId: list[0].id });
    }
  };

  return (
    <div className="space-y-4">
      {/* Shelf Pills */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex flex-1 gap-1 rounded-full border border-white/15 bg-slate-950/80 p-1">
          {(
            [
              { id: 'featured', label: `Party (${featuredGames.length})`, icon: Sparkles },
              { id: 'classics', label: `More (${classicGames.length})`, icon: null },
              { id: 'all', label: `All (${GAME_CATALOG.length})`, icon: null }
            ] as const
          ).map((tab) => {
            const active = shelf === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchShelf(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full px-2.5 py-1.5 font-display text-[11px] font-extrabold transition ${
                  active ? 'text-slate-950' : 'text-slate-300'
                }`}
                style={{ backgroundColor: active ? accent : undefined }}
              >
                {Icon && <Icon className="h-3 w-3" />}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Swipe/Arrow Hero Card Remote (Synced Live with TV!) */}
      <div className="relative">
        <div
          className="relative overflow-hidden rounded-3xl border-2 bg-slate-950 transition-all duration-300"
          style={{
            borderColor: accent,
            boxShadow: `0 0 36px ${accent}45`
          }}
        >
          <div className="relative aspect-[16/9] w-full">
            <img
              src={getGameCoverUrl(selected.id)}
              alt={selected.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />

            <div className="absolute inset-x-3 top-3 flex items-center justify-between">
              <span
                className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950"
                style={{ backgroundColor: accent }}
              >
                {selected.category === 'party' ? 'Action' : selected.category}
              </span>
              <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-sm">
                {selected.minPlayers}–{selected.maxPlayers}P
              </span>
            </div>

            {/* Arrow Controls */}
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label="Previous game"
              className="tactile-btn touch-manipulation absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-white backdrop-blur-md"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label="Next game"
              className="tactile-btn touch-manipulation absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-white backdrop-blur-md"
            >
              <ChevronRight className="h-6 w-6" />
            </button>

            <div className="absolute inset-x-4 bottom-3">
              <h2 className="font-display text-2xl font-black text-white drop-shadow">
                {selected.name}
              </h2>
              <p className="line-clamp-1 text-xs text-slate-200">{selected.tagline}</p>
            </div>
          </div>
        </div>

        {/* Mini Cover Thumbnails Strip */}
        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
          {activeShelfGames.map((g) => {
            const active = g.id === selected.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  send({ type: 'SELECT_GAME', gameId: g.id });
                }}
                className={`relative aspect-[16/9] w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  active ? 'scale-[1.03]' : 'border-transparent opacity-55 hover:opacity-90'
                }`}
                style={{ borderColor: active ? g.accentColor : undefined }}
              >
                <img
                  src={getGameCoverUrl(g.id)}
                  alt={g.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent" />
                <span className="absolute inset-x-1 bottom-0.5 truncate font-display text-[9px] font-bold text-white">
                  {g.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* GIANT VIP START BUTTON */}
      <button
        type="button"
        disabled={!canStart}
        onClick={() => {
          triggerHaptic('turn');
          send({ type: 'START_GAME' });
        }}
        className={`tactile-btn touch-manipulation flex w-full items-center justify-center gap-2.5 rounded-full py-4 font-display text-xl font-black tracking-wide transition ${
          canStart ? 'text-slate-950' : 'bg-slate-800 text-slate-400'
        }`}
        style={{
          backgroundColor: canStart ? accent : undefined,
          boxShadow: canStart ? `0 0 28px ${accent}77` : undefined
        }}
      >
        <Play className="h-6 w-6 fill-current" />
        {canStart
          ? `PLAY ${selected.name.toUpperCase()}`
          : connectedCount < selected.minPlayers
          ? `Need ${selected.minPlayers - connectedCount} More`
          : `Max ${selected.maxPlayers} Players`}
      </button>

      {/* Collapsible Rules / Settings */}
      {selected.settingsSchema.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-slate-900/75">
          <button
            type="button"
            onClick={() => setRulesOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-200"
          >
            <span className="inline-flex items-center gap-2">
              <Settings2 className="h-4 w-4" style={{ color: accent }} />
              Game Rules
            </span>
            <span className="font-mono text-xs text-slate-400">
              {rulesOpen ? 'Hide' : 'Tune'}
            </span>
          </button>
          {rulesOpen && (
            <div className="space-y-3 border-t border-white/10 p-4">
              {selected.settingsSchema.map((field) => {
                const val = currentSettings[field.key];
                if (field.type === 'boolean') {
                  return (
                    <label
                      key={field.key}
                      className="flex items-center justify-between gap-3 text-sm text-slate-200"
                    >
                      <span>{field.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          send({
                            type: 'UPDATE_SETTINGS',
                            gameId: selected.id,
                            patch: { [field.key]: !val }
                          });
                        }}
                        className={`h-7 w-12 rounded-full p-1 transition-colors ${
                          val ? 'bg-cyan-400' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-slate-950 transition-transform ${
                            val ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </label>
                  );
                }
                if (field.type === 'select' && field.options) {
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <div className="text-sm text-slate-200">{field.label}</div>
                      <div className="flex flex-wrap gap-2">
                        {field.options.map((opt) => (
                          <button
                            type="button"
                            key={String(opt.value)}
                            onClick={() => {
                              triggerHaptic('tap');
                              send({
                                type: 'UPDATE_SETTINGS',
                                gameId: selected.id,
                                patch: { [field.key]: opt.value }
                              });
                            }}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                              val === opt.value
                                ? 'border-cyan-400 bg-cyan-400/20 text-cyan-200'
                                : 'border-slate-700 bg-slate-950 text-slate-400'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          )}
        </div>
      )}

      {/* Compact Seats & Bots */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/65 p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Room ({connectedCount}/{selected.maxPlayers})
          </span>
          {players.length < Math.min(12, selected.maxPlayers) && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                send({ type: 'ADD_BOT' });
              }}
              className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 font-mono text-[10px] font-bold text-cyan-200"
            >
              <Plus className="h-3 w-3" />
              Bot
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {players.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold text-white"
              style={{ borderColor: `${p.color}aa`, backgroundColor: `${p.color}22` }}
            >
              <span>{p.avatar}</span>
              <span className={p.connected ? '' : 'opacity-50 line-through'}>{p.name}</span>
              {p.isBot && <Bot className="h-3 w-3 text-cyan-300" />}
              {(meta.winsByPlayer?.[p.id] ?? 0) > 0 && (
                <Trophy className="h-3 w-3 text-amber-300" />
              )}
              {p.id !== me.id && (
                <button
                  type="button"
                  onClick={() =>
                    p.isBot
                      ? send({ type: 'REMOVE_BOT', botId: p.id })
                      : send({ type: 'KICK_PLAYER', targetPlayerId: p.id })
                  }
                  className="text-slate-300 hover:text-rose-300"
                >
                  <UserX className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        {players.some((p) => p.isBot) && (
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
              Bot Skill
            </span>
            <div className="flex gap-1">
              {(['easy', 'normal', 'smart'] as const).map((lvl) => {
                const active = (meta.botDifficulty ?? 'normal') === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      send({ type: 'SET_BOT_DIFFICULTY', difficulty: lvl });
                    }}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
