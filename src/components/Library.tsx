import { useRef, useState } from 'react';
import { useApp } from '../ctx';
import { ingestImage, ingestPdf, ingestText } from '../ingest';
import { chunkDoc } from '../lib/search';

export function Library() {
  const { t, docs, docsApi, loadSample, busy, llm, settings, updateSettings, index, style, go, progress } = useApp();
  const [drag, setDrag] = useState(false);
  const [msgs, setMsgs] = useState<string[]>([]);
  const [working, setWorking] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function handle(files: FileList | File[]) {
    const out: string[] = [];
    for (const f of Array.from(files)) {
      setWorking((w) => [...w, f.name]);
      try {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          const bytes = await f.arrayBuffer();
          const d = await ingestPdf(f.name, bytes);
          if (!d.pages.some((p) => p.text.trim().length > 40)) out.push(`${f.name}: ${t.lib_no_text}`);
          else await docsApi.add(d, bytes);
        } else if (f.type.startsWith('image/')) {
          if (!llm) out.push(`${f.name}: ${t.lib_image_needs_key}`);
          else await docsApi.add(await ingestImage(f.name, f, llm));
        } else {
          await docsApi.add(ingestText(f.name, await f.text()));
        }
      } catch (e) {
        out.push(`${f.name}: ${t.lib_failed} (${(e as Error).message})`);
      } finally {
        setWorking((w) => w.filter((x) => x !== f.name));
      }
    }
    setMsgs(out);
  }

  const lectures = docs.filter((d) => !d.isExam);
  const pages = lectures.reduce((a, d) => a + d.pages.length, 0);
  const topics = new Set(index.chunks.filter((c) => c.topic !== c.docTitle).map((c) => c.topic)).size;

  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.lib_kicker}</span>
        <h1>{t.lib_title}</h1>
        <p className="lede">{t.lib_lede}</p>
      </header>

      {docs.length === 0 ? (
        <div className="empty">
          <div className="empty-copy">
            <h2>{t.lib_empty_title}</h2>
            <p>{t.lib_empty_body}</p>
            <div className="row">
              <button className="btn primary" disabled={busy === 'sample'} onClick={() => void loadSample()}>
                {busy === 'sample' ? t.lib_processing + '…' : t.lib_sample}
              </button>
              <button className="btn" onClick={() => input.current?.click()}>{t.lib_upload}</button>
            </div>
          </div>
          <ol className="how">
            <li><b>01</b>{t.how_1}</li>
            <li><b>02</b>{t.how_2}</li>
            <li><b>03</b>{t.how_3}</li>
          </ol>
        </div>
      ) : (
        <>
          <div className="course-line">
            <label className="field-inline">
              <span className="eyebrow">{t.lib_course_name}</span>
              <input value={settings.courseName} onChange={(e) => updateSettings({ courseName: e.target.value })} placeholder="—" />
            </label>
          </div>
          <dl className="stats">
            <div><dt>{t.lib_lecture_badge}</dt><dd>{lectures.length}</dd></div>
            <div><dt>{t.lib_pages}</dt><dd>{pages}</dd></div>
            <div><dt>{t.lib_topics}</dt><dd>{topics}</dd></div>
            <div><dt>{t.lib_passages}</dt><dd>{index.chunks.length}</dd></div>
            <div><dt>{t.nav_review}</dt><dd>{progress.cards.length}</dd></div>
          </dl>
          <ul className="doclist">
            {docs.map((d) => {
              const n = d.isExam ? 0 : chunkDoc(d).length;
              const secs = d.pages.flatMap((p) => p.headings).slice(1);
              return (
                <li key={d.id} className="doc">
                  <div className="doc-kind">{d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? 'IMG' : 'TXT'}</div>
                  <div className="doc-body">
                    <div className="doc-title">{d.title}</div>
                    <div className="doc-meta">
                      <span>{d.name}</span>
                      <span>{d.pages.length} {t.lib_pages}</span>
                      {!d.isExam && <span>{n} {t.lib_passages}</span>}
                      <span className={'tag ' + (d.isExam ? 'tag-exam' : '')}>{d.isExam ? t.lib_exam_badge : t.lib_lecture_badge}</span>
                    </div>
                    {secs.length > 0 && <div className="doc-secs">{secs.slice(0, 8).join('  ·  ')}</div>}
                  </div>
                  <div className="doc-actions">
                    <button className="link" onClick={() => docsApi.update(d.id, { isExam: !d.isExam })}>
                      {d.isExam ? t.lib_mark_lecture : t.lib_mark_exam}
                    </button>
                    <button className="link danger" onClick={() => void docsApi.remove(d.id)}>{t.lib_remove}</button>
                  </div>
                </li>
              );
            })}
            {working.map((w) => (
              <li key={w} className="doc working"><div className="doc-kind">…</div><div className="doc-body"><div className="doc-title">{t.lib_processing} {w}</div></div></li>
            ))}
          </ul>
          <div className="row next-steps">
            <button className="btn primary" onClick={() => go('ask')}>{t.nav_ask} →</button>
            <button className="btn" onClick={() => go('exam')}>{t.nav_exam} →</button>
            <span className="muted small">
              {style.source ? `${t.exam_style_from}: ${style.source}` : ''}
            </span>
          </div>
        </>
      )}

      <div
        className={'drop' + (drag ? ' drag' : '')}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
      >
        <span className="drop-title">{t.lib_drop}</span>
        <span className="drop-hint">{t.lib_drop_hint}</span>
        <input ref={input} type="file" multiple accept=".pdf,.md,.txt,image/*" hidden onChange={(e) => e.target.files && void handle(e.target.files)} />
      </div>
      {msgs.length > 0 && <ul className="notes">{msgs.map((m) => <li key={m}>{m}</li>)}</ul>}
    </section>
  );
}
