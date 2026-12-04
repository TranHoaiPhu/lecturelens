import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get, set, del, keys } from 'idb-keyval';
import type { Attempt, Card, DocRec } from './lib/types';
import type { Lang } from './i18n';

export interface Settings {
  lang: Lang;
  ai: 'offline' | 'gemini';
  geminiKey: string;
  geminiModel: string;
  courseName: string;
}

export interface Progress {
  attempts: Attempt[];
  cards: Card[];
  exams: { id: string; at: number; earned: number; total: number }[];
}

const SETTINGS_KEY = 'lecturelens.settings.v1';
const PROGRESS_KEY = 'lecturelens.progress.v1';

const defaultSettings: Settings = {
  lang: 'vi',
  ai: 'offline',
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash-lite',
  courseName: '',
};

function load<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? { ...d, ...JSON.parse(v) } : d;
  } catch {
    return d;
  }
}

export function useSettings() {
  const [s, setS] = useState<Settings>(() => {
    const st = load(SETTINGS_KEY, defaultSettings);
    const q = new URLSearchParams(location.search).get('lang');
    return q === 'en' || q === 'vi' ? { ...st, lang: q } : st;
  });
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
