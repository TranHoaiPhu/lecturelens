import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FolderOpen,
  LayoutGrid,
  MessageCircleQuestion,
  PencilLine,
  Target,
} from 'lucide-react';
import { useApp, stripNum, sectionNum } from '../ctx';
import { meanMasteryPct, percent, type Level } from '../lib/mastery';
import { Card, EmptyState, ProgressRing, StatChip } from './ui';
import type { RingTone } from './ui/ProgressRing';

function levelTone(level: Level): RingTone {
  switch (level) {
    case 'solid':
      return 'green';
    case 'shaky':
      return 'amber';
    case 'weak':
      return 'weak';
    default:
      return 'muted';
  }
}

export function TopicMap() {
  const { t, topicsByDoc, stats, go, index, docs, progress } = useApp();
  const by = new Map(stats.map((s) => [s.topic, s]));
  const levelLabel: Record<Level, string> = {
    unseen: t.map_unseen,
    weak: t.map_weak,
    shaky: t.map_shaky,
    solid: t.map_solid,
  };
  const practised = stats.filter((s) => s.attempts > 0);
  const solidCount = stats.filter((s) => s.level === 'solid').length;
  const weakCount = stats.filter((s) => s.level === 'weak').length;
  const overallPct = meanMasteryPct(stats);
  const solidPct = percent(solidCount, stats.length);
  const lastExam = progress.exams[progress.exams.length - 1];
  const lastExamPct = lastExam ? percent(lastExam.earned, lastExam.total) : 0;

  const focus = practised
    .filter((s) => s.level !== 'solid')
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 3);
  const chunkCount = (tp: string) => index.chunks.filter((c) => c.topic === tp).length;

  if (!docs.length) {
    return (
      <section className="view">
        <header className="view-head">
          <h1 tabIndex={-1}>{t.map_title}</h1>
        </header>
        <EmptyState
          icon={<FolderOpen size={24} strokeWidth={1.75} />}
          title={t.lib_empty_title}
          description={t.map_none}
          action={{ label: t.nav_library, onClick: () => go('materials') }}
        />
      </section>
    );
  }

  const lectureBars = topicsByDoc.map(({ doc, topics }) => {
    const tStats = topics.map((tp) => by.get(tp)!).filter(Boolean);
    const done = tStats.filter((s) => s.attempts > 0);
    const pct = done.length ? meanMasteryPct(done) : 0;
    const level: Level = !done.length ? 'unseen' : pct < 50 ? 'weak' : pct < 75 ? 'shaky' : 'solid';
    return { doc, topics, doneCount: done.length, totalCount: tStats.length, pct, level };
  });

  const overallTone: RingTone =
    practised.length === 0 ? 'muted' : overallPct >= 75 ? 'green' : overallPct >= 50 ? 'amber' : 'weak';

  return (
    <section className="view">
      <header className="view-head">
        <div className="view-head-row">
          <h1 tabIndex={-1}>{t.map_title}</h1>
          <div className="row">
            <StatChip tone="green" value={solidCount} label={t.map_solid} />
            {weakCount > 0 && <StatChip tone="weak" value={weakCount} label={t.map_weak} />}
          </div>
        </div>
      </header>

      {/* Top summary rings */}
      <div className="rings-wrap">
        <div className="rings-grid">
          <Card padding="sm">
            <ProgressRing
              value={overallPct}
              tone={overallTone}
              centerText={practised.length ? `${overallPct}%` : '—'}
              label={t.home_ring_mastery}
              sublabel={practised.length ? t.home_ring_topics(practised.length, stats.length) : t.home_ring_unpractised}
            />
          </Card>

          <Card padding="sm">
            <ProgressRing
              value={solidPct}
              tone={solidCount > 0 ? 'green' : 'muted'}
              centerText={`${solidCount}/${stats.length}`}
              label={t.map_solid}
              sublabel={`${solidPct}%`}
            />
          </Card>

          <Card padding="sm">
            <ProgressRing
              value={lastExamPct}
              tone={!lastExam ? 'muted' : lastExamPct >= 75 ? 'green' : lastExamPct >= 50 ? 'amber' : 'weak'}
              centerText={String(progress.exams.length)}
              label={t.home_ring_exams}
              sublabel={lastExam ? t.home_ring_last_score(lastExamPct) : t.home_ring_no_exam}
            />
          </Card>
        </div>
      </div>

      {/* Horizontal mastery bar chart per lecture + Review first */}
      <div className="progress-top-wrap">
        <div className="progress-top-grid">
          <Card as="section">
            <div className="section-head">
              <h2 className="section-title">
                <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
                {t.map_by_lecture}
              </h2>
            </div>

            <div className="lecture-bars">
              {lectureBars.map(({ doc, doneCount, totalCount, pct, level }) => (
                <div key={doc.id} className="lec-bar-row">
                  <div className="lec-bar-head">
                    <span className="lec-bar-title" title={doc.title}>
                      {doc.title}
                    </span>
                    <span className={`lec-bar-val lv-${level}`}>
                      {doneCount > 0 ? `${pct}%` : levelLabel.unseen}
                      <span className="muted"> · {doneCount}/{totalCount}</span>
                    </span>
                  </div>
                  <div
                    className="lec-bar-track"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${doc.title}: ${doneCount > 0 ? `${pct}%` : levelLabel.unseen}`}
                  >
                    <div
                      className={`lec-bar-fill lv-${level}`}
                      style={{ width: doneCount > 0 ? `${Math.max(4, pct)}%` : '0%' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card as="section">
            <div className="section-head">
              <h2 className="section-title">
                <Target size={18} strokeWidth={1.75} aria-hidden="true" />
                {t.map_focus}
              </h2>
            </div>

            {focus.length > 0 ? (
              <ol className="focus-list">
                {focus.map((s, idx) => {
                  const p = Math.round(s.mastery * 100);
                  return (
                    <li key={s.topic} className="focus-row">
                      <div className="focus-row-main">
                        <span className="focus-rank">{idx + 1}</span>
                        <span className="focus-name" title={stripNum(s.topic)}>
                          {stripNum(s.topic)}
                        </span>
                        <span className={`focus-pct lv-${s.level}`}>{p}%</span>
                      </div>
                      <div className="focus-actions">
                        <button
                          type="button"
                          className="btn sm primary"
                          onClick={() => go('practice', { tab: 'exam', focusTopic: s.topic })}
                        >
                          <PencilLine size={13} strokeWidth={2} aria-hidden="true" />
                          {t.map_practice_topic}
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => go('ask', { query: stripNum(s.topic) })}
                        >
                          <MessageCircleQuestion size={13} strokeWidth={2} aria-hidden="true" />
                          {t.map_ask_topic}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : practised.length === 0 ? (
              <div className="view" style={{ gap: 'var(--sp-3)' }}>
                <p className="muted small">{t.map_none}</p>
                <div>
                  <button type="button" className="btn primary sm" onClick={() => go('practice', { tab: 'exam' })}>
                    {t.home_next_exam_cta}
                    <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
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

      {/* Topic map section with 4-dot legend + mini-ring tiles */}
      <section className="view" style={{ gap: 'var(--sp-5)' }}>
        <div className="map-doc-head">
          <h2 className="section-title">
            <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />
            {t.map_topics_grid}
          </h2>
          <div className="legend">
            {(['unseen', 'weak', 'shaky', 'solid'] as Level[]).map((l) => (
              <span key={l}>
                <i className={`sw lv-${l}`} aria-hidden="true" />
                {levelLabel[l]}
              </span>
            ))}
          </div>
        </div>

        {topicsByDoc.map(({ doc, topics }) => (
          <div key={doc.id} className="map-doc">
            <h3 className="map-doc-title">{doc.title}</h3>
            <div className="topic-grid-wrap">
              <div className="topic-grid">
                {topics.map((tp) => {
                  const s = by.get(tp)!;
                  const pct = s.attempts ? Math.round(s.mastery * 100) : 0;
                  const num = sectionNum(tp);
                  const shortName = stripNum(tp);
                  const chunks = chunkCount(tp);

                  return (
                    <button
                      key={tp}
                      type="button"
                      className={`topic-tile lv-${s.level}`}
                      onClick={() => go('practice', { tab: 'exam', focusTopic: tp })}
                      title={`${t.map_practice_topic}: ${shortName}`}
                    >
                      <ProgressRing
                        value={pct}
                        size={44}
                        strokeWidth={4.5}
                        tone={levelTone(s.level)}
                        centerText={s.attempts ? `${pct}%` : '—'}
                        compact
                        ariaLabel={`${shortName}: ${s.attempts ? `${pct}%` : levelLabel.unseen}`}
                      />
                      <div className="topic-tile-body">
                        <div className="topic-tile-top">
                          {num && <span className="tile-num">{num}</span>}
                        </div>
                        <span className="tile-name">{shortName}</span>
                        <span className="tile-meta">
                          {s.attempts ? `${s.attempts} ${t.map_attempts} · ` : ''}
                          {chunks} {t.lib_passages}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </section>
    </section>
  );
}
