import { describe, expect, it } from 'vitest';
import { newCard, review, dueCards, DAY } from '../src/lib/srs';
import { topicStats, weaknessWeight, streakDays, percent, meanMasteryPct, reviewTodayProgress } from '../src/lib/mastery';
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

describe('streak and dashboard ring helpers', () => {
  const local = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
  const mk = (at: number, via: 'exam' | 'review' = 'exam') => ({ topic: 'A', score: 1, at, via });

  it('counts consecutive local calendar days ending today or yesterday', () => {
    const now = local(2026, 5, 10, 15, 0);
    expect(streakDays([], now)).toBe(0);
    // Single attempt today
    expect(streakDays([mk(local(2026, 5, 10, 9, 0))], now)).toBe(1);
    // Multiple attempts on same day count once
    expect(streakDays([mk(local(2026, 5, 10, 8, 0)), mk(local(2026, 5, 10, 14, 0))], now)).toBe(1);
    // Consecutive across local midnight (23:55 yesterday + 00:05 today)
    expect(streakDays([mk(local(2026, 5, 9, 23, 55)), mk(local(2026, 5, 10, 0, 5))], now)).toBe(2);
    // Active streak ending yesterday (student hasn't studied today yet)
    expect(streakDays([mk(local(2026, 5, 9, 20, 0)), mk(local(2026, 5, 8, 10, 0)), mk(local(2026, 5, 7, 10, 0))], now)).toBe(3);
    // Gap stops the streak
    expect(streakDays([mk(local(2026, 5, 10, 10, 0)), mk(local(2026, 5, 9, 10, 0)), mk(local(2026, 5, 7, 10, 0))], now)).toBe(2);
    // Last attempt 2 days ago breaks streak
    expect(streakDays([mk(local(2026, 5, 8, 22, 0))], now)).toBe(0);
  });

  it('computes percentages, mean mastery of practised topics, and today review ring', () => {
    expect(percent(0, 0)).toBe(0);
    expect(percent(3, 4)).toBe(75);
    expect(percent(12, 10)).toBe(100);

    const stats = topicStats(
      ['A', 'B', 'C'],
      [
        { topic: 'A', score: 1, at: 1, via: 'exam' },
        { topic: 'B', score: 0, at: 2, via: 'exam' },
      ],
    );
    expect(meanMasteryPct(topicStats(['A'], []))).toBe(0);
    // A has posterior (1+1)/(2+1) = 2/3, B has (1+0)/(2+1) = 1/3 -> mean = 0.5 -> 50% (C unseen ignored)
    expect(meanMasteryPct(stats)).toBe(50);

    const now = local(2026, 5, 10, 18, 0);
    const rev = reviewTodayProgress(
      [
        mk(local(2026, 5, 10, 9, 0), 'review'),
        mk(local(2026, 5, 10, 10, 0), 'review'),
        mk(local(2026, 5, 10, 11, 0), 'exam'), // exam does not count as review card
        mk(local(2026, 5, 9, 10, 0), 'review'), // yesterday ignored
      ],
      3,
      now,
    );
    expect(rev).toEqual({ reviewed: 2, total: 5, pct: 40 });
    expect(reviewTodayProgress([], 0, now)).toEqual({ reviewed: 0, total: 0, pct: 0 });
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
