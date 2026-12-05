// Supported UI locales, metadata, and browser language detection.
// Kept free of JSON dictionary imports so core modules (e.g. lib/answer.ts)
// can reference Lang and locale names without pulling in translation bundles.

export const LANGS = ['en', 'vi', 'es', 'fr', 'ja', 'ko', 'zh-CN', 'hi', 'id'] as const;
export type Lang = (typeof LANGS)[number];

export interface LocaleInfo {
  code: Lang;
  nativeName: string;
  englishName: string;
  shortCode: string;
}

export const LOCALE_INFO: Record<Lang, LocaleInfo> = {
  en: { code: 'en', nativeName: 'English', englishName: 'English', shortCode: 'EN' },
  vi: { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', shortCode: 'VI' },
  es: { code: 'es', nativeName: 'Español', englishName: 'Spanish', shortCode: 'ES' },
  fr: { code: 'fr', nativeName: 'Français', englishName: 'French', shortCode: 'FR' },
  ja: { code: 'ja', nativeName: '日本語', englishName: 'Japanese', shortCode: 'JA' },
  ko: { code: 'ko', nativeName: '한국어', englishName: 'Korean', shortCode: 'KO' },
  'zh-CN': { code: 'zh-CN', nativeName: '简体中文', englishName: 'Simplified Chinese', shortCode: 'ZH' },
  hi: { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortCode: 'HI' },
  id: { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', shortCode: 'ID' },
};

const EXACT_MAP = new Map<string, Lang>(LANGS.map((l) => [l.toLowerCase(), l]));
const BASE_MAP = new Map<string, Lang>([
  ['en', 'en'],
  ['vi', 'vi'],
  ['es', 'es'],
  ['fr', 'fr'],
  ['ja', 'ja'],
  ['ko', 'ko'],
  ['zh', 'zh-CN'],
  ['hi', 'hi'],
  ['id', 'id'],
  ['in', 'id'], // legacy ISO 639-1 code for Indonesian
]);

/** Map a BCP-47 tag (or short/legacy code) to a supported Lang, or null if unsupported. */
export function matchLang(tag: string | null | undefined): Lang | null {
  if (!tag) return null;
  const norm = tag.trim().replace(/_/g, '-').toLowerCase();
  if (!norm) return null;
  const exact = EXACT_MAP.get(norm);
  if (exact) return exact;
  const base = norm.split('-')[0];
  return BASE_MAP.get(base) ?? null;
}

/** Parse a stored setting or URL `?lang=` value into a supported Lang, or null. */
export function parseLang(raw: string | null | undefined): Lang | null {
  return matchLang(raw);
}

/** Pick the first supported locale from a browser language preference list; default 'en'. */
export function detectLang(languages?: readonly string[] | null): Lang {
  if (languages) {
    for (const tag of languages) {
      const m = matchLang(tag);
      if (m) return m;
    }
  }
  return 'en';
}
