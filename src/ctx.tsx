import { createContext, useContext } from 'react';
import type { T, Lang } from './i18n';
import type { Bm25Index } from './lib/search';
import { extractFacts } from './lib/questions';
import type { ExamStyle } from './lib/style';
import type { TopicStat } from './lib/mastery';
import type { Citation, DocRec } from './lib/types';
import type { LlmProvider } from './lib/llm';
import type { Embedder, EmbedState } from './lib/embedder';
import type { Progress, Settings } from './store';
import type { useDocs } from './store';

export type View = 'home' | 'ask' | 'practice' | 'progress' | 'materials' | 'settings';
export type PracticeTab = 'exam' | 'review';
/** Includes legacy view names so deep links and existing components map seamlessly. */
export type NavTarget = View | 'library' | 'exam' | 'review' | 'map';

export interface NavOpts {
  query?: string;
  focusTopic?: string;
  tab?: PracticeTab;
}

export interface PendingNav {
  query?: string;
  focusTopic?: string;
  nonce?: number;
}

export interface AppCtx {
  t: T;
  lang: Lang;
  view: View;
  practiceTab: PracticeTab;
  setPracticeTab: (tab: PracticeTab) => void;
  settings: Settings;
  updateSettings: (p: Partial<Settings>) => void;
  docsApi: ReturnType<typeof useDocs>;
  docs: DocRec[];
  index: Bm25Index;
  style: ExamStyle;
  stats: TopicStat[];
  topicsByDoc: { doc: DocRec; topics: string[] }[];
  progress: Progress;
  setProgress: (f: (p: Progress) => Progress) => void;
  llm: LlmProvider | null;
  embedder: Embedder | null;
  embedState: EmbedState;
  chunkVectors: ReadonlyMap<string, Float32Array>;
  go: (target: NavTarget, opts?: NavOpts) => void;
  pending: PendingNav;
  clearPending: () => void;
  openSource: (c: Citation) => void;
  loadSample: () => Promise<void>;
  busy: string | null;
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

export function resolveNav(target: string | null, tab?: PracticeTab): { view: View; practiceTab?: PracticeTab } {
  switch (target) {
    case 'home':
      return { view: 'home' };
    case 'ask':
      return { view: 'ask' };
    case 'practice':
      return { view: 'practice', practiceTab: tab };
    case 'exam':
      return { view: 'practice', practiceTab: 'exam' };
    case 'review':
      return { view: 'practice', practiceTab: 'review' };
    case 'progress':
    case 'map':
      return { view: 'progress' };
    case 'materials':
    case 'library':
      return { view: 'materials' };
    case 'settings':
      return { view: 'settings' };
    default:
      return { view: 'home' };
  }
}

export function pageLabel(t: T, c: { docName: string; page: number }, docs: DocRec[]) {
  const d = docs.find((x) => x.name === c.docName);
  return `${d?.title ?? c.docName} · ${t.page} ${c.page}`;
}

export function stripNum(topic: string) {
  return topic.replace(/^\s*[\dIVX]+(\.\d+)*\.?\s+/, '');
}

export function sectionNum(topic: string) {
  return /^\s*([\dIVX]+(\.\d+)*)/.exec(topic)?.[1] ?? '';
}

// Offline BM25 stopword folding supports Vietnamese and English, so suggestions
// use Vietnamese stems for 'vi' and English/keyword stems for all other UI locales.
export function buildSuggestions(index: Bm25Index, _uiLang: Lang, max = 4): string[] {
  // Suggestions are phrased in the documents' language so they read naturally and match lexically.
  const sample = index.chunks.slice(0, 12).map((c) => c.text).join(' ');
  const lang = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(sample) ? 'vi' : 'en';
  const facts = extractFacts(index.chunks).filter((f) => f.kind === 'definition');
  const defs = facts
    .filter((_, i) => i % 3 === 1)
    .slice(0, 2)
    .map((f) => (lang === 'vi' ? `${f.term!.replace(/\s*\(.*\)/, '')} là gì?` : `What is ${f.term}?`));
  const topics = [...new Set(index.chunks.map((c) => c.topic))].filter((x) => /\d/.test(x)).slice(3, 20);
  const pick = topics
    .filter((_, i) => i % 4 === 1)
    .slice(0, 2)
    .map((x) => (lang === 'vi' ? `Độ phức tạp của ${stripNum(x).toLowerCase()}?` : `Complexity of ${stripNum(x).toLowerCase()}?`));
  const hasQuick = index.chunks.some((c) => /Sắp xếp nhanh/.test(c.topic));
  return [
    ...(hasQuick ? [lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất'] : []),
    ...defs,
    ...pick,
  ].slice(0, max);
}
