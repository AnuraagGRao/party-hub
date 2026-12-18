import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { motion } from 'framer-motion';
import { Trophy, RotateCcw } from 'lucide-react';
import type { Player } from '../../../shared/protocol.ts';

interface ResultPodiumProps {
  winners: string[];
  players: Player[];
  summary?: string;
  onReturnToLobby?: () => void;
  isHost?: boolean;
}

export const ResultPodium: React.FC<ResultPodiumProps> = ({
  winners,
  players,
  summary,
  onReturnToLobby,
  isHost
}) => {
  useEffect(() => {
    if (!isHost) return;
    confetti({
      particleCount: 90,
      spread: 80,
      origin: { y: 0.55 }
    });
  }, [isHost]);

  const winnerPlayers = winners
    .map((id) => players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      className="mx-auto flex max-w-2xl flex-col items-center rounded-3xl border border-amber-400/40 bg-slate-900/90 p-8 text-center shadow-card backdrop-blur-xl"
    >
      <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-amber-400/15 text-amber-300 ring-2 ring-amber-400/40">
        <Trophy className="h-10 w-10" />
      </div>
      <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
        {winnerPlayers.length > 1 ? 'Co-Champions!' : 'Victory!'}
      </h2>

      <div className="mt-5 flex flex-wrap justify-center gap-4">
        {winnerPlayers.map((w) => (
          <div
            key={w.id}
            className="flex items-center gap-3 rounded-2xl border px-5 py-3"
            style={{
              borderColor: w.color,
              backgroundColor: `${w.color}20`
            }}
          >
            <span className="text-3xl">{w.avatar}</span>
            <span className="font-display text-2xl font-bold text-white">{w.name}</span>
          </div>
        ))}
      </div>

      {summary && <p className="mt-4 text-base text-slate-300">{summary}</p>}

      {onReturnToLobby && (
        <button
          data-tv-focus
          onClick={onReturnToLobby}
          className="tactile-btn mt-7 inline-flex items-center gap-2 rounded-2xl bg-cyan-400 px-7 py-3.5 font-display text-lg font-bold text-slate-950 shadow-neon hover:bg-cyan-300"
        >
          <RotateCcw className="h-5 w-5" />
          Back to Lobby
        </button>
      )}
    </motion.div>
  );
};
