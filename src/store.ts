import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get, set, del, keys } from 'idb-keyval';
import type { Attempt, Card, DocRec } from './lib/types';
import { detectLang, loadDict, parseLang, type Lang } from './i18n';
import { isThemePref, type ThemePref } from './themes';

export interface Settings {
  lang: Lang;
  theme: ThemePref;
  ai: 'offline' | 'gemini';
  geminiKey: string;
  geminiModel: string;
  courseName: string;
  semanticSearch: boolean;
  sampleCourseId: string;
}

export interface Progress {
  attempts: Attempt[];
  cards: Card[];
  exams: { id: string; at: number; earned: number; total: number }[];
}

const SETTINGS_KEY = 'lecturelens.settings.v1';
const PROGRESS_KEY = 'lecturelens.progress.v1';

const defaultSettings: Settings = {
  lang: 'en',
  theme: 'system',
  ai: 'offline',
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash-lite',
  courseName: '',
  semanticSearch: true,
  sampleCourseId: '',
};

function load<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? { ...d, ...JSON.parse(v) } : d;
  } catch {
    return d;
  }
}

function browserLang(): Lang {
  if (typeof navigator === 'undefined') return 'en';
  const list = navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
  return detectLang(list);
}

function loadSettings(): Settings {
  let stored: Partial<Settings> | null = null;
  try {
    const v = localStorage.getItem(SETTINGS_KEY);
    if (v) stored = JSON.parse(v) as Partial<Settings>;
  } catch {
    stored = null;
  }
  const q = parseLang(new URLSearchParams(location.search).get('lang'));
  const storedLang = parseLang(stored?.lang);
  const lang: Lang = q ?? storedLang ?? browserLang();
  const qTheme = new URLSearchParams(location.search).get('theme');
  const theme: ThemePref = isThemePref(qTheme) ? qTheme : isThemePref(stored?.theme) ? stored.theme : defaultSettings.theme;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  // Start lazy locale chunk fetch immediately if needed
  void loadDict(lang);
  return { ...defaultSettings, ...(stored ?? {}), lang, theme };
}

export function useSettings() {
  const [s, setS] = useState<Settings>(loadSettings);
  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)), [s]);
  const update = useCallback((p: Partial<Settings>) => setS((x) => ({ ...x, ...p })), []);
  return [s, update] as const;
}

export function useProgress() {
  const [p, setP] = useState<Progress>(() => load(PROGRESS_KEY, { attempts: [], cards: [], exams: [] }));
  useEffect(() => localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)), [p]);
  return [p, setP] as const;
}

/** Parsed documents + original PDF bytes live in IndexedDB. */
export function useDocs() {
  const [docs, setDocs] = useState<DocRec[]>([]);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    (async () => {
      const list = ((await get('docs')) as DocRec[] | undefined) ?? [];
      setDocs(list);
      loaded.current = true;
      setReady(true);
    })();
  }, []);
  useEffect(() => {
    if (loaded.current) void set('docs', docs);
  }, [docs]);
  const api = useMemo(
    () => ({
      add: async (d: DocRec, bytes?: ArrayBuffer) => {
        if (bytes) await set('pdf:' + d.id, bytes);
        setDocs((xs) => [...xs.filter((x) => x.id !== d.id), d]);
      },
      remove: async (id: string) => {
        await del('pdf:' + id);
        setDocs((xs) => xs.filter((x) => x.id !== id));
      },
      replace: async (removeIds: string[], items: { doc: DocRec; bytes?: ArrayBuffer }[]) => {
        for (const item of items) {
          if (item.bytes) await set('pdf:' + item.doc.id, item.bytes);
        }
        const rm = new Set(removeIds);
        const added = new Set(items.map((x) => x.doc.id));
        for (const id of removeIds) {
          if (!added.has(id)) await del('pdf:' + id);
        }
        setDocs((xs) => [...xs.filter((x) => !rm.has(x.id) && !added.has(x.id)), ...items.map((x) => x.doc)]);
      },
      update: (id: string, patch: Partial<DocRec>) => setDocs((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x))),
      bytes: async (id: string) => (await get('pdf:' + id)) as ArrayBuffer | undefined,
      clearAll: async () => {
        for (const k of await keys()) await del(k);
        setDocs([]);
      },
    }),
    [],
  );
  return { docs, ready, ...api };
}
