// Learns the "house style" of a course from past exams the student uploaded:
// question counts per type, points per question, duration, section names and
// the verbs used in essay prompts.
import type { DocRec } from './types';

export interface ExamStyle {
  source: string | null;
  mcq: number;
  tf: number;
  essay: number;
  mcqPoints: number;
  tfPoints: number;
  essayPoints: number;
  durationMin: number;
  objectiveTitle: string;
  essayTitle: string;
  verbs: string[];
  numbering: string; // e.g. "Câu" or "Question"
}

export const DEFAULT_STYLE: ExamStyle = {
  source: null,
  mcq: 4,
  tf: 2,
  essay: 2,
  mcqPoints: 0.5,
  tfPoints: 0.5,
  essayPoints: 2,
  durationMin: 45,
  objectiveTitle: 'Phần I. Trắc nghiệm',
  essayTitle: 'Phần II. Tự luận',
  verbs: ['Trình bày', 'So sánh', 'Nêu'],
  numbering: 'Câu',
};

const Q_RE = /(Câu|Question|Q)\s*(\d+)\s*(?:\(([\d.,]+)\s*(?:điểm|đ|points?|pts?)\))?\s*[.:]?/gi;

export function looksLikeExam(name: string, text: string): boolean {
  const n = (text.match(/(Câu|Question)\s*\d+\s*\(/gi) ?? []).length;
  return /(đề|de[-_ ]?thi|exam|quiz|midterm|final|kiểm tra)/i.test(name) ? n >= 1 : n >= 3;
}

export function learnStyle(docs: DocRec[]): ExamStyle {
  const exams = docs.filter((d) => d.isExam);
  if (!exams.length) return DEFAULT_STYLE;
  const text = exams.map((d) => d.pages.map((p) => p.text).join('\n')).join('\n');
  const marks = [...text.matchAll(Q_RE)];
  if (!marks.length) return { ...DEFAULT_STYLE, source: exams[0].name };
  const qs = marks.map((m, i) => ({
    label: m[1],
    points: m[3] ? Number(m[3].replace(',', '.')) : NaN,
    body: text.slice((m.index ?? 0) + m[0].length, marks[i + 1]?.index ?? text.length).split(/\n(?=Phần|Part|PHẦN)/)[0].trim(),
  }));
  let mcq = 0, tf = 0, essay = 0;
  const pts = { mcq: [] as number[], tf: [] as number[], essay: [] as number[] };
  const verbs = new Map<string, number>();
  for (const q of qs) {
    let kind: 'mcq' | 'tf' | 'essay';
    if (/(^|\s)A[.)]\s.+\sB[.)]\s/s.test(q.body)) kind = 'mcq';
    else if (/(đúng hay sai|đúng\/sai|true or false|true\/false)/i.test(q.body)) kind = 'tf';
    else kind = 'essay';
    if (kind === 'mcq') mcq++;
    else if (kind === 'tf') tf++;
    else {
      essay++;
      const v = /^(Trình bày|So sánh|Nêu|Giải thích|Phân tích|Chứng minh|Cho biết|Mô tả|Viết|Explain|Compare|Describe|Prove)/i.exec(q.body);
      if (v) verbs.set(v[1], (verbs.get(v[1]) ?? 0) + 1);
    }
    if (!Number.isNaN(q.points)) pts[kind].push(q.points);
  }
  const avg = (xs: number[], d: number) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 4) / 4 : d);
  const dur = /(\d{2,3})\s*(phút|minutes|min)/i.exec(text);
  const secObj = /(Phần\s+[IVX1-9]+\.?\s*Trắc nghiệm|Part\s+[IVX1-9]+\.?\s*Multiple choice)/i.exec(text);
  const secEss = /(Phần\s+[IVX1-9]+\.?\s*Tự luận|Part\s+[IVX1-9]+\.?\s*(Essay|Written|Short answer))/i.exec(text);
  return {
    source: exams.map((e) => e.name).join(', '),
    mcq,
    tf,
    essay,
    mcqPoints: avg(pts.mcq, DEFAULT_STYLE.mcqPoints),
    tfPoints: avg(pts.tf, avg(pts.mcq, DEFAULT_STYLE.tfPoints)),
    essayPoints: avg(pts.essay, DEFAULT_STYLE.essayPoints),
    durationMin: dur ? Number(dur[1]) : DEFAULT_STYLE.durationMin,
    objectiveTitle: secObj ? secObj[1] : DEFAULT_STYLE.objectiveTitle,
    essayTitle: secEss ? secEss[1] : DEFAULT_STYLE.essayTitle,
    verbs: verbs.size ? [...verbs.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]) : DEFAULT_STYLE.verbs,
    numbering: qs[0].label.toLowerCase().startsWith('c') ? 'Câu' : 'Question',
  };
}
