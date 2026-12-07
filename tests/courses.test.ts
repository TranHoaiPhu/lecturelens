import { beforeAll, describe, expect, it } from 'vitest';
import { loadSampleCourse } from './helpers';
import { buildIndex, type Bm25Index } from '../src/lib/search';
import { answerOffline } from '../src/lib/answer';
import { learnStyle } from '../src/lib/style';
import { generateExam, gradeQuestion } from '../src/lib/questions';
import { detectLang, type DocLang } from '../src/lib/text';
import type { DocRec } from '../src/lib/types';

interface CourseSpec {
  id: string;
  lang: DocLang;
  expectedHeadings: string[];
  examFile: string;
  expectedStyle: {
    mcq: number;
    tf: number;
    essay: number;
    durationMin: number;
    numbering: string;
    objectiveTitle: string;
    essayTitle: string;
  };
  inScope: {
    question: string;
    docPrefix: string;
    topicPattern: RegExp;
    answerPattern: RegExp;
  };
  outOfScope: string[];
  docLangMarker: RegExp;
  mcqPoints?: number;
}

const SPECS: CourseSpec[] = [
  {
    id: 'biology-en',
    lang: 'en',
    expectedHeadings: ['1.1 What is a cell', '1.6 Mitochondria', '2.3 Light-dependent reactions', '3.3 Glycolysis'],
    examFile: '04-sample-midterm.pdf',
    expectedStyle: {
      mcq: 3,
      tf: 1,
      essay: 3,
      durationMin: 60,
      numbering: 'Question',
      objectiveTitle: 'Part I. Multiple choice',
      essayTitle: 'Part II. Written answers',
    },
    inScope: {
      question: 'What does the mitochondrion do?',
      docPrefix: '01-',
      topicPattern: /1\.6 Mitochondria/i,
      answerPattern: /ATP|oxidative phosphorylation|organelles/i,
    },
    outOfScope: ['What is the capital of France?', 'Who won the 1998 World Cup?'],
    docLangMarker: /^(Which term|Fill in the blank|True or false|Explain|Describe|Compare|What |How |Why |State )/,
  },
  {
    id: 'physics-en',
    lang: 'en',
    expectedHeadings: [
      "1.1 Newton's three laws",
      '1.4 The third law: action and reaction',
      '2.1 What is kinetic energy',
      '3.4 Elastic collisions',
    ],
    examFile: '04-sample-midterm.pdf',
    expectedStyle: {
      mcq: 3,
      tf: 1,
      essay: 3,
      durationMin: 50,
      numbering: 'Question',
      objectiveTitle: 'Part I. Multiple choice',
      essayTitle: 'Part II. Written answers',
    },
    inScope: {
      question: "What does Newton's third law state?",
      docPrefix: '01-',
      topicPattern: /1\.4 The third law/i,
      answerPattern: /reaction|opposite direction|equal magnitude|conservation of momentum/i,
    },
    outOfScope: ['What is the capital of France?', 'How does photosynthesis produce glucose?'],
    docLangMarker: /^(Which term|Fill in the blank|True or false|Explain|Describe|Compare|What |How |Why |State )/,
  },
  {
    id: 'economics-en',
    lang: 'en',
    expectedHeadings: [
      '1.1 The supply and demand model',
      '1.4 Market equilibrium',
      '2.1 What is price elasticity',
      '3.5 Nominal and real GDP',
    ],
    examFile: '04-sample-midterm.pdf',
    expectedStyle: {
      mcq: 3,
      tf: 1,
      essay: 3,
      durationMin: 60,
      numbering: 'Question',
      objectiveTitle: 'Part I. Multiple choice',
      essayTitle: 'Part II. Written answers',
    },
    inScope: {
      question: 'What is market equilibrium?',
      docPrefix: '01-',
      topicPattern: /1\.4 Market equilibrium/i,
      answerPattern: /quantity demanded|market clears/i,
    },
    outOfScope: ['What is the capital of France?', 'How many protons does carbon have?'],
    docLangMarker: /^(Which term|Fill in the blank|True or false|Explain|Describe|Compare|What |How |Why |State )/,
  },
  {
    id: 'chemistry-en',
    lang: 'en',
    expectedHeadings: ['1.1 What is an atom', '1.3 The nucleus', '2.1 What is the periodic table', '3.2 Ionic bonds'],
    examFile: '04-sample-midterm.pdf',
    expectedStyle: {
      mcq: 3,
      tf: 1,
      essay: 3,
      durationMin: 60,
      numbering: 'Question',
      objectiveTitle: 'Part I. Multiple choice',
      essayTitle: 'Part II. Written answers',
    },
    inScope: {
      question: 'What are isotopes?',
      docPrefix: '01-',
      topicPattern: /1\.[35] /i,
      answerPattern: /isotope/i,
    },
    outOfScope: ['What is the capital of France?', 'Who won the 1998 World Cup?'],
    docLangMarker: /^(Which term|Fill in the blank|True or false|Explain|Describe|Compare|What |How |Why |State )/,
  },
  {
    id: 'dsa-en',
    lang: 'en',
    mcqPoints: 0.5,
    expectedHeadings: ['1.5 Quicksort', '2.2 Stacks', '3.2 Binary search trees', '3.4 Hash tables'],
    examFile: '04-sample-midterm.pdf',
    expectedStyle: {
      mcq: 3,
      tf: 1,
      essay: 3,
      durationMin: 60,
      numbering: 'Question',
      objectiveTitle: 'Part I. Multiple choice',
      essayTitle: 'Part II. Written answers',
    },
    inScope: {
      question: 'What is the worst case of quicksort?',
      docPrefix: '01-',
      topicPattern: /1\.5 Quicksort/i,
      answerPattern: /O\(n²\)/,
    },
    outOfScope: ['What is the capital of France?', 'How do I bake bread?'],
    docLangMarker: /^(Which term|Fill in the blank|True or false|Explain|Describe|Compare|What |How |Why |State )/,
  },
];

describe.each(SPECS)('international sample course: $id', (spec) => {
  let docs: DocRec[];
  let index: Bm25Index;

  beforeAll(async () => {
    docs = await loadSampleCourse(spec.id);
    index = buildIndex(docs);
  });

  const pageText = (docId: string, page: number) => docs.find((d) => d.id === docId)!.pages.find((p) => p.page === page)!.text;

  it('extracts PDFs, strips page footers, detects doc language and lecture sections', () => {
    expect(docs).toHaveLength(4);
    expect(docs.filter((d) => d.isExam).map((d) => d.id)).toEqual([spec.examFile]);
    const headings = docs.filter((d) => !d.isExam).flatMap((d) => d.pages.flatMap((p) => p.headings));
    for (const h of spec.expectedHeadings) {
      expect(headings).toContain(h);
    }
    const allText = docs.map((d) => d.pages.map((p) => p.text).join('\n')).join('\n');
    expect(allText).not.toMatch(/^(?:Page|Página|Trang)\s+\d+$/m);
    for (const d of docs) {
      expect(detectLang(d.pages.map((p) => p.text).join(' '))).toBe(spec.lang);
    }
  });

  it('learns exam style (counts, duration, numbering, headings) from the past exam', () => {
    const s = learnStyle(docs);
    expect(s).toMatchObject(spec.expectedStyle);
    expect(s.mcqPoints).toBe(spec.mcqPoints ?? 1);
    expect(s.essayPoints).toBe(2);
  });

  it('generates well-formed exams in the document language with verbatim citations and no fragments', () => {
    const style = learnStyle(docs);
    for (const seed of [1, 7, 42]) {
      const ex = generateExam(index, style, { seed });
      expect(ex.lang).toBe(spec.lang);
      expect(ex.numbering).toBe(spec.expectedStyle.numbering);
      expect(ex.durationMin).toBe(spec.expectedStyle.durationMin);
      expect(ex.sections[0].title).toContain(spec.expectedStyle.objectiveTitle);
      expect(ex.sections[1].title).toContain(spec.expectedStyle.essayTitle);

      const qs = ex.sections.flatMap((s) => s.questions);
      expect(qs.filter((q) => q.type === 'mcq')).toHaveLength(spec.expectedStyle.mcq);
      expect(qs.filter((q) => q.type === 'tf')).toHaveLength(spec.expectedStyle.tf);
      expect(qs.filter((q) => q.type === 'essay')).toHaveLength(spec.expectedStyle.essay);

      for (const q of qs) {
        // No lowercase starts, all prompts terminate cleanly with ?, : or .
        expect(q.prompt).not.toMatch(/^\p{Ll}/u);
        expect(q.prompt).toMatch(/[?.:]$/);
        expect(q.prompt).toMatch(spec.docLangMarker);
        // Never leak Wikipedia attribution lines into exam prompts
        expect(q.prompt).not.toMatch(/wikipedia|CC BY-SA|oldid=/i);

        // Exact verbatim citation
        const text = pageText(q.source.docId, q.source.page);
        expect(text.slice(q.source.start, q.source.end)).toBe(q.source.snippet);

        if (q.type === 'mcq') {
          expect(q.options).toHaveLength(4);
          expect(new Set(q.options!.map((o) => o.toLowerCase())).size).toBe(4);
          expect(gradeQuestion(q, q.answerIndex).score).toBe(1);
          expect(gradeQuestion(q, (q.answerIndex! + 1) % 4).score).toBe(0);
        } else if (q.type === 'tf') {
          if (q.answerBool) expect(q.prompt).toContain(q.source.snippet);
          else expect(q.prompt).not.toContain(q.source.snippet);
          expect(gradeQuestion(q, q.answerBool).score).toBe(1);
          expect(gradeQuestion(q, !q.answerBool).score).toBe(0);
        } else if (q.type === 'essay') {
          expect(q.keywords!.length).toBeGreaterThanOrEqual(3);
          expect(gradeQuestion(q, q.reference).score).toBeGreaterThanOrEqual(0.8);
          expect(gradeQuestion(q, 'I do not know.').score).toBe(0);
        }
      }
    }
  });

  it('answers in-scope question with verbatim citation from the right lecture section', () => {
    const a = answerOffline(index, spec.inScope.question);
    expect(a.status).toBe('answered');
    expect(a.citations.length).toBeGreaterThan(0);
    expect(a.citations.some((c) => c.docId.startsWith(spec.inScope.docPrefix) && spec.inScope.topicPattern.test(c.topic))).toBe(true);
    expect(a.parts.map((p) => p.text).join(' ')).toMatch(spec.inScope.answerPattern);
    for (const c of a.citations) {
      expect(pageText(c.docId, c.page).slice(c.start, c.end)).toBe(c.snippet);
    }
  });

  it('refuses out-of-scope questions', () => {
    for (const q of spec.outOfScope) {
      expect(answerOffline(index, q).status).toBe('not_found');
    }
  });
});
