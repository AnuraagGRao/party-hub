import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Crown, Play, Users, Volume2, VolumeX, Wifi } from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/serverRegistry.ts';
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

  const joinUrl = `${window.location.origin}/?code=${meta.code}`;
  const selectedGame =
    GAME_CATALOG.find((g) => g.id === meta.selectedGameId) ?? GAME_CATALOG[0];
  const connectedCount = players.filter((p) => p.connected).length;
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
      <div className="flex flex-col justify-between gap-5 rounded-3xl border border-slate-800/90 bg-slate-900/75 p-6 shadow-card backdrop-blur-xl lg:col-span-4">
        <div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <Wifi className="h-3.5 w-3.5" />
              Scan or Enter Code
            </span>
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
              Press OK / Click to Enable TV Sound
            </button>
          )}

          <div className="mt-5 flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/80 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
              {window.location.host}
            </p>
            <div className="mt-2 font-mono text-6xl font-extrabold tracking-[0.22em] text-white">
              {meta.code}
            </div>
            {qrDataUrl && (
              <div className="mt-4 overflow-hidden rounded-2xl border-4 border-white bg-white p-1.5 shadow-neon">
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
            <span>
              Needs {selectedGame.minPlayers}–{selectedGame.maxPlayers}
            </span>
          </div>

          {players.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/40 px-4 py-6 text-center text-sm text-slate-400">
              Waiting for the first phone to join... First player becomes VIP!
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
                    {isVip && (
                      <Crown className="h-4 w-4 text-amber-400" aria-label="VIP" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Game Catalog & Start */}
      <div className="flex flex-col justify-between gap-5 rounded-3xl border border-slate-800/90 bg-slate-900/65 p-6 shadow-card backdrop-blur-xl lg:col-span-8">
        <div>
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                Choose Tonight&apos;s Game
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                The VIP can switch games &amp; rules from their phone, or select with TV remote.
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 font-mono text-xs text-slate-300">
              {GAME_CATALOG.length} GAMES READY
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {GAME_CATALOG.map((game) => {
              const active = game.id === selectedGame.id;
              return (
                <button
                  key={game.id}
                  data-tv-focus
                  onClick={async () => {
                    await onUnlockAudio();
                    send({ type: 'SELECT_GAME', gameId: game.id });
                  }}
                  className={`tactile-btn flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'bg-slate-800/95 shadow-neon'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                  }`}
                  style={{
                    borderColor: active ? game.accentColor : undefined,
                    boxShadow: active ? `0 0 24px ${game.accentColor}30` : undefined
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-950"
                        style={{ backgroundColor: game.accentColor }}
                      >
                        {game.category}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-300">
                        {game.minPlayers}–{game.maxPlayers}P
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-bold leading-snug text-white">
                      {game.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                      {game.tagline}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Launch Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
          <div className="max-w-xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Selected Game ({selectedGame.minPlayers}–{selectedGame.maxPlayers} players)
            </div>
            <div className="font-display text-xl font-bold text-white">
              {selectedGame.name}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">{selectedGame.description}</p>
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
