import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfLines } from '../src/lib/pdf';
import { structurePages } from '../src/lib/structure';
import { looksLikeExam } from '../src/lib/style';
import type { DocRec } from '../src/lib/types';

export async function loadSampleDocs(): Promise<DocRec[]> {
  const manifest = JSON.parse(readFileSync('public/sample/manifest.json', 'utf8')) as { file: string; title: string }[];
  const docs: DocRec[] = [];
  for (const m of manifest) {
    const data = new Uint8Array(readFileSync(`public/sample/${m.file}`));
    const pdf = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;
    const pages = structurePages(await extractPdfLines(pdf));
    const title = pages[0]?.headings[0] ?? m.file;
    const text = pages.map((p) => p.text).join('\n');
    docs.push({ id: m.file, name: m.file, kind: 'pdf', title, pages, isExam: looksLikeExam(m.file, text), addedAt: 0 });
  }
  return docs;
}
