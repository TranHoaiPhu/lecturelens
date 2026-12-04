import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ctx, useApp as useAppSafe, type AppCtx, type View } from './ctx';
import { DICTS } from './i18n';
import { useDocs, useProgress, useSettings, type Progress } from './store';
import { buildIndex } from './lib/search';
import { learnStyle } from './lib/style';
import { topicStats } from './lib/mastery';
import { dueCards } from './lib/srs';
import { GeminiProvider } from './lib/llm';
import { ingestPdf } from './ingest';
import type { Citation } from './lib/types';
import { Library } from './components/Library';
import { Ask } from './components/Ask';
import { ExamView } from './components/Exam';
import { TopicMap } from './components/TopicMap';
import { Review } from './components/Review';
import { SettingsView } from './components/Settings';
import { SourceDrawer } from './components/SourceDrawer';

const NAV: View[] = ['library', 'ask', 'exam', 'map', 'review', 'settings'];

function initialView(): View {
  const v = new URLSearchParams(location.search).get('view') as View | null;
  return v && NAV.includes(v) ? v : 'library';
}

export default function App() {
  const [settings, updateSettings] = useSettings();
  const [progress, setProgressRaw] = useProgress();
  const docsApi = useDocs();
  const [view, setView] = useState<View>(initialView);
  const [pending, setPending] = useState<{ query?: string; focusTopic?: string }>({});
  const [source, setSource] = useState<Citation | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const t = DICTS[settings.lang];
  const docs = docsApi.docs;

  const index = useMemo(() => buildIndex(docs), [docs]);
  const style = useMemo(() => learnStyle(docs), [docs]);
  const topicsByDoc = useMemo(
    () =>
      docs
        .filter((d) => !d.isExam)
        .map((doc) => ({ doc, topics: [...new Set(index.chunks.filter((c) => c.docId === doc.id && c.topic !== doc.title).map((c) => c.topic))] })),
    [docs, index],
  );
  const stats = useMemo(() => topicStats(topicsByDoc.flatMap((x) => x.topics), progress.attempts), [topicsByDoc, progress.attempts]);
  const llm = useMemo(
    () => (settings.ai === 'gemini' && settings.geminiKey.trim() ? new GeminiProvider(settings.geminiKey.trim(), settings.geminiModel) : null),
    [settings.ai, settings.geminiKey, settings.geminiModel],
  );
  const setProgress = useCallback((f: (p: Progress) => Progress) => setProgressRaw(f), [setProgressRaw]);

  const loadSample = useCallback(async () => {
    setBusy('sample');
    try {
      const manifest = (await (await fetch('./sample/manifest.json')).json()) as { file: string }[];
      for (const m of manifest) {
        const bytes = await (await fetch('./sample/' + m.file)).arrayBuffer();
        const d = await ingestPdf(m.file, bytes, 'sample-' + m.file);
        await docsApi.add(d, bytes);
      }
      updateSettings({ courseName: settings.lang === 'vi' ? 'Cấu trúc dữ liệu và giải thuật' : 'Data Structures and Algorithms' });
    } finally {
      setBusy(null);
    }
  }, [docsApi, updateSettings, settings.lang]);

  // ?sample=1 loads the bundled course on first visit (for judges / demo links)
  useEffect(() => {
    if (docsApi.ready && !docs.length && new URLSearchParams(location.search).get('sample') === '1') void loadSample();
  }, [docsApi.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.documentElement.lang = settings.lang;
  }, [settings.lang]);

  const go = useCallback((v: View, opts: { query?: string; focusTopic?: string } = {}) => {
    setPending(opts);
    setView(v);
    setNavOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const due = dueCards(progress.cards).length;
  const ctx: AppCtx = {
    t, lang: settings.lang, settings, updateSettings, docsApi, docs, index, style, stats, topicsByDoc,
    progress, setProgress, llm, go, pending, openSource: setSource, loadSample, busy,
  };

  const label: Record<View, string> = {
    library: t.nav_library, ask: t.nav_ask, exam: t.nav_exam, map: t.nav_map, review: t.nav_review, settings: t.nav_settings,
  };
  const count: Partial<Record<View, number>> = { library: docs.length || undefined, review: due || undefined };

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <header className="topbar">
          <button className="menu-btn" aria-label="Menu" onClick={() => setNavOpen((x) => !x)}>
            <span /><span /><span />
          </button>
          <Wordmark />
          <LangToggle />
        </header>
        <aside className={'rail' + (navOpen ? ' open' : '')}>
          <div className="rail-head">
            <Wordmark />
            <p className="rail-tag">{t.tagline}</p>
          </div>
          {settings.courseName && docs.length > 0 && (
            <div className="rail-course">
              <span className="eyebrow">{t.lib_kicker}</span>
              <span className="rail-course-name">{settings.courseName}</span>
            </div>
          )}
          <nav className="nav">
            {NAV.map((v, i) => (
              <button key={v} className={'nav-item' + (view === v ? ' active' : '') + (v === 'settings' ? ' nav-settings' : '')} onClick={() => go(v)}>
                <span className="nav-num">{v === 'settings' ? '' : String(i + 1).padStart(2, '0')}</span>
                <span className="nav-label">{label[v]}</span>
                {count[v] ? <span className={'nav-count' + (v === 'review' ? ' due' : '')}>{count[v]}</span> : null}
              </button>
            ))}
          </nav>
          <div className="rail-foot">
            <div className="mode-line">
              <span className={'dot ' + (llm ? 'dot-llm' : 'dot-off')} />
              {llm ? t.mode_llm : t.mode_offline}
            </div>
            <div className="rail-lang"><LangToggle /></div>
            <p className="disclaimer">{t.disclaimer_short}</p>
          </div>
        </aside>
        {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
        <main className="main">
          {view === 'library' && <Library />}
          {view === 'ask' && <Ask />}
          {view === 'exam' && <ExamView />}
          {view === 'map' && <TopicMap />}
          {view === 'review' && <Review />}
          {view === 'settings' && <SettingsView />}
          <p className="disclaimer mobile-disclaimer">{t.disclaimer_short}</p>
        </main>
        {source && <SourceDrawer c={source} onClose={() => setSource(null)} />}
      </div>
    </Ctx.Provider>
  );
}

function Wordmark() {
  return (
    <span className="wordmark">
      Lecture<em>Lens</em>
    </span>
  );
}

function LangToggle() {
  const { lang, updateSettings } = useAppSafe();
  return (
    <div className="seg" role="group" aria-label="Language">
      {(['vi', 'en'] as const).map((l) => (
        <button key={l} className={lang === l ? 'on' : ''} onClick={() => updateSettings({ lang: l })}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
