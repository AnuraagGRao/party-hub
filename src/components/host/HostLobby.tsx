import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Bot, Clock, Crown, Play, Plus, Trophy, Users, Volume2, VolumeX, X } from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/catalog.ts';
import { COMING_SOON_GAMES, getGameCoverUrl } from '../../../shared/comingSoon.ts';
import type { ClientMessage, Player, RoomMeta } from '../../../shared/protocol.ts';
import { hostAudio } from '../../lib/audio.ts';

interface HostLobbyProps {
  meta: RoomMeta;
  players: Player[];
  send: (msg: ClientMessage) => void;
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
}

export const HostLobby: React.FC<HostLobbyProps> = ({
  meta,
  players,
  send,
  audioUnlocked,
  onUnlockAudio
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(() => hostAudio.isMuted());
  const [filter, setFilter] = useState<'all' | 'fits' | 'board' | 'card' | 'social' | 'party'>('all');

  const joinUrl = `${window.location.origin}/?code=${meta.code}`;
  const selectedGame =
    GAME_CATALOG.find((g) => g.id === meta.selectedGameId) ?? GAME_CATALOG[0];
  const connectedCount = players.filter((p) => p.connected).length;
  const filteredGames = GAME_CATALOG.filter((g) => {
    if (filter === 'all') return true;
    if (filter === 'fits') return connectedCount >= g.minPlayers && connectedCount <= g.maxPlayers;
    return g.category === filter;
  });
  const canStart =
    connectedCount >= selectedGame.minPlayers &&
    connectedCount <= selectedGame.maxPlayers;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#070910', light: '#f8fafc' }
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  const toggleMute = async () => {
    await onUnlockAudio();
    const next = !muted;
    hostAudio.setMuted(next);
    setMuted(next);
  };

  return (
    <div className="grid h-full grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Room Code + QR + Players */}
      <div className="flex flex-col justify-between gap-5 rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-card lg:col-span-4">
        <div>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-300">Join on a phone</p>
            <button
              data-tv-focus
              onClick={toggleMute}
              className="tactile-btn rounded-xl border border-slate-700 bg-slate-800/80 p-2.5 text-slate-200 hover:border-cyan-400"
              title={muted ? 'Unmute TV Audio' : 'Mute TV Audio'}
            >
              {muted ? <VolumeX className="h-5 w-5 text-rose-400" /> : <Volume2 className="h-5 w-5 text-cyan-300" />}
            </button>
          </div>

          {!audioUnlocked && (
            <button
              data-tv-focus
              autoFocus
              onClick={onUnlockAudio}
              className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-400/60 bg-amber-400/15 px-4 py-3 font-display text-base font-bold text-amber-200 shadow-neon hover:bg-amber-400/25"
            >
              <Volume2 className="h-5 w-5" />
              Enable TV sound
            </button>
          )}

          <div className="mt-5 flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/80 p-5 text-center">
            <p className="text-xs text-slate-400">
              {window.location.host}
            </p>
            <div className="mt-2 font-mono text-6xl font-extrabold tracking-[0.22em] text-white">
              {meta.code}
            </div>
            {qrDataUrl && (
              <div className="mt-4 overflow-hidden rounded-2xl border-4 border-white bg-white p-1.5">
                <img src={qrDataUrl} alt={`Join ${meta.code}`} className="h-44 w-44" />
              </div>
            )}
          </div>
        </div>

        {/* Connected Players */}
        <div>
          <div className="mb-3 flex items-center justify-between text-sm text-slate-400">
            <span className="flex items-center gap-2 font-semibold text-slate-200">
              <Users className="h-4 w-4 text-cyan-400" />
              Players ({connectedCount})
            </span>
            <div className="flex items-center gap-2">
              <span>
                Needs {selectedGame.minPlayers}–{selectedGame.maxPlayers}
              </span>
              {players.length < Math.min(12, selectedGame.maxPlayers) && (
                <button
                  type="button"
                  data-tv-focus
                  onClick={() => send({ type: 'ADD_BOT' })}
                  className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Bot
                </button>
              )}
            </div>
          </div>

          {players.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/40 px-4 py-6 text-center text-sm text-slate-400">
              Waiting for a player to join. The first player can choose and start the game.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {players.map((p) => {
                const isVip = p.id === meta.vipPlayerId;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2 transition-opacity ${
                      p.connected ? 'opacity-100' : 'opacity-40'
                    }`}
                    style={{
                      borderColor: `${p.color}88`,
                      backgroundColor: `${p.color}18`
                    }}
                  >
                    <span className="text-xl">{p.avatar}</span>
                    <span className="font-display text-base font-bold text-white">
                      {p.name}
                    </span>
                    {p.isBot && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300">
                        <Bot className="h-3 w-3" />
                        {p.botPersonality ?? 'BOT'}
                      </span>
                    )}
                    {isVip && (
                      <Crown className="h-4 w-4 text-amber-400" aria-label="VIP" />
                    )}
                    {(meta.winsByPlayer?.[p.id] ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        <Trophy className="h-3 w-3" />
                        {meta.winsByPlayer![p.id]}
                      </span>
                    )}
                    {p.isBot && (
                      <button
                        type="button"
                        onClick={() => send({ type: 'REMOVE_BOT', botId: p.id })}
                        className="rounded-full p-0.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                        title={`Remove ${p.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {players.some((p) => p.isBot) && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/65 px-3 py-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Bot Skill
              </span>
              <div className="flex gap-1">
                {(['easy', 'normal', 'smart'] as const).map((lvl) => {
                  const active = (meta.botDifficulty ?? 'normal') === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      data-tv-focus
                      onClick={() => send({ type: 'SET_BOT_DIFFICULTY', difficulty: lvl })}
                      className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition ${
                        active
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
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

      {/* Right Column: Game Catalog & Start */}
      <div className="flex flex-col justify-between gap-5 rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-card lg:col-span-8">
        <div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                Choose a game
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                The first player can change the game and rules from their phone. You can also use the TV remote.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${GAME_CATALOG.length})` },
                  { id: 'fits', label: `Fits ${connectedCount}P` },
                  { id: 'board', label: 'Board' },
                  { id: 'card', label: 'Card' },
                  { id: 'social', label: 'Social' },
                  { id: 'party', label: 'Action' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-tv-focus
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 font-mono text-xs font-bold transition ${
                    filter === tab.id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:border-cyan-400/60'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {filteredGames.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 py-8 text-center text-sm text-slate-400">
                No games match this filter right now. Add a bot or switch back to All.
              </div>
            ) : (
              filteredGames.map((game) => {
              const active = game.id === selectedGame.id;
              return (
                <button
                  key={game.id}
                  data-tv-focus
                  onClick={async () => {
                    await onUnlockAudio();
                    send({ type: 'SELECT_GAME', gameId: game.id });
                  }}
                  className={`tactile-btn group relative flex aspect-[16/11] flex-col justify-between overflow-hidden rounded-2xl border bg-slate-950 p-3 text-left transition-all ${
                    active
                      ? 'ring-2 ring-offset-2 ring-offset-slate-900 shadow-neon'
                      : 'border-slate-800 hover:border-slate-500'
                  }`}
                  style={{
                    borderColor: active ? game.accentColor : undefined,
                    boxShadow: active ? `0 0 22px ${game.accentColor}44` : undefined
                  }}
                >
                  <img
                    src={getGameCoverUrl(game.id)}
                    alt={game.name}
                    loading="eager"
                    className={`absolute inset-0 h-full w-full object-cover transition-transform duration-300 ${
                      active ? 'scale-105 opacity-95' : 'opacity-80 group-hover:scale-105 group-hover:opacity-95'
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/20" />

                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-950 shadow"
                      style={{ backgroundColor: game.accentColor }}
                    >
                      {game.category}
                    </span>
                    <span className="rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200 backdrop-blur-sm">
                      {game.minPlayers}–{game.maxPlayers}P
                    </span>
                  </div>

                  <div className="relative z-10">
                    <h3 className="font-display text-sm font-extrabold leading-tight text-white drop-shadow">
                      {game.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-300/90 drop-shadow">
                      {game.tagline}
                    </p>
                  </div>
                </button>
              );
              })
            )}
          </div>

          {/* Coming Soon Shelf */}
          <div className="mt-5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              Coming Soon
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {COMING_SOON_GAMES.map((game) => (
                <div
                  key={game.id}
                  aria-disabled="true"
                  className="relative flex aspect-[16/9] flex-col justify-between overflow-hidden rounded-2xl border border-dashed border-slate-700/80 bg-slate-950 p-3 text-left opacity-85"
                >
                  <img
                    src={game.coverUrl}
                    alt={game.name}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover opacity-50 saturate-75"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/35" />

                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-500/40 bg-slate-950/85 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200 backdrop-blur-sm">
                      <Clock className="h-2.5 w-2.5 text-amber-300" />
                      Soon
                    </span>
                    <span className="rounded-md bg-slate-950/75 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      {game.minPlayers}–{game.maxPlayers}P
                    </span>
                  </div>

                  <div className="relative z-10">
                    <h3 className="font-display text-sm font-bold leading-tight text-white">
                      {game.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-300/85">
                      {game.tagline}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Launch Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
          <div className="flex max-w-xl items-center gap-4">
            <div className="hidden h-16 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900 sm:block">
              <img
                src={getGameCoverUrl(selectedGame.id)}
                alt={selectedGame.name}
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
                {selectedGame.minPlayers}–{selectedGame.maxPlayers} players
              </div>
              <div className="font-display text-xl font-bold text-white">
                {selectedGame.name}
              </div>
              <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">{selectedGame.description}</p>
            </div>
          </div>

          <button
            data-tv-focus
            disabled={!canStart}
            onClick={async () => {
              await onUnlockAudio();
              send({ type: 'START_GAME' });
            }}
            className={`tactile-btn inline-flex items-center gap-2.5 rounded-2xl px-8 py-4 font-display text-xl font-bold transition-all ${
              canStart
                ? 'bg-emerald-400 text-slate-950 shadow-neon hover:bg-emerald-300'
                : 'cursor-not-allowed bg-slate-800 text-slate-500'
            }`}
          >
            <Play className="h-6 w-6 fill-current" />
            {canStart
              ? 'Start Game'
              : connectedCount < selectedGame.minPlayers
              ? `Need ${selectedGame.minPlayers - connectedCount} More`
              : `Max ${selectedGame.maxPlayers} Players`}
          </button>
        </div>
      </div>
    </div>
  );
};
