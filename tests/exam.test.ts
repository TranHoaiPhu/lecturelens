import { beforeAll, describe, expect, it } from 'vitest';
import { loadSampleDocs } from './helpers';
import { buildIndex, type Bm25Index } from '../src/lib/search';
import { learnStyle, DEFAULT_STYLE } from '../src/lib/style';
import { generateExam, gradeQuestion } from '../src/lib/questions';
import type { DocRec } from '../src/lib/types';

let docs: DocRec[];
let index: Bm25Index;
beforeAll(async () => {
  docs = await loadSampleDocs();
  index = buildIndex(docs);
});

describe('course style learned from the past exam', () => {
  it('reads question mix, points, duration and section names', () => {
    const s = learnStyle(docs);
    expect(s).toMatchObject({ mcq: 3, tf: 1, essay: 3, mcqPoints: 0.5, essayPoints: 2, durationMin: 60, numbering: 'Câu' });
    expect(s.objectiveTitle).toBe('Phần I. Trắc nghiệm');
    expect(s.verbs).toContain('Trình bày');
  });
  it('falls back to a default style with no exam uploaded', () => {
    expect(learnStyle(docs.filter((d) => !d.isExam))).toEqual(DEFAULT_STYLE);
  });
});

describe('generated practice exam', () => {
  it('mirrors the course style and is grounded in source sentences', () => {
    const style = learnStyle(docs);
    for (const seed of [1, 2, 3, 42, 99]) {
      const ex = generateExam(index, style, { seed });
      const qs = ex.sections.flatMap((s) => s.questions);
      expect(qs.filter((q) => q.type === 'essay')).toHaveLength(3);
      expect(qs.filter((q) => q.type !== 'essay')).toHaveLength(4);
      expect(ex.durationMin).toBe(60);
      for (const q of qs) {
        const page = docs.find((d) => d.id === q.source.docId)!.pages.find((p) => p.page === q.source.page)!;
        expect(page.text.slice(q.source.start, q.source.end)).toBe(q.source.snippet);
        if (q.type === 'mcq') {
          expect(q.options).toHaveLength(4);
          expect(new Set(q.options).size).toBe(4);
          const ans = q.options![q.answerIndex!];
          // the correct option must be supported by the cited sentence
          expect(q.source.snippet.includes(ans) || q.source.snippet.startsWith(ans.split(' (')[0])).toBe(true);
        }
        if (q.type === 'tf' && q.answerBool) expect(q.prompt).toContain(q.source.snippet);
        if (q.type === 'tf' && !q.answerBool) expect(q.prompt).not.toContain(q.source.snippet);
        if (q.type === 'essay') expect(q.keywords!.length).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('is reproducible for a seed and different across seeds', () => {
    const style = learnStyle(docs);
    const a = generateExam(index, style, { seed: 5 });
    const b = generateExam(index, style, { seed: 5 });
    const c = generateExam(index, style, { seed: 6 });
    const p = (e: typeof a) => e.sections.flatMap((s) => s.questions.map((q) => q.prompt)).join('|');
    expect(p(a)).toBe(p(b));
    expect(p(a)).not.toBe(p(c));
  });
  it('focuses on weak topics when weighted', () => {
    const style = { ...learnStyle(docs), mcq: 6, tf: 0, essay: 1 };
    let hits = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const ex = generateExam(index, style, { seed, topicWeight: (t) => (/Bảng băm|Ngăn xếp/.test(t) ? 25 : 0.05) });
      hits += ex.sections.flatMap((s) => s.questions).filter((q) => /Bảng băm|Ngăn xếp/.test(q.topic)).length;
    }
    expect(hits / (20 * 7)).toBeGreaterThan(0.45);
  });
});

describe('grading', () => {
  it('grades objective questions exactly and essays by key ideas', () => {
    const ex = generateExam(index, learnStyle(docs), { seed: 3 });
    const qs = ex.sections.flatMap((s) => s.questions);
    for (const q of qs) {
      if (q.type === 'mcq') {
        expect(gradeQuestion(q, q.answerIndex).earned).toBe(q.points);
        expect(gradeQuestion(q, (q.answerIndex! + 1) % 4).earned).toBe(0);
      } else if (q.type === 'tf') {
        expect(gradeQuestion(q, q.answerBool).score).toBe(1);
        expect(gradeQuestion(q, !q.answerBool).score).toBe(0);
      } else {
        expect(gradeQuestion(q, q.reference).score).toBeGreaterThanOrEqual(0.8);
        expect(gradeQuestion(q, 'Em không biết.').score).toBe(0);
        const half = gradeQuestion(q, q.keywords!.slice(0, 2).join(', '));
        expect(half.score).toBeGreaterThan(0);
        expect(half.missing!.length).toBe(q.keywords!.length - 2);
      }
    }
  });
});
