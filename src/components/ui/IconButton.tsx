import type { ReactNode } from 'react';

export interface IconButtonProps {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'ghost' | 'surface' | 'danger' | 'primary';
  active?: boolean;
  badge?: number;
  className?: string;
  type?: 'button' | 'submit';
  ariaCurrent?: 'page';
  autoFocus?: boolean;
}

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  variant = 'ghost',
  active,
  badge,
  className = '',
  type = 'button',
  ariaCurrent,
  autoFocus,
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`icon-btn v-${variant}${active ? ' active' : ''}${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={label}
      aria-current={ariaCurrent}
      disabled={disabled}
      onClick={onClick}
      autoFocus={autoFocus}
    >
      <span aria-hidden="true" style={{ display: 'inline-flex' }}>
        {icon}
      </span>
      {badge !== undefined && badge > 0 && (
        <span className="icon-btn-badge" aria-hidden="true">
          {badge}
        </span>
      )}
    </button>
  );
}
