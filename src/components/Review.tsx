import { useCallback, useEffect, useState } from 'react';
import { Layers, Plus, RotateCw } from 'lucide-react';
import { useApp, stripNum } from '../ctx';
import { dueCards, gradeToScore, newCard, review, DAY, type Grade } from '../lib/srs';
import { extractFacts } from '../lib/questions';
import { percent } from '../lib/mastery';
import { SourceQuote } from './Cite';
import { EmptyState, StatChip } from './ui';

const GRADES: Grade[] = ['again', 'hard', 'good', 'easy'];
const GRADE_COLORS: Record<Grade, string> = {
  again: 'var(--weak)',
  hard: 'var(--amber)',
  good: 'var(--green)',
  easy: 'var(--primary)',
};

export function Review({ embedded = false }: { embedded?: boolean }) {
  const { t, progress, setProgress, index } = useApp();
  const [shown, setShown] = useState(false);
  const [built, setBuilt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [session, setSession] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });

  const due = dueCards(progress.cards, now);
  const card = due[0];
  const sessionDone = session.again + session.hard + session.good + session.easy;
  const sessionTotal = sessionDone + due.length;
  const sessionPct = percent(sessionDone, sessionTotal);

  function build() {
    const facts = extractFacts(index.chunks);
    const have = new Set(progress.cards.map((c) => c.id));
    const fresh = facts
      .filter((f) => f.kind === 'definition')
      .map((f) => {
        const term = f.term!;
        const enPlural = /(?:s|ia)$/i.test(term) && !/(?:sis|us|ss|ics|as)$/i.test(term);
        const esPlural = /^(?:los|las)\b/i.test(term) || (/(?:s)$/i.test(term) && !/(?:sis|is)$/i.test(term));
        const front =
          f.lang === 'vi'
            ? `${term} là gì?`
            : f.lang === 'es'
              ? `${esPlural ? '¿Qué son' : '¿Qué es'} ${term.toLowerCase()}?`
              : f.lang === 'fr'
                ? `Qu'est-ce que ${term.toLowerCase()} ?`
                : `${enPlural ? 'What are' : 'What is'} ${term}?`;
        return newCard('def-' + f.term, front, f.sentence, f.chunk.topic, {
          n: 1,
          chunkId: f.chunk.id,
          docId: f.chunk.docId,
          docName: f.chunk.docName,
          page: f.chunk.page,
          topic: f.chunk.topic,
          snippet: f.sentence,
          start: f.start,
          end: f.end,
        });
      })
      .filter((c) => !have.has(c.id));
    setProgress((p) => ({ ...p, cards: [...p.cards, ...fresh] }));
    setBuilt(fresh.length);
    setNow(Date.now());
  }

  const grade = useCallback(
    (g: Grade) => {
      if (!card) return;
      const at = Date.now();
      setProgress((p) => ({
        ...p,
        cards: p.cards.map((c) => (c.id === card.id ? review(c, g, at) : c)),
        attempts: [...p.attempts, { topic: card.topic, score: gradeToScore(g), at, via: 'review' }],
      }));
      setSession((s) => ({ ...s, [g]: s[g] + 1 }));
      setShown(false);
      setNow(at);
    },
    [card, setProgress],
  );

  // Keyboard shortcuts: Space flips, 1-4 grade when flipped
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;

      if (e.code === 'Space' || e.key === ' ') {
        if (el?.closest('button, a, summary') && !el.closest('[role="tab"][aria-selected="true"]')) return;
        e.preventDefault();
        setShown((s) => !s);
        return;
      }
      if (shown && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        grade(GRADES[Number(e.key) - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, shown, grade]);

  const preview = (g: Grade) => {
    const n = review(card, g, now);
    const d = n.due - now;
    return d < DAY ? `${Math.round(d / 60000)} ${t.rev_min}` : `${Math.round(d / DAY)} ${t.rev_day}`;
  };

  // Empty deck
  if (progress.cards.length === 0) {
    return (
      <section className="view">
        {!embedded && (
          <header className="view-head">
            <h1 tabIndex={-1}>{t.rev_title}</h1>
          </header>
        )}
        <div className="review-stage">
          <EmptyState
            illustration="./illustrations/step-review.webp"
            title={t.rev_empty_title}
            description={t.rev_empty}
            action={
              index.chunks.length
                ? {
                    label: t.rev_build,
                    icon: <Plus size={17} strokeWidth={2} />,
                    onClick: build,
                  }
                : undefined
            }
          />
          {built !== null && (
            <p className="muted small" style={{ textAlign: 'center' }} role="status">
              {t.rev_built(built)}
            </p>
          )}
        </div>
      </section>
    );
  }

  // All due cards reviewed — celebration + session donut
  if (!card) {
    return (
      <section className="view">
        {!embedded && (
          <header className="view-head">
            <h1 tabIndex={-1}>{t.rev_title}</h1>
          </header>
        )}
        <div className="review-stage">
          <div className="celebration-card" aria-live="polite">
            <img
              src="./illustrations/step-review.webp"
              alt=""
              width={560}
              height={560}
              loading="lazy"
              decoding="async"
              className="empty-state-art"
            />
            <h2>{t.rev_done}</h2>
            <p className="muted small">{t.rev_done_sub}</p>

            {sessionDone > 0 && <SessionDonut session={session} total={sessionDone} />}

            <div className="row" style={{ justifyContent: 'center' }}>
              <StatChip icon={<Layers size={14} strokeWidth={1.75} />} label={t.rev_total(progress.cards.length)} />
              {index.chunks.length > 0 && (
                <button type="button" className="btn sm" onClick={build}>
                  <Plus size={15} strokeWidth={2} aria-hidden="true" />
                  {t.rev_build_more}
                </button>
              )}
            </div>
            {built !== null && (
              <span className="muted small" role="status">
                {t.rev_built(built)}
              </span>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="view">
      {!embedded && (
        <header className="view-head">
          <h1 tabIndex={-1}>{t.rev_title}</h1>
        </header>
      )}

      <div className="review-stage">
        {/* Session progress bar */}
        <div className="session-bar">
          <div className="session-bar-top">
            <div className="row">
              <StatChip tone="primary" icon={<Layers size={14} strokeWidth={1.75} />} label={t.rev_due(due.length)} />
              <StatChip label={t.rev_total(progress.cards.length)} />
            </div>
            <span className="progress-label">
              {sessionDone}/{sessionTotal}
            </span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={sessionDone}
            aria-valuemin={0}
            aria-valuemax={sessionTotal}
            aria-label={`${sessionDone}/${sessionTotal}`}
          >
            <div className="progress-fill" style={{ width: `${sessionPct}%` }} />
          </div>
        </div>

        {/* 3D Flip Card */}
        <div className="flip-scene">
          <div className={`flip-card${shown ? ' flipped' : ''}`}>
            {/* Front face */}
            <article
              className="flip-face flip-face-front"
              aria-hidden={shown}
              {...(shown ? { inert: true } : {})}
              onClick={() => !shown && setShown(true)}
            >
              <div className="flip-head">
                <span className="q-topic-chip">{stripNum(card.topic)}</span>
                <span className="flip-hint">
                  <RotateCw size={14} strokeWidth={1.75} aria-hidden="true" />
                  <kbd className="kbd">Space</kbd>
                </span>
              </div>

              <div className="flip-front-body">{card.front}</div>

              <div className="flip-foot">
                <span className="flip-hint">{t.rev_flip_hint}</span>
                <button
                  type="button"
                  className="btn primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShown(true);
                  }}
                >
                  {t.rev_show}
                </button>
              </div>
            </article>

            {/* Back face */}
            <article
              className="flip-face flip-face-back"
              aria-hidden={!shown}
              {...(!shown ? { inert: true } : {})}
            >
              <div className="flip-head">
                <span className="q-topic-chip">{stripNum(card.topic)}</span>
                <button type="button" className="btn ghost sm" onClick={() => setShown(false)}>
                  <RotateCw size={14} strokeWidth={1.75} aria-hidden="true" />
                  {t.rev_flip_back}
                </button>
              </div>

              <p className="flip-back-q">{card.front}</p>
              <p className="flip-back-answer">{card.back}</p>

              <SourceQuote c={card.source} hideNum />
            </article>
          </div>
        </div>

        {/* 4 Grade buttons (when flipped) */}
        {shown && (
          <div className="grade-grid" aria-live="polite">
            {GRADES.map((g, i) => (
              <button key={g} type="button" className={`grade-btn g-${g}`} onClick={() => grade(g)}>
                <span className="grade-btn-top">
                  <kbd className="kbd">{i + 1}</kbd>
                  <span>{t[`rev_${g}`]}</span>
                </span>
                <small>{preview(g)}</small>
              </button>
            ))}
          </div>
        )}

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn sm" onClick={build} disabled={!index.chunks.length}>
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            {t.rev_build}
          </button>
          {built !== null && (
            <span className="muted small" role="status">
              {t.rev_built(built)}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function SessionDonut({ session, total }: { session: Record<Grade, number>; total: number }) {
  const { t } = useApp();
  const size = 96;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  let offset = 0;
  const segments = GRADES.filter((g) => session[g] > 0).map((g) => {
    const frac = session[g] / total;
    const len = frac * circ;
    const seg = { g, len, dashoffset: -offset, color: GRADE_COLORS[g] };
    offset += len;
    return seg;
  });

  const label = `${t.rev_session_summary}: ${total} (${GRADES.map((g) => `${t[`rev_${g}`]} ${session[g]}`).join(', ')})`;

  return (
    <div className="session-donut-row">
      <div className="ring-svg-wrap" style={{ width: size, height: size }}>
        <svg className="ring-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
          <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
          {segments.map((s) => (
            <circle
              key={s.g}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={stroke}
              strokeDasharray={`${s.len} ${circ - s.len}`}
              strokeDashoffset={s.dashoffset}
            />
          ))}
        </svg>
        <span className="ring-center" aria-hidden="true">
          {total}
        </span>
      </div>

      <div className="donut-legend">
        {GRADES.map((g) => (
          <span key={g} className="donut-legend-item">
            <span className="donut-dot" style={{ background: GRADE_COLORS[g] }} aria-hidden="true" />
            <span>{t[`rev_${g}`]}</span>
            <strong>{session[g]}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
