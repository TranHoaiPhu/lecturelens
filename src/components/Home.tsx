import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  FileText,
  Flame,
  FolderOpen,
  Image as ImageIcon,
  MessageCircleQuestion,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { buildSuggestions, stripNum, useApp } from '../ctx';
import { meanMasteryPct, percent, reviewTodayProgress, streakDays } from '../lib/mastery';
import { dueCards } from '../lib/srs';
import { Card, ProgressRing, StatChip } from './ui';
import { Onboarding } from './Onboarding';
import { CoursePickerDialog } from './CoursePicker';

export function Home() {
  const { t, lang, docs, settings, index, stats, progress, go, busy } = useApp();
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const suggestions = useMemo(() => buildSuggestions(index, lang, 3), [index, lang]);

  if (docs.length === 0) {
    return <Onboarding />;
  }

  const now = Date.now();
  const streak = streakDays(progress.attempts, now);
  const due = dueCards(progress.cards, now).length;
  const practised = stats.filter((s) => s.attempts > 0);
  const masteryPct = meanMasteryPct(stats);
  const todayRev = reviewTodayProgress(progress.attempts, due, now);
  const lastExam = progress.exams[progress.exams.length - 1];
  const lastExamPct = lastExam ? percent(lastExam.earned, lastExam.total) : 0;

  const weakTopics = practised
    .filter((s) => s.level !== 'solid')
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 3);
  const starterTopics = practised.length === 0 ? stats.slice(0, 3) : [];

  const nextStep =
    due > 0
      ? {
          title: t.home_next_review_title(due, Math.max(1, Math.ceil(due * 0.5))),
          desc: t.home_next_review_desc,
          cta: t.home_next_review_cta(due),
          onClick: () => go('practice', { tab: 'review' }),
        }
      : progress.exams.length === 0
        ? {
            title: t.home_next_exam_title,
            desc: t.home_next_exam_desc,
            cta: t.home_next_exam_cta,
            onClick: () => go('practice', { tab: 'exam' }),
          }
        : {
            title: t.home_next_ask_title,
            desc: t.home_next_ask_desc,
            cta: t.home_next_ask_cta,
            onClick: () => go('ask'),
          };

  const masteryTone =
    practised.length === 0 ? 'primary' : masteryPct >= 75 ? 'green' : masteryPct >= 50 ? 'amber' : 'weak';
  const examTone = !lastExam ? 'primary' : lastExamPct >= 75 ? 'green' : lastExamPct >= 50 ? 'amber' : 'weak';

  function submitQuickAsk(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    go('ask', { query: q });
  }

  return (
    <section className="view">
      {/* Header: course name + streak pill + switch sample course */}
      <header className="home-head">
        <div className="home-title-row">
          <h1 tabIndex={-1}>{settings.courseName || t.home_default_course}</h1>
          {streak >= 1 && (
            <span className="streak-pill">
              <Flame size={16} strokeWidth={2} aria-hidden="true" />
              {t.home_streak(streak)}
            </span>
          )}
        </div>
        <button
          type="button"
          className="btn sm"
          disabled={Boolean(busy?.startsWith('sample:'))}
          onClick={() => setPickerOpen(true)}
        >
          <ArrowLeftRight size={14} strokeWidth={1.85} aria-hidden="true" />
          {t.course_switch}
        </button>
      </header>

      {/* Three animated SVG progress rings */}
      <div className="rings-wrap">
        <div className="rings-grid">
          <button type="button" className="ring-card-btn" onClick={() => go('progress')}>
            <ProgressRing
              value={masteryPct}
              tone={masteryTone}
              centerText={practised.length ? `${masteryPct}%` : '—'}
              label={t.home_ring_mastery}
              sublabel={practised.length ? t.home_ring_topics(practised.length, stats.length) : t.home_ring_unpractised}
            />
          </button>

          <button type="button" className="ring-card-btn" onClick={() => go('practice', { tab: 'review' })}>
            <ProgressRing
              value={todayRev.pct}
              tone={due === 0 && todayRev.reviewed > 0 ? 'green' : 'primary'}
              centerText={todayRev.total ? `${todayRev.reviewed}/${todayRev.total}` : '0'}
              label={t.home_ring_today}
              sublabel={
                due > 0
                  ? t.home_ring_due(due)
                  : todayRev.reviewed > 0
                    ? t.home_ring_done_today
                    : t.home_ring_no_cards
              }
            />
          </button>

          <button type="button" className="ring-card-btn" onClick={() => go('practice', { tab: 'exam' })}>
            <ProgressRing
              value={lastExamPct}
              tone={examTone}
              centerText={String(progress.exams.length)}
              label={t.home_ring_exams}
              sublabel={lastExam ? t.home_ring_last_score(lastExamPct) : t.home_ring_no_exam}
            />
          </button>
        </div>
      </div>

      {/* Primary Next Step card */}
      <section className="next-card" aria-label={t.home_next_kicker}>
        <div className="next-card-copy">
          <span className="next-card-kicker">
            <Sparkles size={14} strokeWidth={2} aria-hidden="true" />
            {t.home_next_kicker}
          </span>
          <h2>{nextStep.title}</h2>
          <p>{nextStep.desc}</p>
        </div>
        <button type="button" className="btn accent" onClick={nextStep.onClick}>
          {nextStep.cta}
          <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      </section>

      {/* Quick ask + Weak topics */}
      <div className="home-split-wrap">
        <div className="home-split">
          <Card as="section">
            <div className="section-head">
              <h2 className="section-title">
                <MessageCircleQuestion size={18} strokeWidth={1.75} aria-hidden="true" />
                {t.home_quick_ask}
              </h2>
            </div>
            <form className="quick-ask-form" onSubmit={submitQuickAsk}>
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.ask_placeholder}
                aria-label={t.home_quick_ask}
              />
              <button type="submit" className="btn primary sm" disabled={!query.trim()}>
                {t.ask_button}
              </button>
            </form>
            {suggestions.length > 0 && (
              <div className="chips">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="chip" onClick={() => go('ask', { query: s })}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card as="section">
            <div className="section-head">
              <h2 className="section-title">
                <Target size={18} strokeWidth={1.75} aria-hidden="true" />
                {practised.length === 0 ? t.home_topics_start_title : t.home_weak_title}
              </h2>
              <button type="button" className="link" onClick={() => go('progress')}>
                {t.home_see_all}
              </button>
            </div>

            {weakTopics.length > 0 ? (
              <div className="weak-list">
                {weakTopics.map((s) => {
                  const p = Math.round(s.mastery * 100);
                  return (
                    <button
                      key={s.topic}
                      type="button"
                      className="weak-chip"
                      onClick={() => go('practice', { tab: 'exam', focusTopic: s.topic })}
                    >
                      <div className="weak-chip-top">
                        <span className="weak-chip-name">{stripNum(s.topic)}</span>
                        <span className={`weak-chip-pct lv-${s.level}`}>{p}%</span>
                      </div>
                      <div className="mini-bar" aria-hidden="true">
                        <span className={`lv-${s.level}`} style={{ width: `${Math.max(6, p)}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : starterTopics.length > 0 ? (
              <div className="weak-list">
                {starterTopics.map((s) => (
                  <button
                    key={s.topic}
                    type="button"
                    className="weak-chip"
                    onClick={() => go('practice', { tab: 'exam', focusTopic: s.topic })}
                  >
                    <div className="weak-chip-top">
                      <span className="weak-chip-name">{stripNum(s.topic)}</span>
                      <span className="weak-chip-pct lv-unseen">{t.map_unseen}</span>
                    </div>
                    <div className="mini-bar" aria-hidden="true">
                      <span className="lv-unseen" style={{ width: '0%' }} />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <StatChip
                tone="green"
                icon={<CheckCircle2 size={16} strokeWidth={1.75} />}
                label={t.home_weak_all_solid}
              />
            )}
          </Card>
        </div>
      </div>

      {/* Materials strip */}
      <section>
        <div className="section-head">
          <h2 className="section-title">
            <FolderOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            {t.home_materials_title}
          </h2>
          <button type="button" className="link" onClick={() => go('materials')}>
            {t.home_manage}
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <div className="mat-strip-wrap">
          <div className="mat-strip">
            {docs.slice(0, 4).map((d) => {
              const KindIcon = d.kind === 'pdf' ? FileText : d.kind === 'image' ? ImageIcon : FileCode2;
              return (
                <button key={d.id} type="button" className="mat-mini" onClick={() => go('materials')}>
                  <div className="mat-mini-top">
                    <span className={`kind-badge ${d.kind === 'pdf' ? 'pdf' : d.kind === 'image' ? 'img' : ''}`}>
                      <KindIcon size={13} strokeWidth={2} aria-hidden="true" />
                      {d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? 'IMG' : 'TXT'}
                    </span>
                    {d.isExam && <span className="role-tag exam">{t.lib_exam_badge}</span>}
                  </div>
                  <span className="mat-mini-title">{d.title}</span>
                  <span className="mat-mini-meta">
                    {d.pages.length} {t.lib_pages}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {pickerOpen && <CoursePickerDialog mode="replace" onClose={() => setPickerOpen(false)} />}
    </section>
  );
}
