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
