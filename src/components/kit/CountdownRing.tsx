import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';

interface CountdownRingProps {
  alarmAt: number | null;
  label?: string;
}

export const CountdownRing: React.FC<CountdownRingProps> = ({ alarmAt, label }) => {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!alarmAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((alarmAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => clearInterval(id);
  }, [alarmAt]);

  if (secondsLeft === null) return null;

  const urgent = secondsLeft <= 8;

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-sm font-bold transition-colors ${
        urgent
          ? 'animate-pulse border-rose-500/80 bg-rose-500/15 text-rose-300'
          : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
      }`}
    >
      <Timer className="h-4 w-4" />
      <span>
        {label ? `${label} ` : ''}
        {secondsLeft}s
      </span>
    </div>
  );
};
