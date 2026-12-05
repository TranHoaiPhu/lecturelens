export type ThemeId = 'paper' | 'dark' | 'contrast' | 'ocean' | 'sakura';
export type ThemePref = 'system' | ThemeId;

export interface ThemeMeta {
  id: ThemeId;
  isDark: boolean;
  /** Matches --bg for <meta name="theme-color"> */
  themeColor: string;
  /** Preview swatch colours (kept in sync with src/styles.css and verified by tests/themes.test.ts) */
  swatch: {
    bg: string;
    surface: string;
    line: string;
    ink: string;
    muted: string;
    primary: string;
    accent: string;
  };
}

export const THEME_IDS: readonly ThemeId[] = ['paper', 'dark', 'contrast', 'ocean', 'sakura'] as const;
export const THEME_PREFS: readonly ThemePref[] = ['system', ...THEME_IDS] as const;

export const THEMES: Record<ThemeId, ThemeMeta> = {
  paper: {
    id: 'paper',
    isDark: false,
    themeColor: '#f7f5ef',
    swatch: {
      bg: '#f7f5ef',
      surface: '#ffffff',
      line: '#e6e2d8',
      ink: '#1f2421',
      muted: '#6b7069',
      primary: '#1e4d3b',
      accent: '#e8c766',
    },
  },
  dark: {
    id: 'dark',
    isDark: true,
    themeColor: '#121714',
    swatch: {
      bg: '#121714',
      surface: '#1b221e',
      line: '#2d3831',
      ink: '#edf1ec',
      muted: '#9aa79d',
      primary: '#66c99b',
      accent: '#e5c35e',
    },
  },
  contrast: {
    id: 'contrast',
    isDark: false,
    themeColor: '#ffffff',
    swatch: {
      bg: '#ffffff',
      surface: '#ffffff',
      line: '#4a4a4a',
      ink: '#000000',
      muted: '#2e2e2e',
      primary: '#0b3b28',
      accent: '#f0c224',
    },
  },
  ocean: {
    id: 'ocean',
    isDark: false,
    themeColor: '#f1f6f9',
    swatch: {
      bg: '#f1f6f9',
      surface: '#ffffff',
      line: '#d4e3ec',
      ink: '#132430',
      muted: '#4d6575',
      primary: '#0f5270',
      accent: '#f0b956',
    },
  },
  sakura: {
    id: 'sakura',
    isDark: false,
    themeColor: '#fbf5f7',
    swatch: {
      bg: '#fbf5f7',
      surface: '#ffffff',
      line: '#eadbe0',
      ink: '#2a1d24',
      muted: '#6c5561',
      primary: '#7a2e53',
      accent: '#eab367',
    },
  },
};

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function isThemePref(value: unknown): value is ThemePref {
  return value === 'system' || isThemeId(value);
}

export function prefersDarkScheme(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false;
}

export function resolveTheme(pref: ThemePref, prefersDark: boolean = prefersDarkScheme()): ThemeId {
  if (pref === 'system') return prefersDark ? 'dark' : 'paper';
  return isThemeId(pref) ? pref : 'paper';
}

export function applyTheme(pref: ThemePref): ThemeId {
  const resolved = resolveTheme(pref);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = THEMES[resolved].themeColor;
  }
  return resolved;
}

export function subscribeSystemTheme(onChange: (prefersDark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (e: MediaQueryListEvent) => onChange(e.matches);
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}
