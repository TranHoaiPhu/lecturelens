import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import type { T } from '../i18n';
import {
  THEMES,
  THEME_PREFS,
  resolveTheme,
  subscribeSystemTheme,
  type ThemeId,
  type ThemeMeta,
  type ThemePref,
} from '../themes';

function swatchVars(s: ThemeMeta['swatch']): CSSProperties {
  return {
    '--sw-bg': s.bg,
    '--sw-surface': s.surface,
    '--sw-line': s.line,
    '--sw-ink': s.ink,
    '--sw-muted': s.muted,
    '--sw-primary': s.primary,
    '--sw-accent': s.accent,
  } as CSSProperties;
}

function themeLabel(t: T, pref: ThemePref): string {
  switch (pref) {
    case 'system':
      return t.theme_system;
    case 'paper':
      return t.theme_paper;
    case 'dark':
      return t.theme_dark;
    case 'contrast':
      return t.theme_contrast;
    case 'ocean':
      return t.theme_ocean;
    case 'sakura':
      return t.theme_sakura;
  }
}

function themeDesc(t: T, pref: ThemePref): string {
  switch (pref) {
    case 'system':
      return t.theme_system_desc;
    case 'paper':
      return t.theme_paper_desc;
    case 'dark':
      return t.theme_dark_desc;
    case 'contrast':
      return t.theme_contrast_desc;
    case 'ocean':
      return t.theme_ocean_desc;
    case 'sakura':
      return t.theme_sakura_desc;
  }
}

function ThemePreview({ pref }: { pref: ThemePref }) {
  if (pref === 'system') {
    return (
      <div className="theme-preview is-system" aria-hidden="true">
        <div className="theme-pv-half" style={swatchVars(THEMES.paper.swatch)}>
          <div className="theme-pv-card">
            <span className="theme-pv-line" />
            <span className="theme-pv-line short" />
          </div>
          <div className="theme-pv-bar">
            <span className="theme-pv-btn" />
          </div>
        </div>
        <div className="theme-pv-half" style={swatchVars(THEMES.dark.swatch)}>
          <div className="theme-pv-card">
            <span className="theme-pv-line" />
            <span className="theme-pv-line short" />
          </div>
          <div className="theme-pv-bar">
            <span className="theme-pv-btn" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="theme-preview" style={swatchVars(THEMES[pref].swatch)} aria-hidden="true">
      <div className="theme-pv-card">
        <span className="theme-pv-line" />
        <span className="theme-pv-line short" />
      </div>
      <div className="theme-pv-bar">
        <span className="theme-pv-btn" />
        <span className="theme-pv-dot" />
      </div>
    </div>
  );
}

function SwatchPill({ pref }: { pref: ThemePref }) {
  if (pref === 'system') {
    return (
      <span className="theme-swatch-pill is-system" aria-hidden="true">
        <span className="theme-swatch-half" style={swatchVars(THEMES.paper.swatch)} />
        <span className="theme-swatch-half" style={swatchVars(THEMES.dark.swatch)} />
      </span>
    );
  }
  return (
    <span className="theme-swatch-pill" style={swatchVars(THEMES[pref].swatch)} aria-hidden="true">
      <span className="theme-swatch-pill-primary" />
      <span className="theme-swatch-pill-accent" />
    </span>
  );
}

/** Settings Appearance card: accessible radiogroup with visual swatch tiles. */
export function ThemeCards({
  t,
  value,
  onChange,
}: {
  t: T;
  value: ThemePref;
  onChange: (theme: ThemePref) => void;
}) {
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % THEME_PREFS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + THEME_PREFS.length) % THEME_PREFS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = THEME_PREFS.length - 1;
    if (next === -1) return;
    e.preventDefault();
    onChange(THEME_PREFS[next]);
    btnRefs.current[next]?.focus();
  }

  return (
    <div className="theme-grid-wrap">
      <div className="theme-grid" role="radiogroup" aria-label={t.theme_title}>
        {THEME_PREFS.map((pref, idx) => {
          const active = value === pref;
          return (
            <button
              key={pref}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              className="theme-tile"
              onClick={() => onChange(pref)}
              onKeyDown={(e) => onKeyDown(e, idx)}
            >
              <ThemePreview pref={pref} />
              <div className="theme-tile-head">
                <span className="theme-tile-name">
                  {pref === 'system' && <Monitor size={14} strokeWidth={2} aria-hidden="true" />}
                  <span>{themeLabel(t, pref)}</span>
                </span>
                {active && (
                  <span className="theme-tile-check" aria-hidden="true">
                    <Check size={12} strokeWidth={2.6} />
                  </span>
                )}
              </div>
              <span className="theme-tile-desc">{themeDesc(t, pref)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Topbar quick-toggle button and swatch popover menu. */
export function ThemeMenu({
  t,
  value,
  onChange,
}: {
  t: T;
  value: ThemePref;
  onChange: (theme: ThemePref) => void;
}) {
  const [open, setOpen] = useState(false);
  const [resolved, setResolved] = useState<ThemeId>(() => resolveTheme(value));
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  useEffect(() => {
    setResolved(resolveTheme(value));
    if (value !== 'system') return;
    return subscribeSystemTheme((isDark) => setResolved(isDark ? 'dark' : 'paper'));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const activeIdx = Math.max(0, THEME_PREFS.indexOf(value));
    itemRefs.current[activeIdx]?.focus();

    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, value]);

  function onMenuKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = -1;
    if (e.key === 'ArrowDown') next = (idx + 1) % THEME_PREFS.length;
    else if (e.key === 'ArrowUp') next = (idx - 1 + THEME_PREFS.length) % THEME_PREFS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = THEME_PREFS.length - 1;
    else if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (next === -1) return;
    e.preventDefault();
    itemRefs.current[next]?.focus();
  }

  function pick(pref: ThemePref) {
    onChange(pref);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const TriggerIcon = resolved === 'dark' ? Moon : resolved === 'paper' ? Sun : Palette;

  return (
    <div ref={wrapRef} className="theme-menu-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`topbar-btn theme-trigger${open ? ' active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t.theme_switch}
        title={t.theme_switch}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <TriggerIcon size={19} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open && (
        <div id={menuId} className="theme-popover" role="menu" aria-label={t.theme_title}>
          <span className="theme-popover-head" aria-hidden="true">
            {t.theme_title}
          </span>
          {THEME_PREFS.map((pref, idx) => {
            const active = value === pref;
            return (
              <button
                key={pref}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className="theme-menu-item"
                onClick={() => pick(pref)}
                onKeyDown={(e) => onMenuKeyDown(e, idx)}
              >
                <SwatchPill pref={pref} />
                <span>{themeLabel(t, pref)}</span>
                {active && (
                  <span className="theme-menu-check" aria-hidden="true">
                    <Check size={15} strokeWidth={2.4} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
