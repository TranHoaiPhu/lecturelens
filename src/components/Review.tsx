import { useState } from 'react';
import { useApp, stripNum } from '../ctx';
import { dueCards, gradeToScore, newCard, review, DAY, type Grade } from '../lib/srs';
import { extractFacts } from '../lib/questions';
import { SourceQuote } from './Cite';

export function Review() {
  const { t, lang, progress, setProgress, index } = useApp();
  const [shown, setShown] = useState(false);
  const [built, setBuilt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const due = dueCards(progress.cards, now);
  const card = due[0];

  function build() {
    const facts = extractFacts(index.chunks);
    const have = new Set(progress.cards.map((c) => c.id));
    const fresh = facts
      .filter((f) => f.kind === 'definition')
      .map((f) =>
        newCard('def-' + f.term, lang === 'vi' ? `${f.term} là gì?` : `What is ${f.term}?`, f.sentence, f.chunk.topic, {
          n: 1, chunkId: f.chunk.id, docId: f.chunk.docId, docName: f.chunk.docName, page: f.chunk.page, topic: f.chunk.topic, snippet: f.sentence, start: f.start, end: f.end,
        }),
      )
      .filter((c) => !have.has(c.id));
    setProgress((p) => ({ ...p, cards: [...p.cards, ...fresh] }));
    setBuilt(fresh.length);
    setNow(Date.now());
  }

  function grade(g: Grade) {
    const at = Date.now();
    setProgress((p) => ({
      ...p,
      cards: p.cards.map((c) => (c.id === card.id ? review(c, g, at) : c)),
      attempts: [...p.attempts, { topic: card.topic, score: gradeToScore(g), at, via: 'review' }],
    }));
    setShown(false);
    setNow(at);
  }

  const preview = (g: Grade) => {
    const n = review(card, g, now);
    const d = n.due - now;
    return d < DAY ? `${Math.round(d / 60000)} ${t.rev_min}` : `${Math.round(d / DAY)} ${t.rev_day}`;
  };

  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.rev_kicker}</span>
        <h1>{t.rev_title}</h1>
        <p className="lede">{t.rev_due(due.length)} · {t.rev_total(progress.cards.length)}</p>
      </header>
      {card ? (
        <div className="card">
          <div className="card-topic">{stripNum(card.topic)}</div>
          <p className="card-front">{card.front}</p>
          {shown ? (
            <>
              <hr />
              <p className="card-back">{card.back}</p>
              <SourceQuote c={card.source} />
              <div className="grades">
                {(['again', 'hard', 'good', 'easy'] as Grade[]).map((g) => (
                  <button key={g} className={'grade g-' + g} onClick={() => grade(g)}>
                    <span>{t[`rev_${g}`]}</span>
                    <small>{t.rev_next}: {preview(g)}</small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button className="btn primary" onClick={() => setShown(true)}>{t.rev_show}</button>
          )}
        </div>
      ) : (
        <p className="muted">{progress.cards.length ? t.rev_done : t.rev_empty}</p>
      )}
      <div className="row">
        <button className="btn" onClick={build} disabled={!index.chunks.length}>{t.rev_build}</button>
        {built !== null && <span className="muted small">{t.rev_built(built)}</span>}
      </div>
    </section>
  );
}
