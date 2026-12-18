import React from 'react';
import { motion } from 'framer-motion';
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
}

/**
 * Reusable mobile touch card-hand for Uno, Monopoly Deal, and Exploding Babes.
 */
export const CardHand: React.FC<CardHandProps> = ({ cards, onPlayCard }) => {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {cards.map((card) => (
        <motion.button
          key={card.id}
          whileTap={card.playable ? { scale: 0.96 } : undefined}
          disabled={!card.playable}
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
              className="mb-2 h-24 w-full rounded-xl object-cover object-[50%_20%]"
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
      ))}
    </div>
  );
};
