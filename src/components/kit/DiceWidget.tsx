import React from 'react';
import { motion } from 'framer-motion';

const PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

interface DiceWidgetProps {
  value: number | null;
  accentColor?: string;
  size?: 'sm' | 'lg';
}

export const DiceWidget: React.FC<DiceWidgetProps> = ({
  value,
  accentColor = '#22d3ee',
  size = 'lg'
}) => {
  const pips = value ? PIP_POSITIONS[value] ?? [] : [];
  const boxClass = size === 'lg' ? 'h-24 w-24 rounded-3xl p-3.5' : 'h-14 w-14 rounded-2xl p-2';
  const dotClass = size === 'lg' ? 'h-3.5 w-3.5' : 'h-2 w-2';

  return (
    <motion.div
      key={value ?? 'empty'}
      initial={value ? { rotate: -24, scale: 0.75 } : { scale: 1 }}
      animate={{ rotate: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 18 }}
      className={`${boxClass} grid grid-cols-3 grid-rows-3 place-items-center border-2 bg-slate-900 shadow-card`}
      style={{
        borderColor: value ? accentColor : '#334155',
        boxShadow: value ? `0 0 28px ${accentColor}38` : undefined
      }}
    >
      {value ? (
        Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`${dotClass} rounded-full transition-opacity ${
              pips.includes(idx) ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ backgroundColor: value === 6 ? '#fbbf24' : '#f8fafc' }}
          />
        ))
      ) : (
        <span className="col-span-3 row-span-3 font-mono text-2xl font-bold text-slate-500">
          ?
        </span>
      )}
    </motion.div>
  );
};
