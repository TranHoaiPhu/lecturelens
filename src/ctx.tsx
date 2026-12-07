import { createContext, useContext } from 'react';
import type { T, Lang } from './i18n';
import type { Bm25Index } from './lib/search';
import { extractFacts } from './lib/questions';
import type { ExamStyle } from './lib/style';
import type { TopicStat } from './lib/mastery';
import { detectLang } from './lib/text';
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

export interface LoadSampleOpts {
  mode?: 'replace' | 'add';
  skipConfirm?: boolean;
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
  loadSample: (courseId?: string, opts?: LoadSampleOpts) => Promise<void>;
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

function lcFirstSafe(s: string): string {
  if (!s || /^(?:[A-Z]{2,}|Newton|Calvin|Bohr|Rutherford|Krebs)/.test(s)) return s;
  return s[0].toLowerCase() + s.slice(1);
}

function isEnPlural(term: string): boolean {
  return /(?:s|ia)$/i.test(term) && !/(?:sis|us|ss|ics|as)$/i.test(term);
}

function isEsPlural(term: string): boolean {
  return /^(?:los|las)\b/i.test(term) || (/(?:s)$/i.test(term) && !/(?:sis|is)$/i.test(term));
}

/** Generate clickable Ask suggestions in the document's language (so offline lexical search always hits). */
export function buildSuggestions(index: Bm25Index, _uiLang: Lang, max = 4): string[] {
  if (!index.chunks.length) return [];
  const docLang = detectLang(index.chunks.slice(0, 16).map((c) => c.text).join(' '));
  const facts = extractFacts(index.chunks).filter((f) => f.kind === 'definition');
  const topics = [...new Set(index.chunks.map((c) => c.topic))].filter((x) => /\d/.test(x));

  if (docLang === 'vi') {
    const hasQuick = index.chunks.some((c) => /Sắp xếp nhanh/.test(c.topic));
    const hasCx = index.chunks.some((c) => /O\(/.test(c.text));
    const defs = facts
      .filter((_, i) => i % 3 === 1)
      .slice(0, 2)
      .map((f) => (`${f.term!.replace(/\s*\(.*\)/, '')} là gì?`));
    const pick = hasCx
      ? topics
          .slice(3, 20)
          .filter((_, i) => i % 4 === 1)
          .slice(0, 2)
          .map((x) => (`Độ phức tạp của ${stripNum(x).toLowerCase()}?`))
      : [];
    return [
      ...(hasQuick ? ['Trường hợp xấu nhất của sắp xếp nhanh là gì?'] : []),
      ...defs,
      ...pick,
    ].slice(0, max);
  }

  if (docLang === 'es') {
    const lead: string[] = [];
    if (index.chunks.some((c) => /núcleo atómico/i.test(c.topic))) lead.push('¿Qué es un isótopo?');
    if (index.chunks.some((c) => /Enlace iónico/i.test(c.topic))) lead.push('¿Qué es un enlace iónico?');
    const defs = facts
      .filter((f) => f.term && f.term.length < 38)
      .slice(0, 3)
      .map((f) => (isEsPlural(f.term!) ? `¿Qué son ${lcFirstSafe(f.term!)}?` : `¿Qué es ${lcFirstSafe(f.term!)}?`));
    const seen = new Set<string>();
    return [...lead, ...defs]
      .filter((q) => (seen.has(q.toLowerCase()) ? false : (seen.add(q.toLowerCase()), true)))
      .slice(0, max);
  }

  // English (or French fallback)
  const lead: string[] = [];
  if (topics.some((tp) => /Quicksort/i.test(tp))) lead.push('What is the worst case of quicksort?');
  if (topics.some((tp) => /Hash tables/i.test(tp))) lead.push('How does a hash table resolve collisions?');
  if (topics.some((tp) => /Isotopes and atomic number/i.test(tp))) lead.push('What are isotopes?');
  if (topics.some((tp) => /Mitochondria/i.test(tp))) lead.push('What does the mitochondrion do?');
  if (topics.some((tp) => /third law/i.test(tp))) lead.push("What does Newton's third law state?");
  if (topics.some((tp) => /Market equilibrium/i.test(tp))) lead.push('What is market equilibrium?');
  const defs = facts
    .filter((f) => f.term && f.term.length < 36)
    .filter((_, i) => i % 2 === 0)
    .slice(0, 3)
    .map((f) => (isEnPlural(f.term!) ? `What are ${lcFirstSafe(f.term!)}?` : `What is ${lcFirstSafe(f.term!)}?`));
  const topicQs = topics
    .filter((tp) => !/^what /i.test(stripNum(tp)))
    .slice(1, 8)
    .filter((_, i) => i % 3 === 0)
    .map((tp) => {
      const name = lcFirstSafe(stripNum(tp).split(':')[0].trim());
      return isEnPlural(name) ? `What are ${name}?` : `What is ${name}?`;
    });
  const seen = new Set<string>();
  return [...lead, ...defs, ...topicQs]
    .filter((q) => (seen.has(q.toLowerCase()) ? false : (seen.add(q.toLowerCase()), true)))
    .slice(0, max);
}
