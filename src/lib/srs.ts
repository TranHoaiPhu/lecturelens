// SM-2 spaced repetition (Wozniak 1990) with four answer buttons.
import type { Card, Citation } from './types';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
const Q: Record<Grade, number> = { again: 1, hard: 3, good: 4, easy: 5 };
export const DAY = 86_400_000;

export function newCard(id: string, front: string, back: string, topic: string, source: Citation, now = Date.now()): Card {
  return { id, front, back, topic, source, ef: 2.5, interval: 0, reps: 0, due: now, lapses: 0 };
}

export function review(card: Card, g: Grade, now = Date.now()): Card {
  const q = Q[g];
  let { ef, interval, reps, lapses } = card;
  if (q < 3) {
    reps = 0;
    interval = 0; // relearn: show again in 10 minutes
    lapses++;
  } else {
    reps++;
    if (reps === 1) interval = g === 'easy' ? 4 : 1;
    else if (reps === 2) interval = g === 'hard' ? 3 : 6;
    else interval = Math.round(interval * ef * (g === 'hard' ? 0.8 : g === 'easy' ? 1.3 : 1));
  }
  ef = Math.max(1.3, ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  const due = interval === 0 ? now + 10 * 60_000 : now + interval * DAY;
  return { ...card, ef, interval, reps, lapses, due };
}

export function dueCards(cards: Card[], now = Date.now()) {
  return cards.filter((c) => c.due <= now).sort((a, b) => a.due - b.due);
}

export function gradeToScore(g: Grade) {
  return g === 'again' ? 0 : g === 'hard' ? 0.6 : 1;
}
