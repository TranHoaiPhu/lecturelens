import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { LANGS, LOCALE_INFO, type Lang } from '../../i18n';

export interface LangPickerProps {
  value: Lang;
  onChange: (lang: Lang) => void;
  ariaLabel: string;
}

/** Compact top-bar language picker opening an accessible popover menu of all locales. */
export function LangPicker({ value, onChange, ariaLabel }: LangPickerProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const current = LOCALE_INFO[value];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, LANGS.indexOf(value));
    const frame = requestAnimationFrame(() => itemRefs.current[idx]?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, value]);

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  }

  function onItemKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = -1;
    if (e.key === 'ArrowDown') next = (idx + 1) % LANGS.length;
    else if (e.key === 'ArrowUp') next = (idx - 1 + LANGS.length) % LANGS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = LANGS.length - 1;
    else if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (next !== -1) {
      e.preventDefault();
      itemRefs.current[next]?.focus();
    }
  }

  function select(code: Lang) {
    onChange(code);
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div ref={wrapRef} className={`lang-picker${open ? ' open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="lang-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${ariaLabel}: ${current.nativeName}`}
        title={current.nativeName}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onTriggerKeyDown}
      >
        <Globe size={16} strokeWidth={1.8} aria-hidden="true" />
        <span className="lang-trigger-code">{current.shortCode}</span>
        <ChevronDown size={14} strokeWidth={2} className="lang-trigger-chev" aria-hidden="true" />
      </button>

      {open && (
        <div id={menuId} className="lang-menu" role="menu" aria-label={ariaLabel}>
          {LANGS.map((code, idx) => {
            const info = LOCALE_INFO[code];
            const active = code === value;
            return (
              <button
                key={code}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={code}
                className={`lang-option${active ? ' active' : ''}`}
                onClick={() => select(code)}
                onKeyDown={(e) => onItemKeyDown(e, idx)}
              >
                <span className="lang-option-name">{info.nativeName}</span>
                <span className="lang-option-meta">
                  <span className="lang-option-code">{info.shortCode}</span>
                  {active && <Check size={15} strokeWidth={2.2} className="lang-option-check" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
