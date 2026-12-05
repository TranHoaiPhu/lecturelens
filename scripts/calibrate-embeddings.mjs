// Calibrate cosine similarity thresholds for Xenova/multilingual-e5-small (q8)
// against the sample DSA course PDFs (matching src/lib/{pdf,structure,search}.ts)
// plus a small English mirror corpus for VI -> EN verification.
// Usage: node scripts/calibrate-embeddings.mjs
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pipeline } from '@huggingface/transformers';

const MODEL_ID = 'Xenova/multilingual-e5-small';
const DTYPE = 'q8';

const FOOTER_RE = /^(trang|page|slide)?\s*\d{1,4}(\s*(\/|of|trên)\s*\d{1,4})?$/i;
const EXAM_RE = /(đề thi|kiểm tra giữa kỳ|kiểm tra cuối kỳ|midterm|final exam|thời gian làm bài|câu\s*1\b.*câu\s*2\b)/is;
const MAX_WORDS = 70;

const VI_DIACRITIC_RE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const VI_ASCII_RE = /\b(cua|khong|nhung|trong|duoc|nhu|the nao|la gi|cac|mot|nguoi|nay|voi|cho|tai sao|lam sao|bao nhieu|hoat dong|thu do)\b/i;

function langBucket(s) {
  if (VI_DIACRITIC_RE.test(s) || VI_ASCII_RE.test(s)) return 'vi';
  if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(s)) return 'cjk';
  if (/[\u0400-\u04ff]/.test(s)) return 'cyrillic';
  return 'latin';
}

function nfc(s) {
  return s.normalize('NFC');
}

function sentences(s) {
  const out = [];
  let start = 0;
  const push = (a, b) => {
    const raw = s.slice(a, b);
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (t.length > 1) out.push({ text: t, start: a + lead, end: a + lead + t.length });
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\n') {
      push(start, i);
      start = i + 1;
    } else if ((c === '.' || c === '!' || c === '?') && (i + 1 === s.length || /\s/.test(s[i + 1]))) {
      const before = s.slice(Math.max(0, i - 2), i);
      if (/(^|\s)\p{L}$/u.test(before)) continue;
      push(start, i + 1);
      start = i + 1;
    }
  }
  push(start, s.length);
  return out;
}

function median(xs) {
  if (!xs.length) return 0;
  const a = xs.slice().sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
}

async function extractPdfLines(doc) {
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const lines = [];
    let text = '';
    let size = 0;
    let lastY = null;
    const flush = () => {
      if (text.trim()) lines.push({ text, size });
      text = '';
      size = 0;
    };
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform[5];
      const h = Math.abs(it.transform[3]) || it.height;
      if (lastY !== null && Math.abs(y - lastY) > Math.max(2, h * 0.5) && text) flush();
      if (it.str) {
        text += it.str;
        size = Math.max(size, h);
      }
      lastY = y;
      if (it.hasEOL) flush();
    }
    flush();
    pages.push(lines);
  }
  return pages;
}

function structurePages(rawPages) {
  const sizes = [];
  for (const p of rawPages) for (const l of p) if (l.size > 0) for (let i = 0; i < l.text.length; i++) sizes.push(l.size);
  const body = median(sizes);
  return rawPages.map((lines, i) => {
    const kept = lines
      .map((l) => ({ ...l, text: nfc(l.text).replace(/\s+/g, ' ').trim() }))
      .filter((l) => l.text && !FOOTER_RE.test(l.text));
    const headings = [];
    const paras = [];
    let cur = '';
    for (const l of kept) {
      const isHeading = body > 0 && l.size >= body * 1.18 && l.text.length < 140;
      if (isHeading) {
        if (cur) paras.push(cur);
        cur = '';
        if (paras.length && headings.length && paras[paras.length - 1] === headings[headings.length - 1]) {
          const joined = headings.pop() + ' ' + l.text;
          paras[paras.length - 1] = joined;
          headings.push(joined);
        } else {
          headings.push(l.text);
          paras.push(l.text);
        }
      } else {
        cur = cur ? cur + ' ' + l.text : l.text;
        if (/[.!?:]$/.test(l.text) && l.text.length < 60) {
          paras.push(cur);
          cur = '';
        }
      }
    }
    if (cur) paras.push(cur);
    return { page: i + 1, text: paras.join('\n'), headings };
  });
}

function chunkDoc(doc) {
  const out = [];
  let topic = doc.title;
  let sawSection = false;
  for (const pg of doc.pages) {
    let offset = 0;
    for (const para of pg.text.split('\n')) {
      const pStart = pg.text.indexOf(para, offset);
      offset = pStart + para.length;
      if (pg.headings.includes(para)) {
        if (para !== doc.title || sawSection) {
          topic = para;
          sawSection = true;
        }
        continue;
      }
      const sents = sentences(para);
      let i = 0;
      while (i < sents.length) {
        let j = i;
        let wc = 0;
        while (j < sents.length && (j === i || wc + sents[j].text.split(/\s+/).length <= MAX_WORDS)) {
          wc += sents[j].text.split(/\s+/).length;
          j++;
        }
        const start = pStart + sents[i].start;
        const end = pStart + sents[j - 1].end;
        out.push({
          id: `${doc.id}:${pg.page}:${start}`,
          docId: doc.id,
          docName: doc.name,
          docTitle: doc.title,
          page: pg.page,
          topic,
          text: pg.text.slice(start, end),
          start,
          end,
        });
        i = j;
      }
    }
  }
  return out;
}

async function loadChunks() {
  const manifest = JSON.parse(readFileSync('public/sample/manifest.json', 'utf8'));
  const chunks = [];
  for (const m of manifest) {
    const data = new Uint8Array(readFileSync(`public/sample/${m.file}`));
    const pdf = await pdfjs.getDocument({ data, useSystemFonts: false }).promise;
    const pages = structurePages(await extractPdfLines(pdf));
    const title = pages[0]?.headings[0] ?? m.file;
    const text = pages.map((p) => p.text).join('\n');
    const isExam = EXAM_RE.test(m.file + ' ' + text.slice(0, 1200));
    if (!isExam) {
      chunks.push(...chunkDoc({ id: m.file, name: m.file, title, pages }));
    }
  }
  return chunks;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

async function embedBatch(extractor, texts, kind) {
  const prefix = kind === 'query' ? 'query: ' : 'passage: ';
  const tensor = await extractor(
    texts.map((t) => prefix + t),
    { pooling: 'mean', normalize: true },
  );
  const dim = tensor.dims[tensor.dims.length - 1];
  return texts.map((_, i) => new Float32Array(tensor.data.slice(i * dim, (i + 1) * dim)));
}

function passageText(c) {
  return c.topic && c.topic !== c.docTitle ? `${c.topic}: ${c.text}` : c.text;
}

const SAME_THRESH = 0.84;
const CROSS_THRESH = 0.795;

const IN_SCOPE_VI = [
  'Trường hợp xấu nhất của sắp xếp nhanh là gì?',
  'Ngăn xếp hoạt động theo nguyên tắc nào?',
  'Hàng đợi là gì?',
  'Hệ số tải của bảng băm là gì?',
  'Duyệt trung thứ tự cây nhị phân tìm kiếm cho kết quả gì?',
  'Độ phức tạp của sắp xếp trộn là bao nhiêu?',
  'Cây AVL cân bằng như thế nào?',
  'Phương pháp giải quyết đụng độ trong bảng băm',
  'Khi nào nên dùng mảng thay vì danh sách liên kết?',
  'Sắp xếp chèn có ổn định không?',
  'Làm sao tránh trường hợp xấu nhất khi chọn chốt?',
  'Hàng đợi ưu tiên thường được cài đặt bằng cấu trúc gì?',
];

const IN_SCOPE_EN = [
  'What is the worst case of quicksort?',
  'How does a stack work?',
  'What is a queue and its main operations?',
  'What is the load factor of a hash table?',
  'What does in-order traversal of a binary search tree produce?',
  'What is the time complexity of merge sort?',
  'How does an AVL tree stay balanced?',
  'How are collisions resolved in a hash table?',
  'When should I use an array instead of a linked list?',
  'Is insertion sort a stable sorting algorithm?',
  'How do you reduce the risk of worst-case pivot in quicksort?',
  'How is a priority queue typically implemented?',
];

const OUT_OF_SCOPE_VI = [
  'Thủ đô của nước Pháp là gì?',
  'Làm sao để nướng bánh mì ngon?',
  'Công thức tính đạo hàm của sin x là gì?',
  'Mạng nơ-ron tích chập hoạt động thế nào?',
  'Ai là người viết Truyện Kiều?',
  'Thời tiết hôm nay ở Hà Nội thế nào?',
  'Cách nấu phở bò truyền thống',
  'Quang hợp ở thực vật diễn ra ở đâu?',
  'Định luật II Newton phát biểu như thế nào?',
  'Giá vàng hôm nay bao nhiêu một lượng?',
  'Giao thức TCP khác UDP ở điểm nào?',
  'Cách học tiếng Anh hiệu quả cho sinh viên',
  'thu do cua nuoc phap la gi',
  'lam sao de nuong banh mi ngon',
];

const OUT_OF_SCOPE_EN = [
  'What is the capital of France?',
  'How do I bake bread?',
  'What is the derivative of sin(x)?',
  'How do convolutional neural networks work?',
  'Who wrote Romeo and Juliet?',
  'What is the weather in Tokyo today?',
  'How do you cook beef pho?',
  'Where does photosynthesis occur in plant cells?',
  'State Newton’s second law of motion.',
  'What is the difference between TCP and UDP?',
  'How does CRISPR gene editing work?',
  'Recommend a good budget laptop for college.',
];

const t0 = performance.now();
console.log(`Loading ${MODEL_ID} (dtype=${DTYPE})...`);
const extractor = await pipeline('feature-extraction', MODEL_ID, { dtype: DTYPE });
console.log(`Model ready in ${((performance.now() - t0) / 1000).toFixed(2)}s`);

const chunks = await loadChunks();
const tEmb = performance.now();
const cVecs = await embedBatch(extractor, chunks.map(passageText), 'passage');
console.log(`Embedded ${chunks.length} chunks in ${(performance.now() - tEmb).toFixed(0)}ms\n`);

async function evaluate(label, qs, expectedInScope) {
  const qVecs = await embedBatch(extractor, qs, 'query');
  let pass = 0;
  const sims = [];
  console.log(`--- ${label} ---`);
  for (let i = 0; i < qs.length; i++) {
    const scored = cVecs
      .map((v, j) => ({ sim: dot(qVecs[i], v), chunk: chunks[j] }))
      .sort((a, b) => b.sim - a.sim);
    const top = scored[0];
    const same = langBucket(qs[i]) === langBucket(top.chunk.text);
    const thresh = same ? SAME_THRESH : CROSS_THRESH;
    const accepted = top.sim >= thresh;
    const ok = accepted === expectedInScope;
    if (ok) pass++;
    sims.push(top.sim);
    console.log(
      `  ${ok ? 'OK  ' : 'MISS'} sim=${top.sim.toFixed(4)} (${same ? 'same ' : 'cross'} >=${thresh}) | p.${top.chunk.page} [${top.chunk.topic}] | ${qs[i]}`,
    );
  }
  console.log(
    `  => ${pass}/${qs.length} correct | sim min=${Math.min(...sims).toFixed(4)} mean=${(sims.reduce((a, b) => a + b, 0) / sims.length).toFixed(4)} max=${Math.max(...sims).toFixed(4)}\n`,
  );
  return { pass, total: qs.length };
}

const r1 = await evaluate('IN-SCOPE VI -> VI PDFs', IN_SCOPE_VI, true);
const r2 = await evaluate('IN-SCOPE EN -> VI PDFs', IN_SCOPE_EN, true);
const r3 = await evaluate('OUT-OF-SCOPE VI -> VI PDFs', OUT_OF_SCOPE_VI, false);
const r4 = await evaluate('OUT-OF-SCOPE EN -> VI PDFs', OUT_OF_SCOPE_EN, false);

const totalPass = r1.pass + r2.pass + r3.pass + r4.pass;
const totalN = r1.total + r2.total + r3.total + r4.total;
console.log(`TOTAL: ${totalPass}/${totalN} (${((100 * totalPass) / totalN).toFixed(1)}%) | Refusal precision: ${r3.pass + r4.pass}/${r3.total + r4.total} out-of-scope refused`);
