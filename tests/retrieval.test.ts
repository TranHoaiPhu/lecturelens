import { beforeAll, describe, expect, it } from 'vitest';
import { loadSampleDocs } from './helpers';
import { buildIndex, chunkDoc, type Bm25Index } from '../src/lib/search';
import { answerOffline } from '../src/lib/answer';
import type { DocRec } from '../src/lib/types';

let docs: DocRec[];
let index: Bm25Index;
beforeAll(async () => {
  docs = await loadSampleDocs();
  index = buildIndex(docs);
});

const pageText = (docId: string, page: number) => docs.find((d) => d.id === docId)!.pages.find((p) => p.page === page)!.text;

describe('pdf extraction', () => {
  it('loads all sample PDFs with Vietnamese text and headings', () => {
    expect(docs).toHaveLength(4);
    const l1 = docs[0];
    expect(l1.title).toMatch(/^Bài giảng 1\. Độ phức tạp thuật toán/);
    expect(l1.pages.flatMap((p) => p.headings)).toContain('1.5 Sắp xếp nhanh');
    expect(l1.pages.map((p) => p.text).join(' ')).not.toMatch(/Trang \d/);
  });
  it('detects the past exam and keeps it out of the Q&A index', () => {
    expect(docs.filter((d) => d.isExam).map((d) => d.id)).toEqual(['04-de-thi-giua-ky-mau.pdf']);
    expect(index.chunks.some((c) => c.docId.startsWith('04-'))).toBe(false);
  });
  it('chunks are exact slices of their page and carry their section topic', () => {
    for (const d of docs.filter((x) => !x.isExam)) {
      for (const c of chunkDoc(d)) {
        expect(pageText(c.docId, c.page).slice(c.start, c.end)).toBe(c.text);
        expect(c.topic.length).toBeGreaterThan(0);
      }
    }
  });
});

// Ground-truth: question -> (doc, section, fact that must appear in the answer)
const GOLD: [string, string, RegExp, RegExp][] = [
  ['Trường hợp xấu nhất của sắp xếp nhanh là gì?', '01-', /1\.5 Sắp xếp nhanh/, /O\(n²\)/],
  ['sap xep nhanh truong hop xau nhat', '01-', /1\.5 Sắp xếp nhanh/, /O\(n²\)/],
  ['Ngăn xếp hoạt động theo nguyên tắc nào?', '02-', /2\.2 Ngăn xếp/, /LIFO/],
  ['Hàng đợi là gì?', '02-', /2\.3 Hàng đợi/, /FIFO/],
  ['Hệ số tải của bảng băm là gì?', '03-', /3\.4 Bảng băm/, /tỉ số/],
  ['Duyệt trung thứ tự cây nhị phân tìm kiếm cho kết quả gì?', '03-', /3\.2 Cây nhị phân tìm kiếm/, /tăng dần/],
  ['Độ phức tạp của sắp xếp trộn', '01-', /1\.4 Sắp xếp trộn/, /O\(n log n\)/],
  ['Cây AVL cân bằng như thế nào?', '03-', /3\.3 Cây AVL/, /quay/],
  ['What is a stack (LIFO)?', '02-', /2\.2 Ngăn xếp/, /LIFO/],
  ['Phương pháp giải quyết đụng độ trong bảng băm', '03-', /3\.4 Bảng băm/, /nối kết|địa chỉ mở/],
];

describe('retrieval + grounded answers', () => {
  it.each(GOLD)('%s', (q, doc, topic, fact) => {
    const hits = index.search(q, 3);
    expect(hits[0].chunk.docId.startsWith(doc)).toBe(true);
    expect(hits[0].chunk.topic).toMatch(topic);
    const a = answerOffline(index, q);
    expect(a.status).toBe('answered');
    expect(a.parts.map((p) => p.text).join(' ')).toMatch(fact);
  });

  it('every citation quotes its page verbatim at the stated offsets and page', () => {
    for (const [q] of GOLD) {
      const a = answerOffline(index, q);
      expect(a.citations.length).toBeGreaterThan(0);
      for (const c of a.citations) {
        const t = pageText(c.docId, c.page);
        expect(t.slice(c.start, c.end)).toBe(c.snippet);
      }
      // each answer sentence is itself one of its cited snippets (extractive)
      for (const p of a.parts) {
        expect(p.cites.length).toBeGreaterThan(0);
        expect(p.cites.some((n) => a.citations[n - 1].snippet === p.text)).toBe(true);
      }
    }
  });

  it('cited page numbers match where the sentence physically is in the PDF', () => {
    const a = answerOffline(index, 'Trường hợp xấu nhất của sắp xếp nhanh');
    const c = a.citations.find((x) => /O\(n²\)/.test(x.snippet))!;
    const doc = docs.find((d) => d.id === c.docId)!;
    const pagesWith = doc.pages.filter((p) => p.text.includes(c.snippet)).map((p) => p.page);
    expect(pagesWith).toContain(c.page);
  });

  it('a sentence split across a page break is quoted from both pages', () => {
    const a = answerOffline(index, 'Cây AVL cân bằng như thế nào?');
    const pages = a.citations.map((c) => c.page);
    expect(pages).toContain(2);
    expect(pages).toContain(3);
    expect(a.parts.map((p) => p.text).join(' ')).toMatch(/cây AVL dùng các phép quay/);
  });

  it('answers about a named section stay inside that section', () => {
    const a = answerOffline(index, 'Độ phức tạp của sắp xếp trộn?');
    expect(new Set(a.citations.map((c) => c.topic))).toEqual(new Set(['1.4 Sắp xếp trộn']));
  });

  it('refuses questions the documents do not cover', () => {
    for (const q of ['Thủ đô của nước Pháp là gì?', 'Công thức tính đạo hàm của sin x', 'mạng nơ-ron tích chập']) {
      expect(answerOffline(index, q).status).toBe('not_found');
    }
  });
});
