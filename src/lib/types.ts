export interface PageRec {
  page: number; // 1-based page number as printed in the source
  text: string; // normalised page text; paragraphs and headings separated by \n
  headings: string[]; // heading lines found on this page, in order
}

export type DocKind = 'pdf' | 'text' | 'image';

export interface DocRec {
  id: string;
  name: string;
  kind: DocKind;
  title: string;
  pages: PageRec[];
  isExam: boolean;
  addedAt: number;
  sampleCourseId?: string;
  lang?: 'vi' | 'en' | 'es' | 'fr';
}

export interface Chunk {
  id: string;
  docId: string;
  docName: string;
  docTitle: string;
  page: number;
  topic: string;
  text: string;
  start: number; // offset into page text
  end: number;
}

export interface Citation {
  n: number;
  chunkId: string;
  docId: string;
  docName: string;
  page: number;
  topic: string;
  snippet: string; // verbatim substring of the cited page text
  start: number;
  end: number;
}

export interface Answer {
  status: 'answered' | 'not_found';
  mode: 'offline' | 'llm';
  semantic?: boolean;
  parts: { text: string; cites: number[] }[];
  citations: Citation[];
  confidence: number; // 0..1
  note?: string;
}

export type QType = 'mcq' | 'tf' | 'essay';

export interface Question {
  id: string;
  type: QType;
  topic: string;
  prompt: string;
  options?: string[];
  answerIndex?: number;
  answerBool?: boolean;
  reference?: string;
  keywords?: string[];
  points: number;
  source: Citation;
}

export interface Exam {
  id: string;
  title: string;
  createdAt: number;
  durationMin: number;
  sections: { title: string; questions: Question[] }[];
  styleNote: string;
  lang?: 'vi' | 'en' | 'es' | 'fr';
  numbering?: string;
}

export interface QResult {
  qid: string;
  topic: string;
  score: number; // 0..1
  earned: number;
  points: number;
  feedback: string;
  missing?: string[];
}

export interface Attempt {
  topic: string;
  score: number;
  at: number;
  via: 'exam' | 'review';
}

export interface Card {
  id: string;
  front: string;
  back: string;
  topic: string;
  source: Citation;
  ef: number;
  interval: number; // days
  reps: number;
  due: number; // epoch ms
  lapses: number;
}
