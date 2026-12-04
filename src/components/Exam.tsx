import { useEffect, useState } from 'react';
import { useApp, stripNum } from '../ctx';
import { generateExam, gradeQuestion, type Response } from '../lib/questions';
import { weaknessWeight } from '../lib/mastery';
import { newCard } from '../lib/srs';
import type { Exam, QResult, Question } from '../lib/types';
import { SourceQuote } from './Cite';

interface Sheet { exam: Exam; resp: Record<string, Response>; results?: Record<string, QResult>; focus?: string }
const KEY = 'lecturelens.exam.v1';

function fmt(x: number, lang: string) {
  const s = Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/0$/, '');
  return lang === 'vi' ? s.replace('.', ',') : s;
}

export function ExamView() {
  const { t, lang, index, style, stats, setProgress, pending, go } = useApp();
  const [sheet, setSheet] = useState<Sheet | null>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
  });
  const [scale, setScale] = useState(1);
  const [focusWeak, setFocusWeak] = useState(true);
  const [added, setAdded] = useState<number | null>(null);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(sheet)); }, [sheet]);

  function create(focusTopic?: string) {
    const ww = weaknessWeight(stats);
    const topicWeight = focusTopic ? (tp: string) => (tp === focusTopic ? 40 : 0.15) : focusWeak ? ww : undefined;
    const exam = generateExam(index, style, { scale, topicWeight, title: focusTopic ? stripNum(focusTopic) : undefined });
    setSheet({ exam, resp: {}, focus: focusTopic });
    setAdded(null);
  }

  useEffect(() => {
    if (pending.focusTopic && index.chunks.length) create(pending.focusTopic);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function submit() {
    if (!sheet) return;
    const qs = sheet.exam.sections.flatMap((s) => s.questions);
    const results: Record<string, QResult> = {};
    for (const q of qs) results[q.id] = gradeQuestion(q, sheet.resp[q.id]);
    const now = Date.now();
    const missed = qs.filter((q) => results[q.id].score < 0.6);
    setProgress((p) => ({
      ...p,
      attempts: [...p.attempts, ...qs.map((q) => ({ topic: q.topic, score: results[q.id].score, at: now, via: 'exam' as const }))],
      cards: [
        ...p.cards,
        ...missed
          .filter((q) => !p.cards.some((c) => c.id === 'exam-' + q.prompt))
          .map((q) => newCard('exam-' + q.prompt, cardFront(q), cardBack(q, t), q.topic, q.source, now)),
      ],
      exams: [...p.exams, { id: sheet.exam.id, at: now, earned: Object.values(results).reduce((a, r) => a + r.earned, 0), total: qs.reduce((a, q) => a + q.points, 0) }],
    }));
    setSheet({ ...sheet, results });
    setAdded(missed.length);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!index.chunks.length)
    return (
      <section className="view">
        <header className="view-head"><span className="eyebrow">{t.exam_kicker}</span><h1>{t.exam_title}</h1></header>
        <p className="lede">{t.exam_empty}</p>
        <button className="btn primary" onClick={() => go('library')}>{t.nav_library} →</button>
      </section>
    );

  const qs = sheet?.exam.sections.flatMap((s) => s.questions) ?? [];
  const total = qs.reduce((a, q) => a + q.points, 0);
  const earned = sheet?.results ? Object.values(sheet.results).reduce((a, r) => a + r.earned, 0) : 0;
  let qn = 0;

  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.exam_kicker}</span>
        <h1>{t.exam_title}</h1>
      </header>
      <div className="exam-config">
        <div className="style-note">
          {style.source ? (
            <>
              <span className="eyebrow">{t.exam_style_from}</span>
              <span>{style.source}</span>
              <span className="muted">{t.exam_mix(Math.round(style.mcq * scale), Math.round(style.tf * scale), Math.round(style.essay * scale), Math.round(style.durationMin * scale))}</span>
            </>
          ) : (
            <span className="muted">{t.exam_style_default}</span>
          )}
        </div>
        <div className="row">
          <div className="seg" role="group" aria-label={t.exam_length}>
            <button className={scale === 1 ? 'on' : ''} onClick={() => setScale(1)}>{t.exam_len_real}</button>
            <button className={scale === 2 ? 'on' : ''} onClick={() => setScale(2)}>{t.exam_len_double}</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={focusWeak} onChange={(e) => setFocusWeak(e.target.checked)} /> {t.exam_focus_weak}
          </label>
          <button className="btn primary" onClick={() => create()}>{t.exam_generate}</button>
        </div>
      </div>

      {sheet && (
        <article className="paper">
          <header className="paper-head">
            <div>
              <div className="paper-course">{sheet.exam.title}</div>
              <div className="muted small">{t.exam_time}: {sheet.exam.durationMin} {t.exam_minutes} · {fmt(total, lang)} {t.exam_points}</div>
            </div>
            {sheet.results && (
              <div className="score">
                <span className="eyebrow">{t.exam_score}</span>
                <span className="score-num">{fmt(earned, lang)}<small>/{fmt(total, lang)}</small></span>
              </div>
            )}
          </header>
          {sheet.results && (
            <p className="result-note">
              {added ? t.exam_added_cards(added) + ' ' : ''}
              <button className="link" onClick={() => go('review')}>{t.nav_review} →</button>{' '}
              <button className="link" onClick={() => go('map')}>{t.nav_map} →</button>
            </p>
          )}
          {sheet.exam.sections.map((sec) => (
            <section key={sec.title} className="paper-sec">
              <h3>{sec.title}</h3>
              {sec.questions.map((q) => {
                qn++;
                const r = sheet.results?.[q.id];
                return (
                  <QuestionBlock key={q.id} n={qn} q={q} r={r} value={sheet.resp[q.id]}
                    onChange={(v) => setSheet({ ...sheet, resp: { ...sheet.resp, [q.id]: v } })} />
                );
              })}
            </section>
          ))}
          <footer className="paper-foot">
            {!sheet.results ? (
              <>
                <span className="muted small">{qs.filter((q) => sheet.resp[q.id] === undefined || sheet.resp[q.id] === '').length} {t.exam_unanswered}</span>
                <button className="btn primary" onClick={submit}>{t.exam_submit}</button>
              </>
            ) : (
              <>
                <span className="muted small">{t.exam_essay_note}</span>
                <button className="btn primary" onClick={() => create(sheet.focus)}>{t.exam_retry}</button>
              </>
            )}
          </footer>
        </article>
      )}
    </section>
  );
}

function cardFront(q: Question) {
  return q.type === 'mcq' ? q.prompt + '\n' + q.options!.map((o, i) => `${'ABCD'[i]}. ${o}`).join('   ') : q.prompt;
}
function cardBack(q: Question, t: ReturnType<typeof useApp>['t']) {
  if (q.type === 'mcq') return `${'ABCD'[q.answerIndex!]}. ${q.options![q.answerIndex!]} — ${q.source.snippet}`;
  if (q.type === 'tf') return `${q.answerBool ? t.exam_true : t.exam_false} — ${q.source.snippet}`;
  return q.reference ?? q.source.snippet;
}

function QuestionBlock({ n, q, r, value, onChange }: { n: number; q: Question; r?: QResult; value: Response; onChange: (v: Response) => void }) {
  const { t, lang, style } = useApp();
  const graded = !!r;
  const label = style.numbering === 'Câu' && lang === 'vi' ? 'Câu' : t.exam_q;
  return (
    <div className={'q' + (graded ? (r!.score >= 0.6 ? ' ok' : ' bad') : '')}>
      <div className="q-head">
        <span className="q-num">{label} {n}</span>
        <span className="q-pts">({fmt(q.points, lang)} {t.exam_points})</span>
        <span className="q-topic">{stripNum(q.topic)}</span>
        {graded && <span className="q-earned">{fmt(r!.earned, lang)}/{fmt(q.points, lang)}</span>}
      </div>
      <p className="q-prompt">{q.prompt}</p>
      {q.type === 'mcq' && (
        <div className="opts">
          {q.options!.map((o, i) => {
            const cls = graded ? (i === q.answerIndex ? ' right' : value === i ? ' wrong' : '') : value === i ? ' picked' : '';
            return (
              <label key={i} className={'opt' + cls}>
                <input type="radio" name={q.id} disabled={graded} checked={value === i} onChange={() => onChange(i)} />
                <span className="opt-l">{'ABCD'[i]}</span> {o}
              </label>
            );
          })}
        </div>
      )}
      {q.type === 'tf' && (
        <div className="opts tf">
          {[true, false].map((b) => {
            const cls = graded ? (b === q.answerBool ? ' right' : value === b ? ' wrong' : '') : value === b ? ' picked' : '';
            return (
              <label key={String(b)} className={'opt' + cls}>
                <input type="radio" name={q.id} disabled={graded} checked={value === b} onChange={() => onChange(b)} />
                {b ? t.exam_true : t.exam_false}
              </label>
            );
          })}
        </div>
      )}
      {q.type === 'essay' && (
        <textarea className="essay" rows={5} disabled={graded} value={(value as string) ?? ''} placeholder={t.exam_essay_ph} onChange={(e) => onChange(e.target.value)} />
      )}
      {graded && (
        <div className="feedback">
          {q.type !== 'essay' ? (
            <p><b>{r!.score ? t.exam_correct : t.exam_wrong}.</b> {t.exam_answer_is}: {q.type === 'mcq' ? `${'ABCD'[q.answerIndex!]}. ${q.options![q.answerIndex!]}` : q.answerBool ? t.exam_true : t.exam_false}</p>
          ) : (
            <>
              <p>
                <b>{t.exam_key_ideas}:</b>{' '}
                {q.keywords!.map((k) => <span key={k} className={'kw' + (r!.missing!.includes(k) ? ' miss' : ' hit')}>{k}</span>)}
              </p>
              <p className="muted small">{t.exam_reference}: {q.reference}</p>
            </>
          )}
          <SourceQuote c={q.source} />
        </div>
      )}
    </div>
  );
}
