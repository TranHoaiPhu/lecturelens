import { useEffect, useId, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  FilePlus2,
  FolderOpen,
  Layers,
  ListChecks,
  PenLine,
  Timer,
  ToggleLeft,
  X,
  XCircle,
} from 'lucide-react';
import { useApp, stripNum } from '../ctx';
import { generateExam, gradeQuestion, pointsUnit, type Response } from '../lib/questions';
import type { DocLang } from '../lib/text';
import { percent, weaknessWeight } from '../lib/mastery';
import { newCard } from '../lib/srs';
import type { Exam, QResult, Question } from '../lib/types';
import { SourceQuote } from './Cite';
import { EmptyState, ProgressRing, Segmented, StatChip } from './ui';

interface Sheet {
  exam: Exam;
  resp: Record<string, Response>;
  results?: Record<string, QResult>;
  focus?: string;
}

const KEY = 'lecturelens.exam.v1';

function fmt(x: number, lang: string) {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2, useGrouping: false }).format(x);
}

function isAnswered(val: Response): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  return true;
}

export function ExamView({ embedded = false }: { embedded?: boolean }) {
  const { t, lang, docs, index, style, stats, setProgress, pending, clearPending, go } = useApp();
  const [sheet, setSheet] = useState<Sheet | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      return null;
    }
  });
  const [scale, setScale] = useState<1 | 2>(1);
  const [focusWeak, setFocusWeak] = useState(true);
  const [added, setAdded] = useState<number | null>(null);
  const switchId = useId();

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(sheet));
  }, [sheet]);

  // Clear stale cached exam when the student switches to a different course
  useEffect(() => {
    if (!sheet || !docs.length) return;
    const docIds = new Set(docs.map((d) => d.id));
    const examQs = sheet.exam.sections.flatMap((s) => s.questions);
    if (examQs.length && !examQs.some((q) => docIds.has(q.source.docId))) {
      setSheet(null);
    }
  }, [docs, sheet]);

  function create(focusTopic?: string) {
    const ww = weaknessWeight(stats);
    const topicWeight = focusTopic ? (tp: string) => (tp === focusTopic ? 40 : 0.15) : focusWeak ? ww : undefined;
    const exam = generateExam(index, style, { scale, topicWeight, title: focusTopic ? stripNum(focusTopic) : undefined });
    setSheet({ exam, resp: {}, focus: focusTopic });
    setAdded(null);
  }

  useEffect(() => {
    if (pending.focusTopic && index.chunks.length) {
      const tp = pending.focusTopic;
      clearPending();
      create(tp);
    }
  }, [pending.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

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
      exams: [
        ...p.exams,
        {
          id: sheet.exam.id,
          at: now,
          earned: Object.values(results).reduce((a, r) => a + r.earned, 0),
          total: qs.reduce((a, q) => a + q.points, 0),
        },
      ],
    }));
    setSheet({ ...sheet, results });
    setAdded(missed.length);
    window.scrollTo({ top: 0 });
  }

  if (!index.chunks.length) {
    return (
      <section className="view">
        {!embedded && (
          <header className="view-head">
            <h1 tabIndex={-1}>{t.exam_title}</h1>
          </header>
        )}
        <EmptyState
          icon={<FolderOpen size={24} strokeWidth={1.75} />}
          title={t.lib_empty_title}
          description={t.exam_empty}
          action={{ label: t.nav_library, onClick: () => go('materials') }}
        />
      </section>
    );
  }

  const mcqCount = Math.round(style.mcq * scale);
  const tfCount = Math.round(style.tf * scale);
  const essayCount = Math.round(style.essay * scale);
  const durMin = Math.round(style.durationMin * scale);

  const qs = sheet?.exam.sections.flatMap((s) => s.questions) ?? [];
  const totalPts = qs.reduce((a, q) => a + q.points, 0);
  const answeredCount = qs.filter((q) => isAnswered(sheet?.resp[q.id])).length;
  const answeredPct = percent(answeredCount, qs.length);

  const graded = !!sheet?.results;
  const earnedPts = graded ? Object.values(sheet!.results!).reduce((a, r) => a + r.earned, 0) : 0;
  const scorePct = percent(earnedPts, totalPts);
  const correctCount = graded ? qs.filter((q) => sheet!.results![q.id].score >= 0.6).length : 0;
  const wrongCount = graded ? qs.length - correctCount : 0;
  const scoreTone = scorePct >= 75 ? 'green' : scorePct >= 50 ? 'amber' : 'weak';

  let qn = 0;

  return (
    <section className="view">
      {!embedded && (
        <header className="view-head">
          <h1 tabIndex={-1}>{t.exam_title}</h1>
        </header>
      )}

      {/* Config & Style summary chips */}
      <div className="exam-config">
        <div className="exam-style-bar">
          <div className="exam-style-chips">
            <StatChip icon={<ListChecks size={15} strokeWidth={1.75} />} value={mcqCount} label={t.exam_mcq_short} tone="primary" />
            <StatChip icon={<ToggleLeft size={15} strokeWidth={1.75} />} value={tfCount} label={t.exam_tf_short} />
            <StatChip icon={<PenLine size={15} strokeWidth={1.75} />} value={essayCount} label={t.exam_essay_short} />
            <StatChip icon={<Timer size={15} strokeWidth={1.75} />} value={durMin} label={t.exam_time_short} tone="amber" />
          </div>
          <span className="exam-source-tag">
            {style.source ? (
              <>
                {t.exam_style_from}: <strong>{style.source}</strong>
              </>
            ) : (
              t.exam_style_default
            )}
          </span>
        </div>

        <div className="exam-controls">
          <Segmented<'1' | '2'>
            ariaLabel={t.exam_length}
            value={String(scale) as '1' | '2'}
            onChange={(v) => setScale(v === '2' ? 2 : 1)}
            options={[
              { value: '1', label: t.exam_len_real },
              { value: '2', label: t.exam_len_double },
            ]}
          />

          <label className="switch-field" htmlFor={switchId}>
            <input
              id={switchId}
              type="checkbox"
              role="switch"
              className="switch-input"
              checked={focusWeak}
              onChange={(e) => setFocusWeak(e.target.checked)}
            />
            <span>{t.exam_focus_weak}</span>
          </label>

          <button type="button" className="btn primary" onClick={() => create()}>
            <FilePlus2 size={17} strokeWidth={1.75} aria-hidden="true" />
            {t.exam_generate}
          </button>
        </div>
      </div>

      {/* Active exam sheet */}
      {sheet && (
        <>
          {!graded ? (
            <div className="exam-sticky">
              <div className="exam-sticky-info">
                <span className="exam-sticky-title">{sheet.exam.title}</span>
                <span className="muted small tnum">
                  {sheet.exam.durationMin} {t.exam_minutes} · {fmt(totalPts, lang)} {t.exam_points}
                </span>
              </div>

              <div className="exam-sticky-progress">
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuenow={answeredCount}
                  aria-valuemin={0}
                  aria-valuemax={qs.length}
                  aria-label={t.exam_answered(answeredCount, qs.length)}
                >
                  <div className="progress-fill" style={{ width: `${answeredPct}%` }} />
                </div>
                <span className="progress-label">{t.exam_answered(answeredCount, qs.length)}</span>
              </div>

              <button type="button" className="btn primary sm" onClick={submit}>
                {t.exam_submit}
              </button>
            </div>
          ) : (
            <section className="exam-result-card" aria-live="polite">
              <ProgressRing
                value={scorePct}
                size={88}
                strokeWidth={8}
                tone={scoreTone}
                compact
                ariaLabel={`${t.exam_score}: ${scorePct}%`}
              />

              <div className="exam-result-body">
                <div className="exam-result-top">
                  <div>
                    <span className="eyebrow">{t.exam_result}</span>
                    <div className="score-big">
                      {fmt(earnedPts, lang)}
                      <small>
                        /{fmt(totalPts, lang)} {t.exam_points}
                      </small>
                    </div>
                  </div>
                  <div className="row">
                    <StatChip
                      tone="green"
                      icon={<CheckCircle2 size={15} strokeWidth={1.75} />}
                      value={correctCount}
                      label={t.exam_correct}
                    />
                    <StatChip
                      tone="weak"
                      icon={<XCircle size={15} strokeWidth={1.75} />}
                      value={wrongCount}
                      label={t.exam_wrong}
                    />
                  </div>
                </div>

                <div className="breakdown-bar" aria-hidden="true">
                  {correctCount > 0 && <div className="breakdown-ok" style={{ flex: correctCount }} />}
                  {wrongCount > 0 && <div className="breakdown-bad" style={{ flex: wrongCount }} />}
                </div>

                <div className="exam-result-actions">
                  {added !== null && added > 0 && (
                    <StatChip
                      tone="primary"
                      icon={<Layers size={14} strokeWidth={1.75} />}
                      label={t.exam_added_cards(added)}
                    />
                  )}
                  <button type="button" className="link" onClick={() => go('practice', { tab: 'review' })}>
                    {t.nav_review}
                    <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button type="button" className="link" onClick={() => go('progress')}>
                    {t.nav_progress}
                    <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn primary sm" style={{ marginLeft: 'auto' }} onClick={() => create(sheet.focus)}>
                    {t.exam_retry}
                  </button>
                </div>
              </div>
            </section>
          )}

          {sheet.exam.sections.map((sec) => (
            <section key={sec.title} className="exam-sec">
              <h2 className="exam-sec-head">{sec.title}</h2>
              {sec.questions.map((q) => {
                qn++;
                const r = sheet.results?.[q.id];
                return (
                  <QuestionCard
                    key={q.id}
                    n={qn}
                    q={q}
                    r={r}
                    exam={sheet.exam}
                    value={sheet.resp[q.id]}
                    onChange={(v) => setSheet({ ...sheet, resp: { ...sheet.resp, [q.id]: v } })}
                  />
                );
              })}
            </section>
          ))}

          <footer className="exam-foot">
            {!graded ? (
              <>
                <span className="muted small tnum">
                  {qs.length - answeredCount} {t.exam_unanswered}
                </span>
                <button type="button" className="btn primary" onClick={submit}>
                  {t.exam_submit}
                </button>
              </>
            ) : (
              <>
                <span className="muted small">{t.exam_essay_note}</span>
                <button type="button" className="btn primary" onClick={() => create(sheet.focus)}>
                  {t.exam_retry}
                </button>
              </>
            )}
          </footer>
        </>
      )}
    </section>
  );
}

function cardFront(q: Question) {
  return q.type === 'mcq' ? q.prompt + '\n' + q.options!.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n') : q.prompt;
}

function cardBack(q: Question, t: ReturnType<typeof useApp>['t']) {
  if (q.type === 'mcq') return `${'ABCD'[q.answerIndex!]}. ${q.options![q.answerIndex!]} — ${q.source.snippet}`;
  if (q.type === 'tf') return `${q.answerBool ? t.exam_true : t.exam_false} — ${q.source.snippet}`;
  return q.reference ?? q.source.snippet;
}

function QuestionCard({
  n,
  q,
  r,
  exam,
  value,
  onChange,
}: {
  n: number;
  q: Question;
  r?: QResult;
  exam: Exam;
  value: Response;
  onChange: (v: Response) => void;
}) {
  const { t, style } = useApp();
  const graded = !!r;
  const passed = graded && r!.score >= 0.6;
  const label = exam.numbering ?? style.numbering ?? t.exam_q;
  const examLang: DocLang = exam.lang ?? (label === 'Câu' ? 'vi' : label === 'Pregunta' ? 'es' : 'en');
  const ptsUnit = pointsUnit(q.points, examLang);

  return (
    <article className={`q-card${graded ? (passed ? ' ok' : ' bad') : ''}`}>
      <div className="q-head">
        <span className="q-num-badge">
          {label} {n}
        </span>
        <span className="q-pts">
          {fmt(q.points, examLang)} {ptsUnit}
        </span>
        <span className="q-topic-chip" title={stripNum(q.topic)}>
          {stripNum(q.topic)}
        </span>
        {graded && (
          <span className={`q-status ${passed ? 'ok' : 'bad'}`}>
            {passed ? (
              <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
            ) : (
              <XCircle size={16} strokeWidth={2} aria-hidden="true" />
            )}
            {fmt(r!.earned, examLang)}/{fmt(q.points, examLang)}
          </span>
        )}
      </div>

      <p className="q-prompt">{q.prompt}</p>

      {q.type === 'mcq' && (
        <div className="opts-wrap">
          <div className="opts-grid">
            {q.options!.map((o, i) => {
              const isRight = graded && i === q.answerIndex;
              const isWrong = graded && value === i && i !== q.answerIndex;
              const isPicked = !graded && value === i;
              const cls = [
                'opt-tile',
                graded ? 'locked' : '',
                isRight ? 'right' : isWrong ? 'wrong' : isPicked ? 'picked' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <label key={i} className={cls}>
                  <input
                    type="radio"
                    name={q.id}
                    disabled={graded}
                    checked={value === i}
                    onChange={() => onChange(i)}
                  />
                  <span className="opt-letter" aria-hidden="true">
                    {'ABCD'[i]}
                  </span>
                  <span>{o}</span>
                  {isRight && <Check size={17} strokeWidth={2.2} className="opt-state-icon right" aria-hidden="true" />}
                  {isWrong && <X size={17} strokeWidth={2.2} className="opt-state-icon wrong" aria-hidden="true" />}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {q.type === 'tf' && (
        <div className="opts-wrap">
          <div className="opts-grid tf">
            {[true, false].map((b) => {
              const isRight = graded && b === q.answerBool;
              const isWrong = graded && value === b && b !== q.answerBool;
              const isPicked = !graded && value === b;
              const cls = [
                'opt-tile',
                graded ? 'locked' : '',
                isRight ? 'right' : isWrong ? 'wrong' : isPicked ? 'picked' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <label key={String(b)} className={cls}>
                  <input
                    type="radio"
                    name={q.id}
                    disabled={graded}
                    checked={value === b}
                    onChange={() => onChange(b)}
                  />
                  <span className="opt-letter" aria-hidden="true">
                    {b ? <Check size={14} strokeWidth={2.2} /> : <X size={14} strokeWidth={2.2} />}
                  </span>
                  <span>{b ? t.exam_true : t.exam_false}</span>
                  {isRight && <Check size={17} strokeWidth={2.2} className="opt-state-icon right" aria-hidden="true" />}
                  {isWrong && <X size={17} strokeWidth={2.2} className="opt-state-icon wrong" aria-hidden="true" />}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {q.type === 'essay' && (
        <textarea
          className="essay"
          rows={4}
          disabled={graded}
          value={(value as string) ?? ''}
          placeholder={t.exam_essay_ph}
          aria-label={`${label} ${n}`}
          onChange={(e) => onChange(e.target.value)}
        />
      )}

      {graded && (
        <div className="q-feedback">
          {q.type !== 'essay' ? (
            <p>
              <strong>{passed ? t.exam_correct : t.exam_wrong}.</strong> {t.exam_answer_is}:{' '}
              {q.type === 'mcq'
                ? `${'ABCD'[q.answerIndex!]}. ${q.options![q.answerIndex!]}`
                : q.answerBool
                  ? t.exam_true
                  : t.exam_false}
            </p>
          ) : (
            <>
              <div className="kw-list">
                <span className="small muted">{t.exam_key_ideas}:</span>
                {q.keywords!.map((k) => {
                  const missed = r!.missing!.includes(k);
                  return (
                    <span key={k} className={`kw ${missed ? 'miss' : 'hit'}`}>
                      {missed ? <X size={12} strokeWidth={2.2} aria-hidden="true" /> : <Check size={12} strokeWidth={2.2} aria-hidden="true" />}
                      {k}
                    </span>
                  );
                })}
              </div>
              {q.reference && (
                <p className="muted small">
                  <strong>{t.exam_reference}:</strong> {q.reference}
                </p>
              )}
            </>
          )}

          <details className="source-disclosure">
            <summary>
              <ChevronRight size={15} strokeWidth={2} className="disc-chevron" aria-hidden="true" />
              <BookOpen size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{t.exam_show_source}</span>
            </summary>
            <div className="disc-body">
              <SourceQuote c={q.source} hideNum />
            </div>
          </details>
        </div>
      )}
    </article>
  );
}
