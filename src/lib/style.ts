// Learns the "house style" of a course from past exams the student uploaded:
// question counts per type, points per question, duration, section names and
// the verbs used in essay prompts. Supports Vietnamese, English, Spanish, French.
import { detectLang, type DocLang } from './text';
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
  numbering: string; // e.g. "Câu", "Question", "Pregunta"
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

export function defaultStyleFor(lang: DocLang): ExamStyle {
  if (lang === 'vi') return DEFAULT_STYLE;
  if (lang === 'es') {
    return {
      source: null,
      mcq: 4,
      tf: 2,
      essay: 2,
      mcqPoints: 1,
      tfPoints: 1,
      essayPoints: 2,
      durationMin: 45,
      objectiveTitle: 'Parte I. Opción múltiple',
      essayTitle: 'Parte II. Desarrollo',
      verbs: ['Explique', 'Compare', 'Describa'],
      numbering: 'Pregunta',
    };
  }
  if (lang === 'fr') {
    return {
      source: null,
      mcq: 4,
      tf: 2,
      essay: 2,
      mcqPoints: 1,
      tfPoints: 1,
      essayPoints: 2,
      durationMin: 45,
      objectiveTitle: 'Partie I. Choix multiple',
      essayTitle: 'Partie II. Rédaction',
      verbs: ['Expliquez', 'Comparez', 'Décrivez'],
      numbering: 'Question',
    };
  }
  return {
    source: null,
    mcq: 4,
    tf: 2,
    essay: 2,
    mcqPoints: 1,
    tfPoints: 1,
    essayPoints: 2,
    durationMin: 45,
    objectiveTitle: 'Part I. Multiple choice',
    essayTitle: 'Part II. Written answers',
    verbs: ['Explain', 'Compare', 'Describe'],
    numbering: 'Question',
  };
}

const Q_RE = /\b(Câu|Question|Pregunta|Q)\s*(\d+)\s*(?:\(([\d.,]+)\s*(?:điểm|đ|points?|pts?|puntos?)\))?\s*[.:]?/gi;

export function looksLikeExam(name: string, text: string): boolean {
  const n = (text.match(/\b(Câu|Question|Pregunta)\s*\d+\s*\(/gi) ?? []).length;
  return /(đề|de[-_ ]?thi|exam|examen|parcial|quiz|midterm|final|kiểm tra)/i.test(name) ? n >= 1 : n >= 3;
}

export function learnStyle(docs: DocRec[]): ExamStyle {
  const exams = docs.filter((d) => d.isExam);
  if (!exams.length) {
    if (!docs.length) return DEFAULT_STYLE;
    const sample = docs.map((d) => d.pages.map((p) => p.text).join('\n')).join('\n');
    return defaultStyleFor(detectLang(sample));
  }
  const text = exams.map((d) => d.pages.map((p) => p.text).join('\n')).join('\n');
  const fallback = defaultStyleFor(detectLang(text));
  const marks = [...text.matchAll(Q_RE)];
  if (!marks.length) return { ...fallback, source: exams[0].name };
  const qs = marks.map((m, i) => ({
    label: m[1],
    points: m[3] ? Number(m[3].replace(',', '.')) : NaN,
    body: text
      .slice((m.index ?? 0) + m[0].length, marks[i + 1]?.index ?? text.length)
      .split(/\n(?=Phần|Parte|Part|Partie|PHẦN|PARTE|PART)/)[0]
      .trim(),
  }));
  let mcq = 0, tf = 0, essay = 0;
  const pts = { mcq: [] as number[], tf: [] as number[], essay: [] as number[] };
  const verbs = new Map<string, number>();
  for (const q of qs) {
    let kind: 'mcq' | 'tf' | 'essay';
    if (/(^|\s)A[.)]\s.+\sB[.)]\s/s.test(q.body)) kind = 'mcq';
    else if (/(đúng hay sai|đúng\/sai|true or false|true\/false|verdadero o falso|verdadero\/falso|vrai ou faux)/i.test(q.body)) kind = 'tf';
    else kind = 'essay';
    if (kind === 'mcq') mcq++;
    else if (kind === 'tf') tf++;
    else {
      essay++;
      const v = /^(Trình bày|So sánh|Nêu|Giải thích|Phân tích|Chứng minh|Cho biết|Mô tả|Viết|Explain|Compare|Describe|State|Discuss|Analyze|Analyse|Outline|Prove|Define|Explique|Describa|Analice|Defina|Indique|Señale|Exponga|Justifique|Expliquez|Comparez|Décrivez)/i.exec(
        q.body,
      );
      if (v) verbs.set(v[1], (verbs.get(v[1]) ?? 0) + 1);
    }
    if (!Number.isNaN(q.points)) pts[kind].push(q.points);
  }
  const avg = (xs: number[], d: number) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 4) / 4 : d);
  const dur = /(\d{2,3})\s*(phút|minutes?|minutos?|mins?)/i.exec(text);
  const secObj = /(Phần\s+[IVX1-9]+\.?\s*Trắc nghiệm|Parte\s+[IVX1-9]+\.?\s*Opci[oó]n m[uú]ltiple|Part\s+[IVX1-9]+\.?\s*Multiple choice|Partie\s+[IVX1-9]+\.?\s*Choix multiple)/i.exec(
    text,
  );
  const secEss = /(Phần\s+[IVX1-9]+\.?\s*Tự luận|Parte\s+[IVX1-9]+\.?\s*(?:Desarrollo|Preguntas de desarrollo|Respuesta corta|Ensayo)|Part\s+[IVX1-9]+\.?\s*(?:Written answers?|Essay|Short answers?|Written)|Partie\s+[IVX1-9]+\.?\s*R[eé]daction)/i.exec(
    text,
  );
  const firstLbl = qs[0].label.toLowerCase();
  const numbering = firstLbl.startsWith('c') ? 'Câu' : firstLbl.startsWith('p') ? 'Pregunta' : 'Question';
  return {
    source: exams.map((e) => e.name).join(', '),
    mcq,
    tf,
    essay,
    mcqPoints: avg(pts.mcq, fallback.mcqPoints),
    tfPoints: avg(pts.tf, avg(pts.mcq, fallback.tfPoints)),
    essayPoints: avg(pts.essay, fallback.essayPoints),
    durationMin: dur ? Number(dur[1]) : fallback.durationMin,
    objectiveTitle: secObj ? secObj[1] : fallback.objectiveTitle,
    essayTitle: secEss ? secEss[1] : fallback.essayTitle,
    verbs: verbs.size ? [...verbs.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]) : fallback.verbs,
    numbering,
  };
}
