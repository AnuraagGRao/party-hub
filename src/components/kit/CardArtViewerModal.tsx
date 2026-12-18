import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, X } from 'lucide-react';
import { triggerHaptic } from '../../lib/pwa.ts';

export interface InspectedCardData {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  accentColor: string;
  imageUrl?: string;
  fallbackImageUrl?: string;
  playable?: boolean;
  actionLabel?: string;
  censored?: boolean;
}

interface CardArtViewerModalProps {
  card: InspectedCardData | null;
  onClose: () => void;
  onPlay?: (cardId: string) => void;
}

export const CardArtViewerModal: React.FC<CardArtViewerModalProps> = ({
  card,
  onClose,
  onPlay
}) => {
  const [useFallback, setUseFallback] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setUseFallback(false);
    setImgFailed(false);
  }, [card?.id, card?.imageUrl]);

  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, onClose]);

  const activeUrl = card
    ? useFallback && card.fallbackImageUrl
      ? card.fallbackImageUrl
      : card.imageUrl
    : undefined;

  return (
    <AnimatePresence>
      {card && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.92, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border-2 bg-slate-900 shadow-card"
            style={{
              borderColor: card.accentColor,
              boxShadow: `0 0 40px -10px ${card.accentColor}88`
            }}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close card viewer"
              className="absolute right-3 top-3 z-20 rounded-full border border-slate-700/80 bg-slate-950/85 p-2 text-slate-200 backdrop-blur-sm hover:border-white hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative flex w-full items-center justify-center bg-slate-950">
              {activeUrl && !imgFailed ? (
                <img
                  src={activeUrl}
                  alt={card.title}
                  onError={() => {
                    if (card.fallbackImageUrl && !useFallback) {
                      setUseFallback(true);
                    } else {
                      setImgFailed(true);
                    }
                  }}
                  className={`max-h-[62vh] w-full object-contain ${
                    card.censored ? 'blur-xl scale-105' : ''
                  }`}
                />
              ) : (
                <div className="flex aspect-[2/3] max-h-[55vh] w-full items-center justify-center text-sm text-slate-500">
                  No card art
                </div>
              )}

              {card.censored && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
                  <div className="w-[115%] -rotate-6 border-y-2 border-pink-400 bg-slate-950/95 py-2 text-center shadow-lg">
                    <span className="font-mono text-sm font-black uppercase tracking-[0.25em] text-pink-400">
                      [ CENSORED FOR TV ]
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 p-4">
              <div>
                {card.badge && (
                  <span
                    className="mb-1.5 inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-950"
                    style={{ backgroundColor: card.accentColor }}
                  >
                    {card.badge}
                  </span>
                )}
                <h3 className="font-display text-xl font-extrabold text-white">
                  {card.title}
                </h3>
                {card.subtitle && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {card.subtitle}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                {card.playable && onPlay && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      const id = card.id;
                      onClose();
                      onPlay(id);
                    }}
                    className="tactile-btn flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 font-display text-sm font-black uppercase tracking-wider text-slate-950"
                    style={{ backgroundColor: card.accentColor }}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {card.actionLabel ?? 'Play Card'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={`rounded-2xl border border-slate-700 bg-slate-950 py-3 font-display text-sm font-bold text-slate-200 hover:border-slate-500 ${
                    card.playable && onPlay ? 'px-4' : 'w-full'
                  }`}
                >
                  Close
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
