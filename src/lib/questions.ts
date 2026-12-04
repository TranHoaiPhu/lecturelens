// Offline question generation by extraction from the student's documents, and
// grading. Every question carries the exact source sentence it came from.
import type { Bm25Index } from './search';
import type { ExamStyle } from './style';
import { fold, sentences, words } from './text';
import { rng, type Rng } from './rng';
import type { Chunk, Citation, Exam, QResult, Question } from './types';

const CX_RE = /(?:O|Omega|Theta|Θ|Ω)\((?:[^()]|\([^()]*\))*\)/g;
const BAD_TERM_START = /^(đây|đó|nó|trường hợp|nhược điểm|ưu điểm|độ phức tạp|công thức|lời giải|khi|nếu|hai thao tác|thao tác|cả hai|trong|nhờ|tuy nhiên|mọi|các|this|it|the worst|there)/i;

export interface Fact {
  kind: 'definition' | 'complexity';
  term?: string;
  definition?: string;
  sentence: string;
  chunk: Chunk;
  start: number;
  end: number;
  cx?: string[];
}

export function isVietnamese(text: string): boolean {
  const s = text.slice(0, 4000);
  const vi = (s.match(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/gi) ?? []).length;
  return vi / Math.max(1, s.length) > 0.02;
}

function citeOf(f: { chunk: Chunk; start: number; end: number; sentence: string }, n = 1): Citation {
  const c = f.chunk;
  return { n, chunkId: c.id, docId: c.docId, docName: c.docName, page: c.page, topic: c.topic, snippet: f.sentence, start: f.start, end: f.end };
}

export function extractFacts(chunks: Chunk[]): Fact[] {
  const facts: Fact[] = [];
  for (const c of chunks) {
    for (const s of sentences(c.text)) {
      // skip fragments cut by a page break: they read badly as questions
      if (!/^[\p{Lu}\d]/u.test(s.text) || !/[.!?]$/.test(s.text)) continue;
      const base = { sentence: s.text, chunk: c, start: c.start + s.start, end: c.start + s.end };
      const d = /^(.{3,70}?)\s+(là|is|are)\s+(.{12,})$/u.exec(s.text);
      if (d && !BAD_TERM_START.test(d[1]) && d[1].split(/\s+/).length <= 9 && !/[,:;]/.test(d[1]) && d[3].split(/\s+/).length >= 6) {
        facts.push({ ...base, kind: 'definition', term: d[1].trim(), definition: d[3].replace(/[.]$/, '') });
      }
      const cx = s.text.match(CX_RE);
      if (cx && cx.length) facts.push({ ...base, kind: 'complexity', cx: [...new Set(cx)] });
    }
  }
  return facts;
}

function stripNumber(h: string) {
  return h.replace(/^\s*(chương|bài giảng|chapter|lecture)?\s*[\dIVX]+(\.\d+)*\.?\s*/i, '').trim();
}
function lcFirst(s: string) {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

interface Pool {
  terms: string[];
  cx: string[];
}

function makeMcqDefinition(f: Fact, pool: Pool, r: Rng, vi: boolean, id: string, points: number): Question | null {
  const others = r.shuffle(pool.terms.filter((t) => fold(t).toLowerCase() !== fold(f.term!).toLowerCase())).slice(0, 3);
  if (others.length < 3) return null;
  const opts = r.shuffle([f.term!, ...others]);
  return {
    id, type: 'mcq', topic: f.chunk.topic, points,
    prompt: vi ? `Khái niệm nào được mô tả như sau: “${f.definition}”?` : `Which concept is described as: “${f.definition}”?`,
    options: opts, answerIndex: opts.indexOf(f.term!), source: citeOf(f),
  };
}

function blankCx(sentence: string, cx: string, vi: boolean) {
  const i = sentence.indexOf(cx);
  return sentence.slice(0, i) + (vi ? '_____' : '_____') + sentence.slice(i + cx.length);
}

function makeMcqCx(f: Fact, pool: Pool, r: Rng, vi: boolean, id: string, points: number): Question | null {
  const target = r.pick(f.cx!);
  const others = r.shuffle(pool.cx.filter((x) => !f.cx!.includes(x))).slice(0, 3);
  if (others.length < 3) return null;
  const opts = r.shuffle([target, ...others]);
  return {
    id, type: 'mcq', topic: f.chunk.topic, points,
    prompt: (vi ? 'Điền vào chỗ trống: ' : 'Fill in the blank: ') + blankCx(f.sentence, target, vi),
    options: opts, answerIndex: opts.indexOf(target), source: citeOf(f),
  };
}

function makeTf(f: Fact, pool: Pool, r: Rng, vi: boolean, id: string, points: number): Question | null {
  const truth = r.next() < 0.5;
  let stmt = f.sentence;
  if (!truth) {
    if (f.kind === 'complexity') {
      const target = r.pick(f.cx!);
      const alt = r.shuffle(pool.cx.filter((x) => !f.cx!.includes(x)))[0];
      if (!alt) return null;
      stmt = f.sentence.replace(target, alt);
    } else {
      const alt = r.shuffle(pool.terms.filter((t) => fold(t) !== fold(f.term!)))[0];
      if (!alt) return null;
      stmt = `${alt} ${vi ? 'là' : 'is'} ${f.definition}.`;
    }
  }
  return {
    id, type: 'tf', topic: f.chunk.topic, points,
    prompt: (vi ? 'Đúng hay sai: ' : 'True or false: ') + stmt,
    answerBool: truth, source: citeOf(f),
  };
}

function makeEssay(index: Bm25Index, topic: string, chunks: Chunk[], style: ExamStyle, vi: boolean, id: string, points: number, r: Rng): Question | null {
  if (!chunks.length) return null;
  const name = stripNumber(topic);
  // reference answer: the most keyword-dense sentences of the section
  const sents = chunks.flatMap((c) => sentences(c.text).map((s) => ({ c, s })));
  const scored = sents
    .map((x) => ({ ...x, w: index.keywords(x.s.text, 4).length + (x.s.text.match(CX_RE)?.length ?? 0) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 3);
  const reference = scored.map((x) => x.s.text).join(' ');
  const kws: string[] = [];
  for (const k of [...(reference.match(CX_RE) ?? []), ...index.keywords(reference, 8)]) {
    const f = fold(k.toLowerCase());
    if (!kws.some((x) => fold(x.toLowerCase()).includes(f) || f.includes(fold(x.toLowerCase())))) kws.push(k);
  }
  kws.splice(6);
  const lead = scored[0];
  const verb = / và | and /.test(name) && style.verbs.some((v) => /so sánh|compare/i.test(v)) ? style.verbs.find((v) => /so sánh|compare/i.test(v))! : style.verbs.find((v) => !/so sánh|compare/i.test(v)) ?? style.verbs[0];
  const prompt = /^(so sánh|trình bày|nêu|compare|explain)/i.test(name)
    ? `${name}.`
    : vi
    ? /so sánh/i.test(verb)
      ? `${verb} ${lcFirst(name)}.`
      : `${verb} ${r.pick(['khái niệm, đặc điểm và độ phức tạp liên quan đến', 'những ý chính về', 'ý tưởng và tính chất của'])} ${lcFirst(name)}.`
    : `${/compare/i.test(verb) ? 'Compare' : 'Explain'} ${lcFirst(name)}.`;
  return {
    id, type: 'essay', topic, points, prompt, reference, keywords: kws,
    source: citeOf({ chunk: lead.c, start: lead.c.start + lead.s.start, end: lead.c.start + lead.s.end, sentence: lead.s.text }),
  };
}

export interface GenOptions {
  seed?: number;
  scale?: number; // 1 = same size as the course's past exam, 2 = double
  topicWeight?: (topic: string) => number; // >1 to favour weak topics
  title?: string;
}

export function generateExam(index: Bm25Index, style: ExamStyle, opts: GenOptions = {}): Exam {
  const seed = opts.seed ?? Date.now();
  const r = rng(seed);
  const chunks = index.chunks;
  const vi = isVietnamese(chunks.map((c) => c.text).join(' '));
  const facts = extractFacts(chunks);
  const pool: Pool = {
    terms: [...new Map(facts.filter((f) => f.kind === 'definition').map((f) => [fold(f.term!).toLowerCase(), f.term!])).values()],
    cx: [...new Set(facts.flatMap((f) => f.cx ?? []))],
  };
  const w = opts.topicWeight ?? (() => 1);
  const weightedPick = <T extends { chunk?: Chunk; topic?: string }>(xs: T[], topicOf: (x: T) => string): T | undefined => {
    if (!xs.length) return undefined;
    const ws = xs.map((x) => Math.max(0.05, w(topicOf(x))));
    let t = r.next() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < xs.length; i++) if ((t -= ws[i]) <= 0) return xs[i];
    return xs[xs.length - 1];
  };
  const scale = opts.scale ?? 1;
  const nMcq = Math.max(1, Math.round(style.mcq * scale));
  const nTf = Math.round(style.tf * scale);
  const nEssay = Math.max(1, Math.round(style.essay * scale));
  const used = new Set<string>();
  const usedTopicsObjective = new Map<string, number>();
  const take = (make: (f: Fact, id: string) => Question | null, kinds: Fact['kind'][], id: string): Question | null => {
    for (let tries = 0; tries < 40; tries++) {
      const avail = facts.filter((f) => kinds.includes(f.kind) && !used.has(f.sentence));
      // spread across topics: penalise topics already used
      const f = weightedPick(avail, (x) => x.chunk.topic);
      if (!f) return null;
      const penalty = usedTopicsObjective.get(f.chunk.topic) ?? 0;
      if (penalty && r.next() < 0.6) continue;
      const q = make(f, id);
      used.add(f.sentence);
      if (q) {
        usedTopicsObjective.set(f.chunk.topic, penalty + 1);
        return q;
      }
    }
    return null;
  };
  const objective: Question[] = [];
  for (let i = 0; i < nMcq; i++) {
    const useDef = r.next() < 0.5;
    const q =
      take((f, id) => (useDef ? makeMcqDefinition(f, pool, r, vi, id, style.mcqPoints) : makeMcqCx(f, pool, r, vi, id, style.mcqPoints)), [useDef ? 'definition' : 'complexity'], `q${objective.length + 1}`) ??
      take((f, id) => (f.kind === 'definition' ? makeMcqDefinition(f, pool, r, vi, id, style.mcqPoints) : makeMcqCx(f, pool, r, vi, id, style.mcqPoints)), ['definition', 'complexity'], `q${objective.length + 1}`);
    if (q) objective.push(q);
  }
  for (let i = 0; i < nTf; i++) {
    const q = take((f, id) => makeTf(f, pool, r, vi, id, style.tfPoints), ['definition', 'complexity'], `q${objective.length + 1}`);
    if (q) objective.push(q);
  }
  const byTopic = new Map<string, Chunk[]>();
  for (const c of chunks) byTopic.set(c.topic, [...(byTopic.get(c.topic) ?? []), c]);
  const topics = [...byTopic.keys()].filter((t) => byTopic.get(t)![0].docTitle !== t).filter((t) => (byTopic.get(t)?.length ?? 0) >= 2 || byTopic.get(t)![0].text.length > 200);
  const essays: Question[] = [];
  const usedT = new Set<string>();
  for (let i = 0; i < nEssay; i++) {
    const t = weightedPick(topics.filter((x) => !usedT.has(x)).map((x) => ({ topic: x })), (x) => x.topic!);
    if (!t) break;
    usedT.add(t.topic!);
    const q = makeEssay(index, t.topic!, byTopic.get(t.topic!)!, style, vi, `q${objective.length + essays.length + 1}`, style.essayPoints, r);
    if (q) essays.push(q);
  }
  const sum = (qs: Question[]) => qs.reduce((a, q) => a + q.points, 0);
  const fmt = (x: number) => (vi ? x.toString().replace('.', ',') : x.toString());
  const ptsWord = vi ? 'điểm' : 'points';
  return {
    id: `exam-${seed}`,
    title: opts.title ?? (vi ? 'Đề luyện tập' : 'Practice exam'),
    createdAt: Date.now(),
    durationMin: Math.round(style.durationMin * scale),
    styleNote: style.source ?? '',
    sections: [
      { title: `${style.objectiveTitle} (${fmt(sum(objective))} ${ptsWord})`, questions: objective },
      { title: `${style.essayTitle} (${fmt(sum(essays))} ${ptsWord})`, questions: essays },
    ].filter((s) => s.questions.length),
  };
}

export type Response = number | boolean | string | undefined;

export function gradeQuestion(q: Question, resp: Response): QResult {
  const base = { qid: q.id, topic: q.topic, points: q.points };
  if (q.type === 'mcq') {
    const ok = resp === q.answerIndex;
    return { ...base, score: ok ? 1 : 0, earned: ok ? q.points : 0, feedback: ok ? 'correct' : 'incorrect' };
  }
  if (q.type === 'tf') {
    const ok = resp === q.answerBool;
    return { ...base, score: ok ? 1 : 0, earned: ok ? q.points : 0, feedback: ok ? 'correct' : 'incorrect' };
  }
  const text = typeof resp === 'string' ? resp : '';
  const ans = fold(text.toLowerCase()).replace(/\s+/g, ' ');
  const ansWords = new Set(words(text).map((w) => fold(w)));
  const kws = q.keywords ?? [];
  const missing: string[] = [];
  let hit = 0;
  for (const k of kws) {
    const fk = fold(k.toLowerCase()).replace(/\s+/g, ' ');
    const ok = fk.includes('(') ? ans.replace(/\s/g, '').includes(fk.replace(/\s/g, '')) : ansWords.has(fk) || ans.includes(fk);
    if (ok) hit++;
    else missing.push(k);
  }
  const score = kws.length ? hit / kws.length : 0;
  const earned = Math.round(score * q.points * 4) / 4;
  return { ...base, score, earned, feedback: 'keywords', missing };
}
