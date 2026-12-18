import React from 'react';
import { Check } from 'lucide-react';
import type { Player } from '../../../shared/protocol.ts';
import { triggerHaptic } from '../../lib/pwa.ts';

interface VoteGridProps {
  candidates: Player[];
  selectedId: string | null;
  onVote: (targetPlayerId: string) => void;
  disabled?: boolean;
  excludeSelfId?: string;
}

export const VoteGrid: React.FC<VoteGridProps> = ({
  candidates,
  selectedId,
  onVote,
  disabled,
  excludeSelfId
}) => {
  const list = excludeSelfId
    ? candidates.filter((c) => c.id !== excludeSelfId)
    : candidates;

  return (
    <div className="grid grid-cols-2 gap-3">
      {list.map((p) => {
        const selected = selectedId === p.id;
        return (
          <button
            key={p.id}
            disabled={disabled}
            onClick={() => {
              triggerHaptic('tap');
              onVote(p.id);
            }}
            className={`tactile-btn flex items-center justify-between gap-2 rounded-2xl border p-3.5 text-left transition-all ${
              selected
                ? 'border-cyan-400 bg-cyan-400/20 shadow-neon'
                : 'border-slate-700/80 bg-slate-900/80 hover:border-slate-500'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl"
                style={{
                  backgroundColor: `${p.color}25`,
                  border: `1.5px solid ${p.color}`
                }}
              >
                {p.avatar}
              </span>
              <span className="truncate font-semibold text-white">{p.name}</span>
            </div>
            {selected && <Check className="h-5 w-5 shrink-0 text-cyan-300" />}
          </button>
        );
      })}
    </div>
  );
};
