import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LANGS,
  LOCALE_INFO,
  PARAM_SCHEMA,
  buildTranslator,
  detectLang,
  formatMessage,
  inspectTemplate,
  isDictLoaded,
  loadDict,
  matchLang,
  parseLang,
  type Lang,
  type MessageKey,
} from '../src/i18n';
import { groundedPrompt } from '../src/lib/answer';
import type { Chunk } from '../src/lib/types';

const LOCALES_DIR = resolve(import.meta.dirname, '../src/locales');

function loadLocaleJson(lang: Lang): Record<string, string> {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, `${lang}.json`), 'utf8')) as Record<string, string>;
}

const en = loadLocaleJson('en');
const enKeys = Object.keys(en).sort();

describe('locale JSON parity', () => {
  it('has one JSON file per declared locale and no stray files', () => {
    const files = readdirSync(LOCALES_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();
    expect(files).toEqual([...LANGS].sort());
  });

  it('keeps PARAM_SCHEMA in exact sync with placeholders in en.json', () => {
    const schemaEntries = Object.entries(PARAM_SCHEMA) as [string, readonly (readonly [string, string])[]][];
    const schemaMap = new Map(schemaEntries.map(([k, specs]) => [k, new Set(specs.map(([name]) => name))]));
    for (const key of enKeys) {
      const { placeholders, errors } = inspectTemplate(en[key]);
      expect(errors, `en.json "${key}" syntax errors`).toEqual([]);
      if (placeholders.size > 0) {
        expect(schemaMap.has(key), `PARAM_SCHEMA missing key "${key}"`).toBe(true);
        expect(placeholders, `PARAM_SCHEMA mismatch for "${key}"`).toEqual(schemaMap.get(key));
      } else {
        expect(schemaMap.has(key), `PARAM_SCHEMA lists unparameterized key "${key}"`).toBe(false);
      }
    }
  });

  it.each(LANGS)('%s.json matches en.json keys, has no empty strings, and matches placeholders', (lang) => {
    const dict = loadLocaleJson(lang);
    const keys = Object.keys(dict).sort();
    expect(keys).toEqual(enKeys);

    for (const key of enKeys) {
      const val = dict[key];
      expect(typeof val, `${lang}.${key} must be a string`).toBe('string');
      expect(val.trim().length, `${lang}.${key} must not be empty`).toBeGreaterThan(0);

      const enInfo = inspectTemplate(en[key]);
      const locInfo = inspectTemplate(val);
      expect(locInfo.errors, `${lang}.${key} template syntax`).toEqual([]);
      expect(locInfo.placeholders, `${lang}.${key} placeholders`).toEqual(enInfo.placeholders);

      if (en[key].includes('LectureLens')) {
        expect(val, `${lang}.${key} must keep product name LectureLens`).toContain('LectureLens');
      }
    }
  });
});

describe('translation formatting, plurals, fallback, and lazy loading', () => {
  it('formats positional arguments and plurals across locales', async () => {
    const tEn = buildTranslator('en', en);
    expect(tEn.home_streak(1)).toBe('1 day');
    expect(tEn.home_streak(5)).toBe('5 days');
    expect(tEn.home_ring_topics(3, 8)).toBe('3/8 topics practised');
    expect(tEn.home_next_review_title(1, 1)).toBe('Review 1 card · ~1 min');
    expect(tEn.home_next_review_title(4, 2)).toBe('Review 4 cards · ~2 min');
    expect(tEn.rev_total(0)).toBe('0 cards');
    expect(tEn.rev_total(1)).toBe('1 card');
    expect(tEn.rev_total(2)).toBe('2 cards');
    expect(tEn.exam_mix(4, 2, 2, 45)).toBe('4 MCQ · 2 T/F · 2 written · 45 min');

    // French uses singular for both 0 and 1 via Intl.PluralRules('fr')
    const tFr = await loadDict('fr');
    expect(tFr.rev_total(0)).toBe('0 carte');
    expect(tFr.rev_total(1)).toBe('1 carte');
    expect(tFr.rev_total(2)).toBe('2 cartes');

    const tEs = await loadDict('es');
    expect(tEs.home_streak(1)).toBe('1 día');
    expect(tEs.home_streak(3)).toBe('3 días');

    const tJa = await loadDict('ja');
    expect(tJa.home_streak(7)).toBe('7日');
    expect(tJa.home_ring_topics(2, 10)).toBe('2/10 項目を練習');
    expect(tJa.rev_def_prompt('Stack')).toBe('Stackとは何ですか？');

    const tZh = await loadDict('zh-CN');
    expect(tZh.home_streak(4)).toBe('4 天');
    expect(tZh.exam_answered(5, 8)).toBe('已答 5/8 题');
  });

  it('falls back to English for missing or empty keys', () => {
    const partial: Partial<Record<MessageKey, string>> = {
      nav_home: 'Accueil',
      nav_ask: '',
    };
    const t = buildTranslator('fr', partial);
    expect(t.nav_home).toBe('Accueil');
    expect(t.nav_ask).toBe('Ask');
    expect(t.home_streak(1)).toBe('1 day');
    // Fallback English template uses English plural rules (0 -> "0 cards", not French "0 card")
    expect(t.rev_total(0)).toBe('0 cards');
  });

  it('supports # shorthand inside plural clauses', () => {
    expect(formatMessage('{n, plural, one {# item} other {# items}}', { n: 1 }, 'en')).toBe('1 item');
    expect(formatMessage('{n, plural, one {# item} other {# items}}', { n: 4 }, 'en')).toBe('4 items');
  });

  it('bundles en and vi eagerly and lazy-loads all other locales', async () => {
    expect(isDictLoaded('en')).toBe(true);
    expect(isDictLoaded('vi')).toBe(true);
    for (const lang of LANGS) {
      const dict = await loadDict(lang);
      expect(dict.nav_home.length).toBeGreaterThan(0);
      expect(isDictLoaded(lang)).toBe(true);
    }
  });
});

describe('language detection and parsing', () => {
  it('maps direct codes, Chinese variants, legacy Indonesian, and region variants', () => {
    for (const lang of LANGS) {
      expect(matchLang(lang)).toBe(lang);
      expect(parseLang(lang)).toBe(lang);
    }
    expect(matchLang('zh')).toBe('zh-CN');
    expect(matchLang('zh-CN')).toBe('zh-CN');
    expect(matchLang('zh-cn')).toBe('zh-CN');
    expect(matchLang('zh_CN')).toBe('zh-CN');
    expect(matchLang('zh-Hans')).toBe('zh-CN');
    expect(matchLang('zh-Hans-CN')).toBe('zh-CN');
    expect(matchLang('zh-SG')).toBe('zh-CN');

    expect(matchLang('in')).toBe('id');
    expect(matchLang('in-ID')).toBe('id');
    expect(matchLang('id-ID')).toBe('id');

    expect(matchLang('en-US')).toBe('en');
    expect(matchLang('en-GB')).toBe('en');
    expect(matchLang('vi-VN')).toBe('vi');
    expect(matchLang('es-MX')).toBe('es');
    expect(matchLang('es-419')).toBe('es');
    expect(matchLang('fr-CA')).toBe('fr');
    expect(matchLang('ja-JP')).toBe('ja');
    expect(matchLang('ko-KR')).toBe('ko');
    expect(matchLang('hi-IN')).toBe('hi');

    expect(matchLang('de-DE')).toBeNull();
    expect(matchLang('')).toBeNull();
    expect(matchLang(null)).toBeNull();
    expect(matchLang(undefined)).toBeNull();
  });

  it('selects the first matching language from navigator.languages and defaults to en', () => {
    expect(detectLang(['vi-VN', 'en-US'])).toBe('vi');
    expect(detectLang(['vi'])).toBe('vi');
    expect(detectLang(['de-DE', 'ja-JP', 'en-US'])).toBe('ja');
    expect(detectLang(['pt-BR', 'zh-Hans', 'en'])).toBe('zh-CN');
    expect(detectLang(['in-ID'])).toBe('id');
    expect(detectLang(['fr-FR', 'en-US'])).toBe('fr');
    expect(detectLang(['es-AR'])).toBe('es');
    expect(detectLang(['ko-KR'])).toBe('ko');
    expect(detectLang(['hi-IN'])).toBe('hi');
    expect(detectLang(['de-DE', 'ru-RU'])).toBe('en');
    expect(detectLang([])).toBe('en');
    expect(detectLang(undefined)).toBe('en');
  });
});

describe('grounded LLM prompt language instruction', () => {
  const chunk: Chunk = {
    id: 'c1',
    docId: 'd1',
    docName: 'lec1.pdf',
    docTitle: 'Lecture 1',
    page: 1,
    topic: 'Sorting',
    text: 'Quicksort worst case is O(n^2).',
    start: 0,
    end: 31,
  };

  it.each(LANGS)('instructs the model to answer in %s English name', (lang) => {
    const prompt = groundedPrompt('Worst case?', [chunk], lang);
    expect(prompt).toContain(`(4) Answer in ${LOCALE_INFO[lang].englishName}.`);
  });
});
