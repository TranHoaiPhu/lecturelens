import { createContext, useContext } from 'react';
import type { T, Lang } from './i18n';
import type { Bm25Index } from './lib/search';
import type { ExamStyle } from './lib/style';
import type { TopicStat } from './lib/mastery';
import type { Citation, DocRec } from './lib/types';
import type { LlmProvider } from './lib/llm';
import type { Progress, Settings } from './store';
import type { useDocs } from './store';

export type View = 'library' | 'ask' | 'exam' | 'map' | 'review' | 'settings';

export interface AppCtx {
  t: T;
  lang: Lang;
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
  go: (v: View, opts?: { query?: string; focusTopic?: string }) => void;
  pending: { query?: string; focusTopic?: string };
  openSource: (c: Citation) => void;
  loadSample: () => Promise<void>;
  busy: string | null;
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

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
