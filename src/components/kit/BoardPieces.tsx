import React from 'react';
import type { Orientation, ShipId } from '../../../shared/games/battleship/types.ts';

interface BoardPawn3DProps {
  color: string;
  label?: string | number;
  highlight?: boolean;
  sizeClass?: string;
}

/**
 * Tactile glossy 3D beveled tabletop pawn token with rim highlight,
 * inner dish, contact shadow, and optional numeral label.
 */
export const BoardPawn3D: React.FC<BoardPawn3DProps> = ({
  color,
  label,
  highlight = false,
  sizeClass = 'h-full w-full'
}) => {
  return (
    <div className={`relative flex items-center justify-center ${sizeClass}`}>
      {highlight && (
        <span
          className="absolute inset-[-18%] animate-ping rounded-full opacity-55"
          style={{ backgroundColor: color }}
        />
      )}
      <svg viewBox="0 0 64 64" className="h-full w-full overflow-visible drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)]">
        <defs>
          <radialGradient id={`pawn-body-${color.replace('#', '')}`} cx="32%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="28%" stopColor={color} stopOpacity="1" />
            <stop offset="82%" stopColor={color} stopOpacity="0.92" />
            <stop offset="100%" stopColor="#070910" stopOpacity="0.72" />
          </radialGradient>
          <linearGradient id={`pawn-rim-${color.replace('#', '')}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.55" />
          </linearGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx="32" cy="58" rx="22" ry="6" fill="rgba(0,0,0,0.45)" />

        {/* Outer bevel base */}
        <circle
          cx="32"
          cy="32"
          r="27"
          fill={`url(#pawn-body-${color.replace('#', '')})`}
          stroke={highlight ? '#ffffff' : `url(#pawn-rim-${color.replace('#', '')})`}
          strokeWidth={highlight ? '4' : '3'}
        />

        {/* Recessed inner ring */}
        <circle
          cx="32"
          cy="31"
          r="19"
          fill={color}
          fillOpacity="0.28"
          stroke="rgba(7,9,16,0.42)"
          strokeWidth="2.5"
        />

        {/* Glossy curved top specular highlight */}
        <ellipse
          cx="25"
          cy="19"
          rx="10"
          ry="5"
          transform="rotate(-24 25 19)"
          fill="rgba(255,255,255,0.52)"
        />

        {/* Optional crisp center numeral */}
        {label !== undefined && (
          <text
            x="32"
            y="38.5"
            textAnchor="middle"
            fontSize="24"
            fontWeight="900"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fill="#070910"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1"
            paintOrder="stroke"
          >
            {label}
          </text>
        )}
      </svg>
    </div>
  );
};

/**
 * Beveled golden star tile inlay for Ludo safe squares.
 */
export const SafeStarInlay: React.FC<{ className?: string }> = ({
  className = 'h-4/5 w-4/5'
}) => (
  <svg viewBox="0 0 48 48" className={`${className} drop-shadow-[0_1px_4px_rgba(251,191,36,0.45)]`}>
    <defs>
      <linearGradient id="ludo-star-gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="45%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#b45309" />
      </linearGradient>
    </defs>
    <polygon
      points="24,5 29.6,17.2 43,18.7 32.9,27.8 35.8,41 24,34.2 12.2,41 15.1,27.8 5,18.7 18.4,17.2"
      fill="url(#ludo-star-gold)"
      fillOpacity="0.9"
      stroke="#fef3c7"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Classic 4-triangle center home goal emblem for Ludo with central golden crown.
 */
export const LudoGoalTriangles: React.FC<{
  colors: Record<number, string>;
}> = ({ colors }) => (
  <svg viewBox="0 0 120 120" className="h-full w-full">
    <defs>
      <linearGradient id="goal-crown" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="55%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#b45309" />
      </linearGradient>
      <radialGradient id="goal-medallion" cx="40%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#1e293b" />
        <stop offset="100%" stopColor="#070910" />
      </radialGradient>
    </defs>
    {/* Left (corner 0) */}
    <polygon points="0,0 60,60 0,120" fill={colors[0]} fillOpacity="0.82" stroke="#0b1020" strokeWidth="2.5" />
    {/* Top (corner 1) */}
    <polygon points="0,0 120,0 60,60" fill={colors[1]} fillOpacity="0.82" stroke="#0b1020" strokeWidth="2.5" />
    {/* Right (corner 2) */}
    <polygon points="120,0 120,120 60,60" fill={colors[2]} fillOpacity="0.82" stroke="#0b1020" strokeWidth="2.5" />
    {/* Bottom (corner 3) */}
    <polygon points="0,120 120,120 60,60" fill={colors[3]} fillOpacity="0.82" stroke="#0b1020" strokeWidth="2.5" />
    {/* Subtle glossy bevel lines */}
    <polygon points="0,0 120,0 120,120 0,120" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="4" />
    {/* Central medallion + crown */}
    <circle cx="60" cy="60" r="26" fill="url(#goal-medallion)" stroke="#fbbf24" strokeWidth="3.5" />
    <path
      d="M44 69 L41 51 L51 58 L60 45 L69 58 L79 51 L76 69 Z M45 73 H75 V77 H45 Z"
      fill="url(#goal-crown)"
      stroke="#fef3c7"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Top-down naval silhouette SVG for Battleship sunk ships.
 */
export const BattleshipHullSvg: React.FC<{
  shipId: ShipId;
  length: number;
  orientation: Orientation;
}> = ({ shipId, length, orientation }) => {
  const isHorizontal = orientation === 'H';
  const w = isHorizontal ? length * 100 : 100;
  const h = isHorizontal ? 100 : length * 100;
  const hullLen = length * 100 - 16;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="pointer-events-none h-full w-full drop-shadow-[0_0_8px_rgba(251,113,133,0.45)]"
    >
      <g
        transform={
          isHorizontal
            ? `translate(8, 18)`
            : `translate(82, 8) rotate(90)`
        }
      >
        {/* Tapered steel hull */}
        <path
          d={`M 18 0 L ${hullLen - 28} 0 Q ${hullLen} 32 ${hullLen - 28} 64 L 18 64 Q 0 54 0 32 Q 0 10 18 0 Z`}
          fill="#1e293b"
          stroke="#fb7185"
          strokeWidth="3.5"
        />
        {/* Inner deck */}
        <path
          d={`M 24 8 L ${hullLen - 34} 8 Q ${hullLen - 14} 32 ${hullLen - 34} 56 L 24 56 Q 10 48 10 32 Q 10 16 24 8 Z`}
          fill="#334155"
          opacity="0.85"
        />
        {/* Carrier runway markings */}
        {shipId === 'carrier' && (
          <>
            <line x1="32" y1="32" x2={hullLen - 40} y2="32" stroke="#f8fafc" strokeDasharray="16 12" strokeWidth="3" opacity="0.55" />
            <rect x={hullLen * 0.45} y="6" width="54" height="18" rx="4" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
          </>
        )}
        {/* Submarine conning tower */}
        {shipId === 'submarine' && (
          <ellipse cx={hullLen * 0.52} cy="32" rx="34" ry="13" fill="#0f172a" stroke="#94a3b8" strokeWidth="2.5" />
        )}
        {/* Gun turrets / bridge */}
        {shipId !== 'carrier' && shipId !== 'submarine' && (
          <>
            <rect x={hullLen * 0.36} y="16" width={hullLen * 0.28} height="32" rx="6" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
            <circle cx={hullLen * 0.22} cy="32" r="10" fill="#475569" stroke="#e2e8f0" strokeWidth="2" />
            <line x1={hullLen * 0.22} y1="32" x2={hullLen * 0.08} y2="32" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
            <circle cx={hullLen * 0.78} cy="32" r="10" fill="#475569" stroke="#e2e8f0" strokeWidth="2" />
            <line x1={hullLen * 0.78} y1="32" x2={hullLen * 0.92} y2="32" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
          </>
        )}
      </g>
    </svg>
  );
};

export const RadarHitMarker: React.FC = () => (
  <svg viewBox="0 0 40 40" className="h-[78%] w-[78%] drop-shadow-[0_0_8px_rgba(249,115,22,0.85)]">
    <circle cx="20" cy="20" r="15" fill="rgba(244,63,94,0.28)" stroke="#fb7185" strokeWidth="2" />
    <circle cx="20" cy="20" r="8" fill="#fb923c" />
    <circle cx="17" cy="17" r="3" fill="#fef08a" />
  </svg>
);

export const RadarMissMarker: React.FC = () => (
  <svg viewBox="0 0 40 40" className="h-[68%] w-[68%]">
    <circle cx="20" cy="20" r="13" fill="none" stroke="rgba(186,230,253,0.38)" strokeWidth="2" />
    <circle cx="20" cy="20" r="5" fill="#e0f2fe" fillOpacity="0.85" />
  </svg>
);
