import type { CSSProperties } from 'react';

export type RingTone = 'primary' | 'green' | 'amber' | 'weak' | 'accent' | 'muted';

export interface ProgressRingProps {
  /** Percentage 0..100 */
  value: number;
  label?: string;
  sublabel?: string;
  centerText?: string;
  size?: number;
  strokeWidth?: number;
  tone?: RingTone;
  ariaLabel?: string;
  /** Render only the SVG ring without side label metadata */
  compact?: boolean;
}

export function ProgressRing({
  value,
  label,
  sublabel,
  centerText,
  size = 68,
  strokeWidth = 7,
  tone = 'primary',
  ariaLabel,
  compact = false,
}: ProgressRingProps) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const target = circ * (1 - pct / 100);
  const display = centerText ?? `${Math.round(pct)}%`;
  const a11y = ariaLabel ?? (label ? `${label}: ${display}` : display);
  const fontSize = size <= 48 ? '0.6875rem' : size >= 84 ? '1.25rem' : '0.95rem';

  const ring = (
    <div className="ring-svg-wrap" style={{ width: size, height: size }}>
      <svg
        className="ring-svg"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={a11y}
      >
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={strokeWidth} />
        <circle
          className={`ring-fill tone-${tone}`}
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={strokeWidth}
          strokeDasharray={circ}
          style={{ '--ring-circ': `${circ}`, '--ring-target': `${target}` } as CSSProperties}
        />
      </svg>
      <span className="ring-center" style={{ fontSize }} aria-hidden="true">
        {display}
      </span>
    </div>
  );

  if (compact || !label) return ring;

  return (
    <div className="ring-widget">
      {ring}
      <div className="ring-meta">
        <span className="ring-label">{label}</span>
        {sublabel && <span className="ring-sub">{sublabel}</span>}
      </div>
    </div>
  );
}
