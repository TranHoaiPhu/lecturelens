import { useEffect, useState } from 'react';
import enRaw from './locales/en.json';
import viRaw from './locales/vi.json';
import { LANGS, LOCALE_INFO, detectLang, matchLang, parseLang, type Lang, type LocaleInfo } from './lib/lang';

export { LANGS, LOCALE_INFO, detectLang, matchLang, parseLang };
export type { Lang, LocaleInfo };

export type RawDict = typeof enRaw;
export type MessageKey = keyof RawDict;

type ParamKind = 'number' | 'string';
type ParamEntry = readonly [name: string, kind: ParamKind];
type ArgFor<E> = E extends readonly [string, 'number'] ? number : string;
type ArgsFor<S extends readonly ParamEntry[]> = { [I in keyof S]: ArgFor<S[I]> };

/** Positional parameter order and types for template keys (declared once). */
export const PARAM_SCHEMA = {
  home_streak: [['n', 'number']],
  home_ring_topics: [
    ['done', 'number'],
    ['total', 'number'],
  ],
  home_ring_due: [['n', 'number']],
  home_ring_last_score: [['pct', 'number']],
  home_next_review_title: [
    ['n', 'number'],
    ['min', 'number'],
  ],
  home_next_review_cta: [['n', 'number']],
  exam_mix: [
    ['m', 'number'],
    ['t', 'number'],
    ['e', 'number'],
    ['d', 'number'],
  ],
  exam_answered: [
    ['done', 'number'],
    ['total', 'number'],
  ],
  exam_added_cards: [['n', 'number']],
  rev_due: [['n', 'number']],
  rev_total: [['n', 'number']],
  rev_built: [['n', 'number']],
  rev_def_prompt: [['term', 'string']],
  sem_status_loading: [['pct', 'number']],
  sem_rail_loading: [['pct', 'number']],
  course_switch_confirm: [['name', 'string']],
  course_doc_lang: [['code', 'string']],
} as const satisfies Partial<Record<MessageKey, readonly ParamEntry[]>>;

type ParamKey = keyof typeof PARAM_SCHEMA;

export type T = {
  [K in MessageKey]: K extends ParamKey ? (...args: ArgsFor<(typeof PARAM_SCHEMA)[K]>) => string : string;
};

const VALID_PLURAL_SEL = /^(=[0-9]+|zero|one|two|few|many|other)$/;
const pluralRulesCache = new Map<Lang, Intl.PluralRules>();

function getPluralRules(lang: Lang): Intl.PluralRules {
  let pr = pluralRulesCache.get(lang);
  if (!pr) {
    pr = new Intl.PluralRules(lang);
    pluralRulesCache.set(lang, pr);
  }
  return pr;
}

/** Find matching closing brace index for the `{` at `openIdx`, or -1 if unbalanced. */
function findMatchingBrace(s: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Parse ICU-lite plural clauses (`one {...} other {...}`). */
function parsePluralClauses(body: string): { clauses: Map<string, string>; error?: string } {
  const clauses = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i++;
    if (i >= body.length) break;
    const selStart = i;
    while (i < body.length && !/[\s{]/.test(body[i])) i++;
    const sel = body.slice(selStart, i);
    if (!VALID_PLURAL_SEL.test(sel)) {
      return { clauses, error: `Invalid plural selector "${sel}"` };
    }
    while (i < body.length && /\s/.test(body[i])) i++;
    if (body[i] !== '{') {
      return { clauses, error: `Expected "{" after selector "${sel}"` };
    }
    const close = findMatchingBrace(body, i);
    if (close === -1) {
      return { clauses, error: `Unclosed "{" in plural clause "${sel}"` };
    }
    clauses.set(sel, body.slice(i + 1, close));
    i = close + 1;
  }
  if (!clauses.has('other')) {
    return { clauses, error: 'Missing required "other" plural clause' };
  }
  return { clauses };
}

/** Format a template string supporting `{name}` placeholders and ICU-lite `{n, plural, ...}`. */
export function formatMessage(
  template: string,
  params: Record<string, string | number>,
  lang: Lang,
  poundVal?: number,
): string {
  let out = '';
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch === '#' && poundVal !== undefined) {
      out += String(poundVal);
      i++;
      continue;
    }
    if (ch !== '{') {
      out += ch;
      i++;
      continue;
    }
    const close = findMatchingBrace(template, i);
    if (close === -1) {
      out += template.slice(i);
      break;
    }
    const inner = template.slice(i + 1, close).trim();
    const pm = /^(\w+)\s*,\s*plural\s*,\s*([\s\S]+)$/.exec(inner);
    if (pm) {
      const varName = pm[1];
      const num = Number(params[varName]);
      const { clauses } = parsePluralClauses(pm[2]);
      const branch =
        clauses.get(`=${num}`) ??
        clauses.get(getPluralRules(lang).select(num)) ??
        clauses.get('other') ??
        '';
      out += formatMessage(branch, params, lang, num);
    } else if (/^\w+$/.test(inner)) {
      out += params[inner] !== undefined ? String(params[inner]) : `{${inner}}`;
    } else {
      out += template.slice(i, close + 1);
    }
    i = close + 1;
  }
  return out;
}

/** Extract all placeholder names and syntax errors from a message template (for tests). */
export function inspectTemplate(template: string): { placeholders: Set<string>; errors: string[] } {
  const placeholders = new Set<string>();
  const errors: string[] = [];

  function walk(s: string) {
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '}') {
        errors.push(`Unexpected "}" at index ${i}`);
        i++;
        continue;
      }
      if (ch !== '{') {
        i++;
        continue;
      }
      const close = findMatchingBrace(s, i);
      if (close === -1) {
        errors.push(`Unclosed "{" at index ${i}`);
        return;
      }
      const inner = s.slice(i + 1, close).trim();
      const pm = /^(\w+)\s*,\s*plural\s*,\s*([\s\S]+)$/.exec(inner);
      if (pm) {
        placeholders.add(pm[1]);
        const { clauses, error } = parsePluralClauses(pm[2]);
        if (error) errors.push(error);
        for (const [sel, branch] of clauses) {
          if (!branch.trim()) errors.push(`Empty plural clause "${sel}"`);
          walk(branch);
        }
      } else if (/^\w+$/.test(inner)) {
        placeholders.add(inner);
      } else {
        errors.push(`Invalid placeholder "{${inner}}"`);
      }
      i = close + 1;
    }
  }

  walk(template);
  return { placeholders, errors };
}

/** Build a typed translator `T` for `lang`, falling back to English for any missing/empty key. */
export function buildTranslator(lang: Lang, raw?: Partial<Record<MessageKey, string>>): T {
  const out = {} as Record<string, unknown>;
  const schema = PARAM_SCHEMA as Record<string, readonly ParamEntry[] | undefined>;
  for (const key of Object.keys(enRaw) as MessageKey[]) {
    const val = raw?.[key];
    const hasOwn = typeof val === 'string' && val.length > 0;
    const template = hasOwn ? val : enRaw[key];
    const effLang: Lang = hasOwn ? lang : 'en';
    const spec = schema[key];
    if (spec) {
      out[key] = (...args: (string | number)[]) => {
        const params: Record<string, string | number> = {};
        for (let idx = 0; idx < spec.length; idx++) {
          params[spec[idx][0]] = args[idx];
        }
        return formatMessage(template, params, effLang);
      };
    } else {
      out[key] = template;
    }
  }
  return out as T;
}

// Only English and Vietnamese are bundled eagerly; all other locales load on demand.
const cache = new Map<Lang, T>([
  ['en', buildTranslator('en', enRaw)],
  ['vi', buildTranslator('vi', viRaw)],
]);

const LOADERS: Partial<Record<Lang, () => Promise<{ default: Partial<Record<MessageKey, string>> }>>> = {
  es: () => import('./locales/es.json'),
  fr: () => import('./locales/fr.json'),
  ja: () => import('./locales/ja.json'),
  ko: () => import('./locales/ko.json'),
  'zh-CN': () => import('./locales/zh-CN.json'),
  hi: () => import('./locales/hi.json'),
  id: () => import('./locales/id.json'),
};

const inFlight = new Map<Lang, Promise<T>>();

export function isDictLoaded(lang: Lang): boolean {
  return cache.has(lang);
}

/** Return the cached translator for `lang`, or English if it is still loading. */
export function getDictSync(lang: Lang): T {
  return cache.get(lang) ?? cache.get('en')!;
}

/** Lazily load and cache the translator for `lang`. */
export async function loadDict(lang: Lang): Promise<T> {
  const existing = cache.get(lang);
  if (existing) return existing;
  const pending = inFlight.get(lang);
  if (pending) return pending;
  const loader = LOADERS[lang];
  if (!loader) return cache.get('en')!;
  const p = loader()
    .then((mod) => {
      const built = buildTranslator(lang, mod.default);
      cache.set(lang, built);
      inFlight.delete(lang);
      return built;
    })
    .catch(() => {
      inFlight.delete(lang);
      return cache.get('en')!;
    });
  inFlight.set(lang, p);
  return p;
}

/** React hook returning the active translator `t` and the currently loaded locale code. */
export function useI18n(lang: Lang): { t: T; loadedLang: Lang } {
  const [state, setState] = useState<{ lang: Lang; t: T }>(() => {
    const cached = cache.get(lang);
    return cached ? { lang, t: cached } : { lang: 'en', t: cache.get('en')! };
  });

  useEffect(() => {
    const cached = cache.get(lang);
    if (cached) {
      setState((prev) => (prev.lang === lang && prev.t === cached ? prev : { lang, t: cached }));
      return;
    }
    let live = true;
    void loadDict(lang).then((loaded) => {
      if (live) setState({ lang, t: loaded });
    });
    return () => {
      live = false;
    };
  }, [lang]);

  const immediate = cache.get(lang);
  if (immediate) return { t: immediate, loadedLang: lang };
  return { t: state.t, loadedLang: state.lang };
}
