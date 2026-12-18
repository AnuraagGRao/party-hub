import React from 'react';
import { motion } from 'framer-motion';
import { Maximize2 } from 'lucide-react';
import { triggerHaptic } from '../../lib/pwa.ts';

export interface CardHandItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  accentColor: string;
  imageUrl?: string;
  fallbackImageUrl?: string;
  playable: boolean;
}

interface CardHandProps {
  cards: CardHandItem[];
  onPlayCard: (cardId: string) => void;
  onInspectCard?: (cardId: string) => void;
}

/**
 * Reusable mobile touch card-hand for Uno, Monopoly Deal, and Exploding Babes.
 * When cards carry artwork and onInspectCard is provided, renders full-bleed 2:3 cards
 * and opens the full-screen art viewer on tap.
 */
export const CardHand: React.FC<CardHandProps> = ({
  cards,
  onPlayCard,
  onInspectCard
}) => {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {cards.map((card) => {
        const hasArt = Boolean(card.imageUrl);
        const allowTap = Boolean(onInspectCard) || card.playable;

        if (hasArt && onInspectCard) {
          return (
            <motion.button
              key={card.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                triggerHaptic('tap');
                onInspectCard(card.id);
              }}
              className={`group relative aspect-[2/3] w-full overflow-hidden rounded-2xl border text-left transition-all ${
                card.playable
                  ? 'bg-slate-950 shadow-card hover:-translate-y-0.5'
                  : 'border-slate-800 bg-slate-950 opacity-75'
              }`}
              style={{
                borderColor: card.playable ? card.accentColor : undefined,
                boxShadow: card.playable
                  ? `0 8px 22px -10px ${card.accentColor}77`
                  : undefined
              }}
            >
              <img
                src={card.imageUrl}
                alt={card.title}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (card.fallbackImageUrl && img.dataset.fallbackApplied !== '1') {
                    img.dataset.fallbackApplied = '1';
                    img.src = card.fallbackImageUrl;
                  } else {
                    img.style.display = 'none';
                  }
                }}
                className="h-full w-full object-contain bg-slate-950"
              />

              <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/75 text-slate-200 backdrop-blur-sm">
                <Maximize2 className="h-3.5 w-3.5" />
              </span>

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent p-2.5 pt-10">
                {card.badge && (
                  <span
                    className="mb-1 inline-block rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-950"
                    style={{ backgroundColor: card.accentColor }}
                  >
                    {card.badge}
                  </span>
                )}
                <div className="truncate font-display text-sm font-extrabold leading-snug text-white">
                  {card.title}
                </div>
                {card.subtitle && (
                  <p className="mt-0.5 line-clamp-1 text-[11px] leading-tight text-slate-300">
                    {card.subtitle}
                  </p>
                )}
              </div>
            </motion.button>
          );
        }

        return (
          <motion.button
            key={card.id}
            type="button"
            whileTap={allowTap ? { scale: 0.96 } : undefined}
            disabled={!allowTap}
            onClick={() => {
              triggerHaptic('tap');
              onPlayCard(card.id);
            }}
            className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3 text-left transition-all ${
              card.playable
                ? 'bg-slate-900/95 shadow-card hover:-translate-y-0.5'
                : 'border-slate-800 bg-slate-950/70 opacity-50'
            }`}
            style={{
              borderColor: card.playable ? card.accentColor : undefined,
              boxShadow: card.playable ? `0 8px 22px -10px ${card.accentColor}66` : undefined
            }}
          >
            {card.imageUrl && (
              <img
                src={card.imageUrl}
                alt={card.title}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (card.fallbackImageUrl && img.dataset.fallbackApplied !== '1') {
                    img.dataset.fallbackApplied = '1';
                    img.src = card.fallbackImageUrl;
                  } else {
                    img.style.display = 'none';
                  }
                }}
                className="mb-2 aspect-[2/3] w-full rounded-xl bg-slate-950 object-contain"
              />
            )}
            <div>
              {card.badge && (
                <span
                  className="mb-1 inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-950"
                  style={{ backgroundColor: card.accentColor }}
                >
                  {card.badge}
                </span>
              )}
              <div className="font-display text-sm font-bold leading-snug text-white">
                {card.title}
              </div>
              {card.subtitle && (
                <p className="mt-1 text-xs leading-tight text-slate-400">
                  {card.subtitle}
                </p>
              )}
            </div>
          </motion.button>
        );
      })}
    </div>
  );
};
