// components/features/ReadinessGauge.tsx
//
// PRD §6.3 — the signature "Career Readiness Score" number that lives on the
// dashboard. Circular SVG gauge with an animated stroke-dashoffset sweep.
// Color shifts through cream → amber as the score climbs.

'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';

type Props = {
  score: number; // 0-100
  label?: string; // subtitle under the number (e.g. "for Data Scientist")
  size?: number; // px (default 176)
  /** Shown below the score — optional one-liner */
  hint?: string;
};

export default function ReadinessGauge({
  score,
  label,
  size = 176,
  hint,
}: Props) {
  const circleRef = useRef<SVGCircleElement>(null);
  const numberRef = useRef<HTMLSpanElement>(null);

  // Geometry
  const stroke = Math.max(6, Math.round(size * 0.05));
  const radius = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;

  const clamped = Math.max(0, Math.min(100, score));

  // Animated stroke reveal + counting number
  useEffect(() => {
    if (!circleRef.current || !numberRef.current) return;
    const offset = circumference * (1 - clamped / 100);

    gsap.fromTo(
      circleRef.current,
      { strokeDashoffset: circumference },
      {
        strokeDashoffset: offset,
        duration: 1.1,
        ease: 'expo.out',
      },
    );

    const obj = { n: 0 };
    gsap.to(obj, {
      n: clamped,
      duration: 1.1,
      ease: 'expo.out',
      onUpdate: () => {
        if (numberRef.current) numberRef.current.textContent = Math.round(obj.n).toString();
      },
    });
  }, [clamped, circumference]);

  const scoreColor =
    clamped >= 70 ? '#FF6B1A' : clamped >= 40 ? '#D97706' : '#6B6B6B';

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
        >
          {/* Background track */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#E5E0D8"
            strokeWidth={stroke}
          />
          {/* Progress stroke */}
          <circle
            ref={circleRef}
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={scoreColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference}
            style={{ transition: 'stroke 300ms ease' }}
          />
        </svg>

        {/* Centered number */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span
            ref={numberRef}
            className="font-display italic leading-none"
            style={{ fontSize: Math.round(size * 0.32), color: scoreColor }}
          >
            0
          </span>
          <span className="text-xs font-mono text-ink-100 mt-0.5">/ 100</span>
        </div>
      </div>

      {label && (
        <p className="text-xs text-ink-100 mt-4 text-center max-w-[18ch]">{label}</p>
      )}
      {hint && (
        <p className="text-xs text-ink font-medium mt-1 text-center max-w-[24ch]">{hint}</p>
      )}
    </div>
  );
}
