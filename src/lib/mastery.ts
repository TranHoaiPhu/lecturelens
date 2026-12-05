// Per-topic mastery from graded attempts: a recency-weighted Beta posterior.
import type { Attempt } from './types';

export type Level = 'unseen' | 'weak' | 'shaky' | 'solid';

export interface TopicStat {
  topic: string;
  mastery: number; // 0..1 posterior mean
  attempts: number;
  level: Level;
  lastAt?: number;
}

export function topicStats(topics: string[], attempts: Attempt[], now = Date.now()): TopicStat[] {
  return topics.map((topic) => {
    const xs = attempts.filter((a) => a.topic === topic).sort((a, b) => b.at - a.at);
    let a = 1, b = 1;
    xs.forEach((x, i) => {
      const w = Math.pow(0.85, i) * (x.via === 'review' ? 0.6 : 1);
      a += w * x.score;
      b += w * (1 - x.score);
    });
    const mastery = a / (a + b);
    const level: Level = !xs.length ? 'unseen' : mastery < 0.5 ? 'weak' : mastery < 0.75 ? 'shaky' : 'solid';
    void now;
    return { topic, mastery, attempts: xs.length, level, lastAt: xs[0]?.at };
  });
}

/** Weight >1 for topics the student is weak on or hasn't practised. */
export function weaknessWeight(stats: TopicStat[]) {
  const m = new Map(stats.map((s) => [s.topic, s]));
  return (topic: string) => {
    const s = m.get(topic);
    if (!s || s.level === 'unseen') return 1.6;
    return 0.4 + 2.2 * (1 - s.mastery);
  };
}

function localDay(ms: number): number {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** Consecutive local calendar days with at least one attempt, ending today or yesterday. */
export function streakDays(attempts: Attempt[], now = Date.now()): number {
  if (!attempts.length) return 0;
  const today = localDay(now);
  const days = new Set<number>();
  for (const a of attempts) {
    const d = localDay(a.at);
    if (d <= today) days.add(d);
  }
  let cur = days.has(today) ? today : days.has(today - 1) ? today - 1 : -1;
  if (cur === -1) return 0;
  let count = 0;
  while (days.has(cur)) {
    count++;
    cur--;
  }
  return count;
}

/** Clamped integer percentage 0..100 (0 when whole <= 0). */
export function percent(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

/** Mean mastery percentage (0..100) across practised topics (attempts > 0). */
export function meanMasteryPct(stats: TopicStat[]): number {
  const practised = stats.filter((s) => s.attempts > 0);
  if (!practised.length) return 0;
  const mean = practised.reduce((sum, s) => sum + s.mastery, 0) / practised.length;
  return Math.max(0, Math.min(100, Math.round(mean * 100)));
}

/** Today's flashcard review completion based on local calendar day. */
export function reviewTodayProgress(attempts: Attempt[], dueCount: number, now = Date.now()) {
  const today = localDay(now);
  const reviewed = attempts.filter((a) => a.via === 'review' && localDay(a.at) === today).length;
  const total = reviewed + Math.max(0, dueCount);
  return { reviewed, total, pct: percent(reviewed, total) };
}
