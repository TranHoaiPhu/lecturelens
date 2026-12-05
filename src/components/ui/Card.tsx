import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'article' | 'section' | 'div';
  variant?: 'default' | 'accent' | 'tinted' | 'interactive';
  padding?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}

export function Card({
  as: Tag = 'article',
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  const cls = [
    'ui-card',
    padding !== 'md' ? `pad-${padding}` : '',
    variant !== 'default' ? `v-${variant}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={cls} {...rest}>
      {children}
    </Tag>
  );
}
