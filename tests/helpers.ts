import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfLines } from '../src/lib/pdf';
import { structurePages } from '../src/lib/structure';
import { looksLikeExam } from '../src/lib/style';
import { detectLang } from '../src/lib/text';
import type { DocRec } from '../src/lib/types';

export interface SampleCourseMeta {
  id: string;
  lang: 'vi' | 'en' | 'es' | 'fr';
  dir: string;
  name: Record<string, string>;
  subject: string;
  level: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  sources: { title: string; url: string; file: string }[];
}

export function listSampleCourses(): SampleCourseMeta[] {
  return JSON.parse(readFileSync('public/sample/courses.json', 'utf8')) as SampleCourseMeta[];
}

async function loadDir(baseDir: string, sampleCourseId?: string): Promise<DocRec[]> {
  const manifest = JSON.parse(readFileSync(join(baseDir, 'manifest.json'), 'utf8')) as { file: string; title: string }[];
  const docs: DocRec[] = [];
  for (const m of manifest) {
    const data = new Uint8Array(readFileSync(join(baseDir, m.file)));
    const pdf = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;
    const pages = structurePages(await extractPdfLines(pdf));
    const title = pages[0]?.headings[0] ?? m.file;
    const text = pages.map((p) => p.text).join('\n');
    docs.push({
      id: m.file,
      name: m.file,
      kind: 'pdf',
      title,
      pages,
      isExam: looksLikeExam(m.file, text),
      addedAt: 0,
      sampleCourseId,
      lang: detectLang(text),
    });
  }
  return docs;
}

/** A bundled English sample course (public/sample/<dir>). */
export async function loadSampleCourse(courseId = 'dsa-en'): Promise<DocRec[]> {
  const course = listSampleCourses().find((c) => c.id === courseId);
  if (!course) throw new Error(`Unknown sample course: ${courseId}`);
  return loadDir(course.dir ? join('public/sample', course.dir) : 'public/sample', course.id);
}

/** Test-only Vietnamese fixture (user-uploaded Vietnamese PDFs stay supported; not bundled in the app). */
export async function loadViFixtureDocs(): Promise<DocRec[]> {
  return loadDir('tests/fixtures/vi');
}

/** Default fixture for the Vietnamese-specific retrieval/exam tests. */
export async function loadSampleDocs(): Promise<DocRec[]> {
  return loadViFixtureDocs();
}
