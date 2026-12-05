import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../src/locales/en.json';
import vi from '../src/locales/vi.json';
import { THEME_IDS, THEME_PREFS, THEMES, isThemeId, isThemePref, resolveTheme, type ThemeId } from '../src/themes';

const ROOT = resolve(import.meta.dirname, '..');
const CSS = readFileSync(resolve(ROOT, 'src/styles.css'), 'utf8');
const HTML = readFileSync(resolve(ROOT, 'index.html'), 'utf8');

type TokenMap = Record<string, string>;

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Parse `:root, [data-theme='paper']` and each `[data-theme='<id>']` block from src/styles.css. */
function parseThemeBlocks(css: string): { themes: Record<ThemeId, TokenMap>; restCss: string } {
  const clean = stripComments(css);
  const blocks: Partial<Record<ThemeId, TokenMap>> = {};
  const tokenRanges: [number, number][] = [];

  const re = /(?::root\s*,\s*\[data-theme=['"]paper['"]\]|\[data-theme=['"]([a-z0-9-]+)['"]\])\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const id = (m[1] ?? 'paper') as ThemeId;
    if (!isThemeId(id)) continue;
    const body = m[2];
    const vars: TokenMap = {};
    for (const line of body.split(';')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v) vars[k] = v;
    }
    blocks[id] = { ...(blocks[id] ?? {}), ...vars };
    tokenRanges.push([m.index, m.index + m[0].length]);
  }

  // Cascade each theme over the :root (paper) baseline, matching CSS inheritance
  const base = blocks.paper ?? {};
  const resolved = {} as Record<ThemeId, TokenMap>;
  for (const id of THEME_IDS) {
    resolved[id] = { ...base, ...(blocks[id] ?? {}) };
  }

  // Remove the theme token blocks to inspect the rest of the stylesheet for hard-coded colors
  let restCss = '';
  let cursor = 0;
  for (const [start, end] of tokenRanges) {
    restCss += clean.slice(cursor, start);
    cursor = end;
  }
  restCss += clean.slice(cursor);

  return { themes: resolved, restCss };
}

function parseHex(hex: string): [number, number, number] {
  const raw = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const { themes, restCss } = parseThemeBlocks(CSS);

describe('themes', () => {
  it('resolves system preference and validates theme ids', () => {
    expect(resolveTheme('system', false)).toBe('paper');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('ocean', true)).toBe('ocean');
    expect(isThemePref('system')).toBe(true);
    expect(isThemePref('sakura')).toBe(true);
    expect(isThemePref('nope')).toBe(false);
    expect(isThemeId('system')).toBe(false);
    expect(THEME_PREFS).toEqual(['system', 'paper', 'dark', 'contrast', 'ocean', 'sakura']);
  });

  it('defines every theme block and matching color-scheme in src/styles.css', () => {
    for (const id of THEME_IDS) {
      expect(themes[id], `missing theme block for ${id}`).toBeDefined();
      expect(themes[id]['color-scheme']).toBe(THEMES[id].isDark ? 'dark' : 'light');
    }
  });

  it('keeps zero hard-coded hex/rgb/hsl color literals outside theme token blocks', () => {
    const matches = restCss.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g) ?? [];
    expect(matches).toEqual([]);
  });

  it('keeps src/themes.ts swatches and index.html anti-FOUC theme-colors in sync with CSS', () => {
    for (const id of THEME_IDS) {
      const cssVars = themes[id];
      const meta = THEMES[id];
      expect(meta.themeColor.toLowerCase()).toBe(cssVars['--bg'].toLowerCase());
      expect(meta.swatch.bg.toLowerCase()).toBe(cssVars['--bg'].toLowerCase());
      expect(meta.swatch.surface.toLowerCase()).toBe(cssVars['--surface'].toLowerCase());
      expect(meta.swatch.line.toLowerCase()).toBe(cssVars['--line'].toLowerCase());
      expect(meta.swatch.ink.toLowerCase()).toBe(cssVars['--ink'].toLowerCase());
      expect(meta.swatch.muted.toLowerCase()).toBe(cssVars['--muted'].toLowerCase());
      expect(meta.swatch.primary.toLowerCase()).toBe(cssVars['--primary'].toLowerCase());
      expect(meta.swatch.accent.toLowerCase()).toBe(cssVars['--accent'].toLowerCase());
      expect(HTML.toLowerCase()).toContain(`${id}: '${meta.themeColor.toLowerCase()}'`);
    }
  });

  it('provides all theme strings in both vi and en dictionaries', () => {
    const keys = [
      'theme_title',
      'theme_switch',
      'theme_system',
      'theme_system_desc',
      'theme_paper',
      'theme_paper_desc',
      'theme_dark',
      'theme_dark_desc',
      'theme_contrast',
      'theme_contrast_desc',
      'theme_ocean',
      'theme_ocean_desc',
      'theme_sakura',
      'theme_sakura_desc',
    ] as const;
    for (const k of keys) {
      expect(typeof (vi as Record<string, string>)[k]).toBe('string');
      expect((vi as Record<string, string>)[k].trim().length).toBeGreaterThan(0);
      expect(typeof (en as Record<string, string>)[k]).toBe('string');
      expect((en as Record<string, string>)[k].trim().length).toBeGreaterThan(0);
    }
  });

  for (const id of THEME_IDS) {
    describe(`WCAG AA contrast — ${id}`, () => {
      const t = themes[id];

      const aaPairs: [string, string, string][] = [
        ['ink / bg', '--ink', '--bg'],
        ['ink / surface', '--ink', '--surface'],
        ['ink-2 / surface', '--ink-2', '--surface'],
        ['ink-2 / bg', '--ink-2', '--bg'],
        ['muted / surface', '--muted', '--surface'],
        ['muted / bg', '--muted', '--bg'],
        ['primary-ink / primary', '--primary-ink', '--primary'],
        ['weak-text / weak-soft', '--weak-text', '--weak-soft'],
        ['green-text / green-soft', '--green-text', '--green-soft'],
        ['amber-text / amber-soft', '--amber-text', '--amber-soft'],
        ['accent-text / accent-soft', '--accent-text', '--accent-soft'],
        ['primary (link) / surface', '--primary', '--surface'],
        ['primary (link) / bg', '--primary', '--bg'],
        ['primary / primary-soft', '--primary', '--primary-soft'],
        ['accent-ink / accent', '--accent-ink', '--accent'],
        ['mark-ink / mark', '--mark-ink', '--mark'],
        ['selection-ink / selection-bg', '--selection-ink', '--selection-bg'],
        ['hero-ink / hero-bg', '--hero-ink', '--hero-bg'],
        ['hero-sub / hero-bg', '--hero-sub', '--hero-bg'],
        ['hero-kicker / hero-bg', '--hero-kicker', '--hero-bg'],
        ['ink-2 / weak-soft', '--ink-2', '--weak-soft'],
        ['ink-2 / amber-soft', '--ink-2', '--amber-soft'],
        ['ink-2 / green-soft', '--ink-2', '--green-soft'],
        ['ink-2 / primary-soft', '--ink-2', '--primary-soft'],
      ];

      it('passes >= 4.5:1 for all required text and semantic pairs', () => {
        for (const [label, fgVar, bgVar] of aaPairs) {
          const ratio = contrastRatio(t[fgVar], t[bgVar]);
          expect(ratio, `${id} ${label} (${t[fgVar]} on ${t[bgVar]})`).toBeGreaterThanOrEqual(4.5);
        }
      });

      it('passes >= 3:1 UI contrast for focus ring on bg and surface', () => {
        expect(contrastRatio(t['--focus-ring'], t['--bg']), `${id} focus-ring on bg`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(t['--focus-ring'], t['--surface']), `${id} focus-ring on surface`).toBeGreaterThanOrEqual(3);
      });
    });
  }

  it('enforces high-contrast accessibility guarantees (AAA text, >= 2px borders and focus ring)', () => {
    const hc = themes.contrast;
    const aaaPairs: [string, string][] = [
      ['--ink', '--bg'],
      ['--ink', '--surface'],
      ['--ink-2', '--surface'],
      ['--muted', '--surface'],
      ['--muted', '--bg'],
      ['--primary-ink', '--primary'],
      ['--primary', '--surface'],
      ['--weak-text', '--weak-soft'],
      ['--green-text', '--green-soft'],
      ['--amber-text', '--amber-soft'],
      ['--accent-text', '--accent-soft'],
    ];
    for (const [fg, bg] of aaaPairs) {
      expect(contrastRatio(hc[fg], hc[bg]), `contrast AAA ${fg}/${bg}`).toBeGreaterThanOrEqual(7);
    }
    expect(contrastRatio(hc['--line'], hc['--surface'])).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(hc['--line-strong'], hc['--surface'])).toBeGreaterThanOrEqual(7);
    expect(parseFloat(hc['--border-w'])).toBeGreaterThanOrEqual(2);
    expect(parseFloat(hc['--focus-width'])).toBeGreaterThanOrEqual(2);
  });
});
