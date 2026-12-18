import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Player } from '../../../shared/protocol.ts';

interface TurnBannerProps {
  player: Player | undefined;
  subtitle?: string;
}

export const TurnBanner: React.FC<TurnBannerProps> = ({ player, subtitle }) => {
  if (!player) return null;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${player.id}-${subtitle ?? ''}`}
        initial={{ opacity: 0, y: -8, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.97 }}
        transition={{ duration: 0.22 }}
        className="flex items-center gap-4 rounded-2xl border border-slate-700/70 bg-slate-900/85 px-5 py-3 shadow-card backdrop-blur-md"
        style={{
          borderColor: `${player.color}66`,
          boxShadow: `0 0 26px ${player.color}22`
        }}
      >
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl font-bold"
          style={{
            backgroundColor: `${player.color}25`,
            border: `2px solid ${player.color}`
          }}
        >
          {player.avatar}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: player.color }}
            />
            <span className="truncate font-display text-xl font-bold tracking-tight text-white">
              {player.name}&apos;s Turn
            </span>
          </div>
          {subtitle && (
            <p className="truncate text-sm text-slate-300">{subtitle}</p>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
