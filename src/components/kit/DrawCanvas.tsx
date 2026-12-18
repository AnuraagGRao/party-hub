import React, { useRef, useState } from 'react';

export interface StrokePoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  color: string;
  points: StrokePoint[];
}

interface DrawCanvasProps {
  color: string;
  existingStrokes?: DrawStroke[];
  disabled?: boolean;
  onSubmitStroke: (stroke: DrawStroke) => void;
  onPreviewStroke?: (points: StrokePoint[]) => void;
}

/**
 * Reusable normalized (0..1000) touch/pointer stroke canvas for drawing party games (Fake Artist).
 */
export const DrawCanvas: React.FC<DrawCanvasProps> = ({
  color,
  existingStrokes = [],
  disabled,
  onSubmitStroke,
  onPreviewStroke
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activePoints, setActivePoints] = useState<StrokePoint[] | null>(null);
  const lastPreviewAtRef = useRef<number>(0);

  const toNormalized = (clientX: number, clientY: number): StrokePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = Math.round(((clientX - rect.left) / rect.width) * 1000);
    const y = Math.round(((clientY - rect.top) / rect.height) * 1000);
    return {
      x: Math.max(0, Math.min(1000, x)),
      y: Math.max(0, Math.min(1000, y))
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPt = [toNormalized(e.clientX, e.clientY)];
    setActivePoints(startPt);
    lastPreviewAtRef.current = performance.now();
    onPreviewStroke?.(startPt);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activePoints || disabled) return;
    const pt = toNormalized(e.clientX, e.clientY);
    const last = activePoints[activePoints.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 8 && activePoints.length < 300) {
      const next = [...activePoints, pt];
      setActivePoints(next);
      const now = performance.now();
      if (onPreviewStroke && now - lastPreviewAtRef.current >= 70) {
        lastPreviewAtRef.current = now;
        onPreviewStroke(next);
      }
    }
  };

  const finishStroke = () => {
    if (!activePoints || activePoints.length === 0) {
      setActivePoints(null);
      return;
    }
    const points =
      activePoints.length === 1
        ? [activePoints[0], { x: activePoints[0].x + 2, y: activePoints[0].y + 2 }]
        : activePoints;
    setActivePoints(null);
    onSubmitStroke({ color, points });
  };

  const toPath = (pts: StrokePoint[]) =>
    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-slate-700 bg-slate-950 shadow-inner">
      <svg
        ref={svgRef}
        viewBox="0 0 1000 1000"
        className={`h-full w-full touch-none ${disabled ? 'opacity-65' : 'cursor-crosshair'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      >
        {existingStrokes.map((s, idx) => (
          <path
            key={idx}
            d={toPath(s.points)}
            fill="none"
            stroke={s.color}
            strokeWidth={14}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {activePoints && (
          <path
            d={toPath(activePoints)}
            fill="none"
            stroke={color}
            strokeWidth={16}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
};
