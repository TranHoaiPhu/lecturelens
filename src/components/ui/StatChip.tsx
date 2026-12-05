import type { ReactNode } from 'react';

export type ChipTone = 'neutral' | 'primary' | 'accent' | 'green' | 'amber' | 'weak';

export interface StatChipProps {
  icon?: ReactNode;
  value?: string | number;
  label: string;
  tone?: ChipTone;
  title?: string;
  className?: string;
  'data-ai-status'?: string;
}

export function StatChip({
  icon,
  value,
  label,
  tone = 'neutral',
  title,
  className = '',
  'data-ai-status': aiStatus,
}: StatChipProps) {
  return (
    <span
      className={`stat-chip tone-${tone}${className ? ` ${className}` : ''}`}
      title={title}
      data-ai-status={aiStatus}
    >
      {icon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{icon}</span>}
      {value !== undefined && <strong>{value}</strong>}
      <span>{label}</span>
    </span>
  );
}
