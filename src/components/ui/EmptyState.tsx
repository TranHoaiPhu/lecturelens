import type { ReactNode } from 'react';

export interface EmptyStateProps {
  illustration?: string;
  illustrationWidth?: number;
  illustrationHeight?: number;
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: ReactNode;
    disabled?: boolean;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
    icon?: ReactNode;
    disabled?: boolean;
  };
}

export function EmptyState({
  illustration,
  illustrationWidth = 560,
  illustrationHeight = 560,
  icon,
  title,
  description,
  action,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="empty-state">
      {illustration ? (
        <img
          src={illustration}
          alt=""
          width={illustrationWidth}
          height={illustrationHeight}
          loading="lazy"
          decoding="async"
          className="empty-state-art"
        />
      ) : (
        icon && (
          <div className="empty-state-icon" aria-hidden="true">
            {icon}
          </div>
        )
      )}
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {(action || secondaryAction) && (
        <div className="empty-state-actions">
          {action && (
            <button type="button" className="btn primary" onClick={action.onClick} disabled={action.disabled}>
              {action.icon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{action.icon}</span>}
              {action.label}
            </button>
          )}
          {secondaryAction && (
            <button type="button" className="btn" onClick={secondaryAction.onClick} disabled={secondaryAction.disabled}>
              {secondaryAction.icon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{secondaryAction.icon}</span>}
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
