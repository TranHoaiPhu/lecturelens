import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: number;
  id?: string;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  mode?: 'radiogroup' | 'tablist';
  size?: 'sm' | 'md';
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  mode = 'radiogroup',
  size = 'md',
  className = '',
}: SegmentedProps<T>) {
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const isTablist = mode === 'tablist';

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    if (next === -1) return;
    e.preventDefault();
    onChange(options[next].value);
    btnRefs.current[next]?.focus();
  }

  return (
    <div
      className={`segmented${size === 'sm' ? ' sm' : ''}${className ? ` ${className}` : ''}`}
      role={isTablist ? 'tablist' : 'radiogroup'}
      aria-label={ariaLabel}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            id={opt.id}
            type="button"
            className="segmented-btn"
            role={isTablist ? 'tab' : 'radio'}
            aria-selected={isTablist ? active : undefined}
            aria-checked={!isTablist ? active : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, idx)}
          >
            {opt.icon && (
              <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
            {opt.badge !== undefined && opt.badge > 0 && (
              <span className="segmented-badge" aria-hidden="true">
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
