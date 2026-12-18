import React from 'react';
import { Bot, Crown, Play, Plus, Settings2, UserX } from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/serverRegistry.ts';
import type { ClientMessage, Player, RoomMeta } from '../../../shared/protocol.ts';
import { triggerHaptic } from '../../lib/pwa.ts';

interface VipLobbyPanelProps {
  meta: RoomMeta;
  players: Player[];
  me: Player;
  send: (msg: ClientMessage) => void;
}

export const VipLobbyPanel: React.FC<VipLobbyPanelProps> = ({
  meta,
  players,
  me,
  send
}) => {
  const isVip = meta.vipPlayerId === me.id;
  const selected =
    GAME_CATALOG.find((g) => g.id === meta.selectedGameId) ?? GAME_CATALOG[0];
  const currentSettings = {
    ...selected.defaultSettings,
    ...(meta.settingsByGame[selected.id] ?? {})
  };
  const connectedCount = players.filter((p) => p.connected).length;
  const canStart =
    connectedCount >= selected.minPlayers && connectedCount <= selected.maxPlayers;

  if (!isVip) {
    const vip = players.find((p) => p.id === meta.vipPlayerId);
    return (
      <div className="space-y-4">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-sm font-medium text-slate-400">
            Next game
          </div>
          <h2 className="mt-1 font-display text-2xl font-bold text-white">
            {selected.name}
          </h2>
          <p className="mt-1 text-sm text-slate-400">{selected.description}</p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          <Crown className="h-5 w-5 shrink-0 text-amber-400" />
          <span>
            Waiting for <strong>{vip?.name ?? 'VIP'}</strong> to start the game.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm font-semibold text-amber-200">
        <Crown className="h-4 w-4 text-amber-400" />
        You&apos;re running this room. Choose a game and start when ready.
      </div>

      {/* Game Selector */}
      <div>
        <div className="mb-2 text-sm font-medium text-slate-400">
          Choose a game
        </div>
        <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1">
          {GAME_CATALOG.map((g) => {
            const active = g.id === selected.id;
            return (
              <button
                key={g.id}
                onClick={() => {
                  triggerHaptic('tap');
                  send({ type: 'SELECT_GAME', gameId: g.id });
                }}
                className={`tactile-btn flex items-center justify-between rounded-2xl border p-3 text-left ${
                  active
                    ? 'bg-slate-800/95 shadow-neon'
                    : 'border-slate-800 bg-slate-900/70'
                }`}
                style={{ borderColor: active ? g.accentColor : undefined }}
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-display text-base font-bold text-white">
                    {g.name}
                  </div>
                  <div className="truncate text-xs text-slate-400">{g.tagline}</div>
                </div>
                <span className="shrink-0 rounded-lg bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-300">
                  {g.minPlayers}–{g.maxPlayers}P
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Game Rules / Settings */}
      {selected.settingsSchema.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-400">
            <Settings2 className="h-3.5 w-3.5" />
            {selected.name} Rules
          </div>
          <div className="space-y-3">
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
        </div>
      )}

      {/* Room seats & Lobby Bots */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-300">
            Players ({connectedCount}/{selected.maxPlayers})
          </span>
          {players.length < Math.min(12, selected.maxPlayers) && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                send({ type: 'ADD_BOT' });
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 font-mono text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Bot
            </button>
          )}
        </div>
        <div className="space-y-2">
          {players.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between text-sm"
            >
              <span className="flex items-center gap-2">
                <span>{p.avatar}</span>
                <span className={p.connected ? 'text-white' : 'text-slate-500 line-through'}>
                  {p.name}
                </span>
                {p.isBot && (
                  <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                    <Bot className="h-3 w-3" />
                    BOT
                  </span>
                )}
              </span>
              {p.id !== me.id && (
                <button
                  onClick={() =>
                    p.isBot
                      ? send({ type: 'REMOVE_BOT', botId: p.id })
                      : send({ type: 'KICK_PLAYER', targetPlayerId: p.id })
                  }
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                  title={p.isBot ? `Remove ${p.name}` : `Kick ${p.name}`}
                >
                  <UserX className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <button
        disabled={!canStart}
        onClick={() => {
          triggerHaptic('turn');
          send({ type: 'START_GAME' });
        }}
        className={`tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl py-4 font-display text-xl font-bold ${
          canStart
            ? 'bg-emerald-400 text-slate-950 shadow-neon hover:bg-emerald-300'
            : 'bg-slate-800 text-slate-500'
        }`}
      >
        <Play className="h-5 w-5 fill-current" />
        {canStart
          ? `Start ${selected.name}`
          : connectedCount < selected.minPlayers
          ? `Need ${selected.minPlayers - connectedCount} More Player(s)`
          : `Max ${selected.maxPlayers} Players`}
      </button>
    </div>
  );
};
