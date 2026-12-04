import { useApp, stripNum, sectionNum } from '../ctx';
import type { Level } from '../lib/mastery';

export function TopicMap() {
  const { t, topicsByDoc, stats, go, index } = useApp();
  const by = new Map(stats.map((s) => [s.topic, s]));
  const levelLabel: Record<Level, string> = { unseen: t.map_unseen, weak: t.map_weak, shaky: t.map_shaky, solid: t.map_solid };
  const practised = stats.filter((s) => s.attempts > 0);
  const focus = practised.filter((s) => s.level !== 'solid').sort((a, b) => a.mastery - b.mastery).slice(0, 3);
  const chunkCount = (tp: string) => index.chunks.filter((c) => c.topic === tp).length;

  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.map_kicker}</span>
        <h1>{t.map_title}</h1>
        <p className="lede">{t.map_lede}</p>
      </header>
      <div className="legend">
        {(['unseen', 'weak', 'shaky', 'solid'] as Level[]).map((l) => (
          <span key={l}><i className={'sw lv-' + l} />{levelLabel[l]}</span>
        ))}
      </div>
      {focus.length > 0 ? (
        <div className="focus">
          <span className="eyebrow">{t.map_focus}</span>
          <ol>
            {focus.map((s) => (
              <li key={s.topic}>
                <span className="focus-name">{stripNum(s.topic)}</span>
                <span className="focus-m">{Math.round(s.mastery * 100)}%</span>
                <button className="link" onClick={() => go('exam', { focusTopic: s.topic })}>{t.map_practice_topic}</button>
                <button className="link" onClick={() => go('ask', { query: stripNum(s.topic) })}>{t.map_ask_topic}</button>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        practised.length === 0 && <p className="muted">{t.map_none}</p>
      )}
      {topicsByDoc.map(({ doc, topics }) => (
        <div key={doc.id} className="map-doc">
          <h2 className="map-doc-title">{doc.title}</h2>
          <div className="tiles">
            {topics.map((tp) => {
              const s = by.get(tp)!;
              return (
                <button key={tp} className={'tile lv-' + s.level} onClick={() => go('exam', { focusTopic: tp })} title={t.map_practice_topic}>
                  <span className="tile-num">{sectionNum(tp)}</span>
                  <span className="tile-name">{stripNum(tp)}</span>
                  <span className="tile-bar"><i style={{ width: s.attempts ? `${Math.round(s.mastery * 100)}%` : 0 }} /></span>
                  <span className="tile-meta">
                    {s.attempts ? `${Math.round(s.mastery * 100)}% · ${s.attempts} ${t.map_attempts}` : levelLabel.unseen}
                    <span className="muted"> · {chunkCount(tp)} {t.lib_passages}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
