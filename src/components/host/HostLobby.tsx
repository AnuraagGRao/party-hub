import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Crown,
  Play,
  Plus,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/catalog.ts';
import { getGameCoverUrl } from '../../../shared/comingSoon.ts';
import type { ClientMessage, Player, RoomMeta } from '../../../shared/protocol.ts';
import { hostAudio } from '../../lib/audio.ts';

interface HostLobbyProps {
  meta: RoomMeta;
  players: Player[];
  send: (msg: ClientMessage) => void;
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
}

export const FLAGSHIP_GAME_IDS = [
  'crossfire-protocol',
  'zombie-siege',
  'bomb-tag',
  'exploding-babes',
  'monopoly-deal',
  'uno',
  'codenames',
  'ludo'
] as const;

const FLAGSHIP_SET = new Set<string>(FLAGSHIP_GAME_IDS);

type ShelfId = 'featured' | 'classics' | 'all';

export const HostLobby: React.FC<HostLobbyProps> = ({
  meta,
  players,
  send,
  audioUnlocked,
  onUnlockAudio
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrExpanded, setQrExpanded] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => hostAudio.isMuted());
  const [shelf, setShelf] = useState<ShelfId>(() =>
    FLAGSHIP_SET.has(meta.selectedGameId) ? 'featured' : 'classics'
  );

  const joinUrl = `${window.location.origin}/?code=${meta.code}`;
  const connectedCount = players.filter((p) => p.connected).length;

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

  const selectedGame =
    GAME_CATALOG.find((g) => g.id === meta.selectedGameId) ?? featuredGames[0] ?? GAME_CATALOG[0];

  // Auto-follow if VIP selects a game on the other shelf from their phone
  useEffect(() => {
    if (shelf === 'featured' && !FLAGSHIP_SET.has(meta.selectedGameId)) {
      setShelf('classics');
    } else if (shelf === 'classics' && FLAGSHIP_SET.has(meta.selectedGameId)) {
      setShelf('featured');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.selectedGameId]);

  const activeIdx = Math.max(
    0,
    activeShelfGames.findIndex((g) => g.id === selectedGame.id)
  );
  const prevGame =
    activeShelfGames[(activeIdx - 1 + activeShelfGames.length) % activeShelfGames.length];
  const nextGame = activeShelfGames[(activeIdx + 1) % activeShelfGames.length];

  const canStart =
    connectedCount >= selectedGame.minPlayers &&
    connectedCount <= selectedGame.maxPlayers;

  const selectGame = async (gameId: string) => {
    await onUnlockAudio();
    send({ type: 'SELECT_GAME', gameId });
  };

  const stepCarousel = (delta: -1 | 1) => {
    if (activeShelfGames.length === 0) return;
    const nextIdx = (activeIdx + delta + activeShelfGames.length) % activeShelfGames.length;
    void selectGame(activeShelfGames[nextIdx].id);
  };

  // Keyboard Left/Right arrows steer the Hero Carousel directly on PC/TV remotes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (qrExpanded) {
        if (e.key === 'Escape') setQrExpanded(false);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCarousel(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepCarousel(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 360,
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

  const switchShelf = (nextShelf: ShelfId) => {
    setShelf(nextShelf);
    const list =
      nextShelf === 'featured'
        ? featuredGames
        : nextShelf === 'classics'
        ? classicGames
        : GAME_CATALOG;
    if (!list.some((g) => g.id === selectedGame.id) && list[0]) {
      void selectGame(list[0].id);
    }
  };

  const accent = selectedGame.accentColor;

  return (
    <div className="relative flex h-full min-h-[calc(100vh-5rem)] w-full flex-col justify-between overflow-hidden rounded-[2rem] border border-white/10 bg-[#05070e] shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
      {/* FULL-BLEED THEATRICAL BACKDROP CROSSFADING TO SELECTED GAME */}
      <AnimatePresence mode="sync">
        <motion.div
          key={selectedGame.id}
          initial={{ opacity: 0, scale: 1.05 }}
          animate={{ opacity: 1, scale: 1.02 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0"
        >
          <img
            src={getGameCoverUrl(selectedGame.id)}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover opacity-40 blur-md"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 38%, ${accent}38 0%, rgba(5,7,14,0.55) 45%, rgba(5,7,14,0.96) 92%)`
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#05070e]/75 via-transparent to-[#05070e]/95" />
        </motion.div>
      </AnimatePresence>

      {/* TOP BAR: Shelf Switcher + Floating Join Pill & Controls */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-4 px-5 pt-4 sm:px-7">
        {/* Curated Shelf Toggle */}
        <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/65 p-1 backdrop-blur-xl">
          {(
            [
              { id: 'featured', label: `Party Night (${featuredGames.length})`, icon: Sparkles },
              { id: 'classics', label: `More Games (${classicGames.length})`, icon: null },
              { id: 'all', label: `All (${GAME_CATALOG.length})`, icon: null }
            ] as const
          ).map((tab) => {
            const active = shelf === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                data-tv-focus
                onClick={() => switchShelf(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-display text-xs font-extrabold tracking-wide transition-all ${
                  active
                    ? 'text-slate-950 shadow-lg'
                    : 'text-slate-300 hover:text-white'
                }`}
                style={{
                  backgroundColor: active ? accent : undefined
                }}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Floating Top-Right Join Code + Mini QR + Audio */}
        <div className="flex items-center gap-2.5">
          {!audioUnlocked && (
            <button
              type="button"
              data-tv-focus
              onClick={onUnlockAudio}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-400/20 px-4 py-2 font-display text-xs font-extrabold text-amber-200 backdrop-blur-xl hover:bg-amber-400/30"
            >
              <Volume2 className="h-4 w-4" />
              Enable Sound
            </button>
          )}

          <button
            type="button"
            data-tv-focus
            onClick={toggleMute}
            className="tactile-btn flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-slate-950/65 text-slate-200 backdrop-blur-xl hover:border-white/40"
            title={muted ? 'Unmute TV Audio' : 'Mute TV Audio'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
          </button>

          <button
            type="button"
            data-tv-focus
            onClick={() => setQrExpanded(true)}
            className="tactile-btn flex items-center gap-3 rounded-full border border-white/20 bg-slate-950/75 py-1.5 pl-4 pr-2 backdrop-blur-xl transition hover:border-white/50"
            title="Expand QR Code"
          >
            <div className="text-right leading-tight">
              <div className="font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400">
                {window.location.host}
              </div>
              <div className="font-mono text-xl font-black tracking-[0.2em] text-white">
                {meta.code}
              </div>
            </div>
            {qrDataUrl && (
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-white p-0.5">
                <img src={qrDataUrl} alt={`Join ${meta.code}`} className="h-full w-full" />
              </div>
            )}
          </button>
        </div>
      </div>

      {/* CENTER HERO CAROUSEL STAGE */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 px-4 py-3 sm:px-8">
        <div className="relative flex w-full max-w-[1400px] items-center justify-center gap-4 sm:gap-7">
          {/* Left Arrow */}
          <button
            type="button"
            data-tv-focus
            onClick={() => stepCarousel(-1)}
            aria-label="Previous game"
            className="tactile-btn z-20 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-slate-950/70 text-white backdrop-blur-xl transition hover:scale-105 hover:border-white/60 sm:h-14 sm:w-14"
          >
            <ChevronLeft className="h-7 w-7" />
          </button>

          {/* Peeking Previous Card */}
          {activeShelfGames.length > 1 && prevGame && (
            <button
              type="button"
              onClick={() => void selectGame(prevGame.id)}
              className="group relative hidden aspect-[16/9] w-[20%] shrink-0 overflow-hidden rounded-3xl border border-white/15 bg-slate-950 opacity-50 transition-all duration-300 hover:scale-[1.03] hover:opacity-85 lg:block"
              style={{ transform: 'perspective(900px) rotateY(10deg) scale(0.9)' }}
            >
              <img
                src={getGameCoverUrl(prevGame.id)}
                alt={prevGame.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/25 to-transparent" />
              <div className="absolute inset-x-3 bottom-3 truncate text-left font-display text-sm font-extrabold text-white/90">
                {prevGame.name}
              </div>
            </button>
          )}

          {/* GIANT FOCUSED HERO CARD */}
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedGame.id}
              initial={{ opacity: 0.4, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0.3, scale: 0.95, y: -6 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="relative aspect-[16/9] w-full max-w-[680px] overflow-hidden rounded-[2rem] border-2 bg-slate-950 lg:w-[50%]"
              style={{
                borderColor: accent,
                boxShadow: `0 0 65px ${accent}55, 0 28px 70px rgba(0,0,0,0.85)`
              }}
            >
              <img
                src={getGameCoverUrl(selectedGame.id)}
                alt={selectedGame.name}
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(to top, rgba(5,7,14,0.92) 0%, rgba(5,7,14,0.22) 48%, rgba(5,7,14,0.08) 100%)`
                }}
              />

              {/* Top Badges inside Hero Card */}
              <div className="absolute inset-x-5 top-4 flex items-center justify-between gap-2">
                <span
                  className="rounded-full px-3 py-1 font-mono text-[11px] font-black uppercase tracking-widest text-slate-950 shadow-lg"
                  style={{ backgroundColor: accent }}
                >
                  {selectedGame.category === 'party' ? 'Action' : selectedGame.category}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur-md">
                  <Users className="h-3.5 w-3.5" style={{ color: accent }} />
                  {selectedGame.minPlayers}–{selectedGame.maxPlayers} Players
                </span>
              </div>

              {/* Hero Title & Tagline Overlay */}
              <div className="absolute inset-x-6 bottom-5">
                <h1 className="font-display text-3xl font-black tracking-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] sm:text-5xl">
                  {selectedGame.name}
                </h1>
                <p className="mt-1.5 line-clamp-2 max-w-xl text-sm font-medium text-slate-200 drop-shadow sm:text-base">
                  {selectedGame.tagline}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Peeking Next Card */}
          {activeShelfGames.length > 1 && nextGame && (
            <button
              type="button"
              onClick={() => void selectGame(nextGame.id)}
              className="group relative hidden aspect-[16/9] w-[20%] shrink-0 overflow-hidden rounded-3xl border border-white/15 bg-slate-950 opacity-50 transition-all duration-300 hover:scale-[1.03] hover:opacity-85 lg:block"
              style={{ transform: 'perspective(900px) rotateY(-10deg) scale(0.9)' }}
            >
              <img
                src={getGameCoverUrl(nextGame.id)}
                alt={nextGame.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/25 to-transparent" />
              <div className="absolute inset-x-3 bottom-3 truncate text-left font-display text-sm font-extrabold text-white/90">
                {nextGame.name}
              </div>
            </button>
          )}

          {/* Right Arrow */}
          <button
            type="button"
            data-tv-focus
            onClick={() => stepCarousel(1)}
            aria-label="Next game"
            className="tactile-btn z-20 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-slate-950/70 text-white backdrop-blur-xl transition hover:scale-105 hover:border-white/60 sm:h-14 sm:w-14"
          >
            <ChevronRight className="h-7 w-7" />
          </button>
        </div>

        {/* Dot / Mini-Strip Position Indicator */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {activeShelfGames.map((g) => {
            const active = g.id === selectedGame.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-label={g.name}
                title={g.name}
                onClick={() => void selectGame(g.id)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  active ? 'w-8' : 'w-2 bg-white/25 hover:bg-white/55'
                }`}
                style={{ backgroundColor: active ? accent : undefined }}
              />
            );
          })}
        </div>

        {/* GIANT PLAY ACTION CTA */}
        <div className="flex flex-col items-center gap-2 pt-1">
          <button
            type="button"
            data-tv-focus
            disabled={!canStart}
            onClick={async () => {
              await onUnlockAudio();
              send({ type: 'START_GAME' });
            }}
            className={`tactile-btn inline-flex items-center gap-3 rounded-full px-12 py-4 font-display text-2xl font-black tracking-wide transition-all ${
              canStart
                ? 'text-slate-950 hover:scale-[1.03]'
                : 'cursor-not-allowed border border-white/10 bg-slate-900/85 text-slate-400'
            }`}
            style={{
              backgroundColor: canStart ? accent : undefined,
              boxShadow: canStart
                ? `0 0 36px ${accent}90, 0 12px 30px rgba(0,0,0,0.65)`
                : undefined
            }}
          >
            <Play className="h-7 w-7 fill-current" />
            {canStart
              ? 'PLAY NOW'
              : connectedCount < selectedGame.minPlayers
              ? `Need ${selectedGame.minPlayers - connectedCount} More Player${
                  selectedGame.minPlayers - connectedCount === 1 ? '' : 's'
                }`
              : `Max ${selectedGame.maxPlayers} Players`}
          </button>
          <p className="max-w-2xl text-center text-xs text-slate-300/85 sm:text-sm">
            {selectedGame.description}
          </p>
        </div>
      </div>

      {/* BOTTOM FLOATING PLAYER AVATAR DOCK */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-slate-950/70 px-5 py-3.5 backdrop-blur-xl sm:px-7">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          {players.length === 0 ? (
            <span className="text-sm font-medium text-slate-300">
              Scan the QR or enter <strong className="font-mono text-white">{meta.code}</strong> on your phone to join!
            </span>
          ) : (
            players.map((p) => {
              const isVip = p.id === meta.vipPlayerId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-full border-2 py-1 pl-1.5 pr-3 transition-opacity ${
                    p.connected ? 'opacity-100' : 'opacity-40'
                  }`}
                  style={{
                    borderColor: p.color,
                    backgroundColor: `${p.color}20`,
                    boxShadow: p.connected ? `0 0 16px ${p.color}33` : undefined
                  }}
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-full text-lg shadow-inner"
                    style={{ backgroundColor: `${p.color}35` }}
                  >
                    {p.avatar}
                  </span>
                  <span className="font-display text-sm font-extrabold text-white">
                    {p.name}
                  </span>
                  {p.isBot && (
                    <Bot className="h-3.5 w-3.5 text-cyan-300" aria-label="Bot" />
                  )}
                  {isVip && (
                    <Crown className="h-3.5 w-3.5 text-amber-300" aria-label="VIP" />
                  )}
                  {(meta.winsByPlayer?.[p.id] ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      <Trophy className="h-2.5 w-2.5" />
                      {meta.winsByPlayer![p.id]}
                    </span>
                  )}
                  {p.isBot && (
                    <button
                      type="button"
                      onClick={() => send({ type: 'REMOVE_BOT', botId: p.id })}
                      className="rounded-full p-0.5 text-slate-300 hover:bg-rose-500/25 hover:text-rose-200"
                      title={`Remove ${p.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}

          {players.length < Math.min(12, selectedGame.maxPlayers) && (
            <button
              type="button"
              data-tv-focus
              onClick={() => send({ type: 'ADD_BOT' })}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-full border border-dashed border-white/30 bg-white/5 px-3.5 py-2 font-mono text-xs font-bold text-slate-200 hover:border-cyan-400 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Bot
            </button>
          )}
        </div>

        {/* Bot Skill Pill (only shown when bots are seated) */}
        {players.some((p) => p.isBot) && (
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-slate-900/90 p-1">
            {(['easy', 'normal', 'smart'] as const).map((lvl) => {
              const active = (meta.botDifficulty ?? 'normal') === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  data-tv-focus
                  onClick={() => send({ type: 'SET_BOT_DIFFICULTY', difficulty: lvl })}
                  className={`rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase transition ${
                    active ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* EXPANDED QR MODAL */}
      <AnimatePresence>
        {qrExpanded && qrDataUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setQrExpanded(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="flex flex-col items-center rounded-[2rem] border border-white/20 bg-slate-900 p-8 text-center shadow-2xl"
            >
              <div className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-slate-400">
                {window.location.host}
              </div>
              <div className="mt-2 font-mono text-6xl font-black tracking-[0.22em] text-white">
                {meta.code}
              </div>
              <div className="mt-5 overflow-hidden rounded-3xl border-8 border-white bg-white p-2">
                <img src={qrDataUrl} alt={`Join ${meta.code}`} className="h-64 w-64" />
              </div>
              <button
                type="button"
                onClick={() => setQrExpanded(false)}
                className="tactile-btn mt-6 rounded-full border border-white/20 bg-slate-800 px-6 py-2.5 font-display text-sm font-bold text-white hover:border-cyan-400"
              >
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
