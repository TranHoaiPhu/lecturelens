import { describe, expect, it } from 'vitest';
import { newCard, review, dueCards, DAY } from '../src/lib/srs';
import { topicStats, weaknessWeight } from '../src/lib/mastery';
import { parseCitedText, answerWithLlm } from '../src/lib/answer';
import { ScriptedProvider } from '../src/lib/llm';
import { Bm25Index } from '../src/lib/search';
import type { Chunk, Citation } from '../src/lib/types';

const src: Citation = { n: 1, chunkId: 'c', docId: 'd', docName: 'd.pdf', page: 1, topic: 't', snippet: 's', start: 0, end: 1 };

describe('SM-2 spaced repetition', () => {
  it('grows intervals on success and resets on lapse', () => {
    const t0 = 1_000_000;
    let c = newCard('1', 'f', 'b', 't', src, t0);
    c = review(c, 'good', t0);
    expect(c.interval).toBe(1);
    c = review(c, 'good', t0);
    expect(c.interval).toBe(6);
    c = review(c, 'good', t0);
    expect(c.interval).toBe(15);
    c = review(c, 'again', t0);
    expect(c).toMatchObject({ interval: 0, reps: 0, lapses: 1 });
    expect(c.due).toBe(t0 + 10 * 60_000);
    expect(c.ef).toBeGreaterThanOrEqual(1.3);
  });
  it('lists only due cards', () => {
    const now = 10 * DAY;
    const a = { ...newCard('a', '', '', 't', src), due: now - 1 };
    const b = { ...newCard('b', '', '', 't', src), due: now + DAY };
    expect(dueCards([a, b], now).map((x) => x.id)).toEqual(['a']);
  });
});

describe('topic mastery', () => {
  it('classifies weak, solid and unseen topics and weights weak ones higher', () => {
    const at = (topic: string, score: number, i: number) => ({ topic, score, at: i, via: 'exam' as const });
    const stats = topicStats(['A', 'B', 'C'], [at('A', 0, 1), at('A', 0, 2), at('A', 1, 0), at('B', 1, 1), at('B', 1, 2), at('B', 1, 3), at('B', 1, 4)]);
    const by = Object.fromEntries(stats.map((s) => [s.topic, s]));
    expect(by.A.level).toBe('weak');
    expect(by.B.level).toBe('solid');
    expect(by.C.level).toBe('unseen');
    const w = weaknessWeight(stats);
    expect(w('A')).toBeGreaterThan(w('B'));
  });
});

describe('LLM citation guard', () => {
  it('drops citations that point at passages that were not provided', () => {
    const { parts, dropped } = parseCitedText('Ngăn xếp là LIFO [1]. Hàng đợi là FIFO [2][9]. Câu không trích dẫn.', 2);
    expect(parts.map((p) => p.cites)).toEqual([[1], [2], []]);
    expect(dropped).toBe(1);
  });
  it('falls back to the extractive answer when the model cites nothing', async () => {
    const chunk: Chunk = { id: 'x', docId: 'd', docName: 'd', docTitle: 'T', page: 2, topic: 'Ngăn xếp', text: 'Ngăn xếp hoạt động theo nguyên tắc LIFO.', start: 0, end: 40 };
    const idx = new Bm25Index([chunk, { ...chunk, id: 'y', topic: 'Khác', text: 'Bảng băm dùng hàm băm.' }]);
    const a = await answerWithLlm(idx, 'Ngăn xếp hoạt động theo nguyên tắc nào?', new ScriptedProvider(() => 'Theo kiểu LIFO.'), 'vi');
    expect(a.mode).toBe('offline');
    expect(a.citations[0].page).toBe(2);
    const b = await answerWithLlm(idx, 'Ngăn xếp hoạt động theo nguyên tắc nào?', new ScriptedProvider(() => 'Ngăn xếp theo LIFO, vào sau ra trước [1].'), 'vi');
    expect(b.mode).toBe('llm');
    expect(b.citations).toHaveLength(1);
    expect(b.citations[0].snippet).toBe(chunk.text);
  });
});
