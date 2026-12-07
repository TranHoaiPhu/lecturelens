import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChartPie,
  FolderOpen,
  House,
  MessageCircleQuestion,
  PencilLine,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import {
  Ctx,
  resolveNav,
  type AppCtx,
  type LoadSampleOpts,
  type NavOpts,
  type NavTarget,
  type PendingNav,
  type PracticeTab,
  type View,
} from './ctx';
import { useI18n } from './i18n';
import { useDocs, useProgress, useSettings, type Progress } from './store';
import {
  courseDisplayName,
  DEFAULT_SAMPLE_COURSE_ID,
  getSampleCourse,
  isSampleDoc,
  resolveSampleParam,
  SAMPLE_COURSES,
} from './courses';
import { buildIndex } from './lib/search';
import { learnStyle } from './lib/style';
import { topicStats } from './lib/mastery';
import { dueCards } from './lib/srs';
import { GeminiProvider } from './lib/llm';
import { WorkerEmbedder, createIdbVectorCache, type EmbedState } from './lib/embedder';
import { indexChunkVectors } from './lib/hybrid';
import { ingestPdf } from './ingest';
import type { Citation } from './lib/types';
import { transitionView } from './viewTransition';
import { LangPicker } from './components/ui';
import { applyTheme, subscribeSystemTheme } from './themes';
import { ThemeMenu } from './components/ThemePicker';
import { Home } from './components/Home';
import { Ask } from './components/Ask';
import { Practice } from './components/Practice';
import { TopicMap } from './components/TopicMap';
import { Materials } from './components/Materials';
import { SettingsView } from './components/Settings';
import { SourceDrawer } from './components/SourceDrawer';
import { AiStatusChip } from './components/AiStatusChip';

function initialRoute(): { view: View; practiceTab: PracticeTab } {
  const r = resolveNav(new URLSearchParams(location.search).get('view'));
  return { view: r.view, practiceTab: r.practiceTab ?? 'exam' };
}

export default function App() {
  const [settings, updateSettings] = useSettings();
  const [progress, setProgressRaw] = useProgress();
  const docsApi = useDocs();
  const init = useMemo(initialRoute, []);
  const [view, setView] = useState<View>(init.view);
  const [practiceTab, setPracticeTabState] = useState<PracticeTab>(init.practiceTab);
  const [pending, setPending] = useState<PendingNav>({});
  const [source, setSource] = useState<Citation | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const nonceRef = useRef(0);
  const embedderRef = useRef<WorkerEmbedder | null>(null);
  const vectorCacheRef = useRef(createIdbVectorCache());
  const [embedState, setEmbedState] = useState<EmbedState>({ status: 'idle', progress: 0, indexed: 0, total: 0 });
  const [chunkVectors, setChunkVectors] = useState<ReadonlyMap<string, Float32Array>>(() => new Map());

  const { t, loadedLang } = useI18n(settings.lang);
  const docs = docsApi.docs;

  const index = useMemo(() => buildIndex(docs), [docs]);
  const style = useMemo(() => learnStyle(docs), [docs]);
  const topicsByDoc = useMemo(
    () =>
      docs
        .filter((d) => !d.isExam)
        .map((doc) => ({
          doc,
          topics: [...new Set(index.chunks.filter((c) => c.docId === doc.id && c.topic !== doc.title).map((c) => c.topic))],
        })),
    [docs, index],
  );
  const stats = useMemo(() => topicStats(topicsByDoc.flatMap((x) => x.topics), progress.attempts), [topicsByDoc, progress.attempts]);
  const llm = useMemo(
    () => (settings.ai === 'gemini' && settings.geminiKey.trim() ? new GeminiProvider(settings.geminiKey.trim(), settings.geminiModel) : null),
    [settings.ai, settings.geminiKey, settings.geminiModel],
  );
  const setProgress = useCallback((f: (p: Progress) => Progress) => setProgressRaw(f), [setProgressRaw]);

  const loadSample = useCallback(
    async (courseId = DEFAULT_SAMPLE_COURSE_ID, opts: LoadSampleOpts = {}) => {
      const course = getSampleCourse(courseId) ?? SAMPLE_COURSES[0];
      const mode = opts.mode ?? 'replace';
      const displayName = courseDisplayName(course, settings.lang);

      if (mode === 'replace' && !opts.skipConfirm) {
        const hasUserDocs = docs.some((d) => !isSampleDoc(d));
        const hasProgress = progress.attempts.length > 0 || progress.cards.length > 0 || progress.exams.length > 0;
        if ((hasUserDocs || hasProgress) && !confirm(t.course_switch_confirm(displayName))) return;
      }

      setBusy('sample:' + course.id);
      try {
        const base = course.dir ? `./sample/${course.dir}/` : './sample/';
        const manifest = (await (await fetch(base + 'manifest.json')).json()) as { file: string }[];
        const loaded: { doc: Awaited<ReturnType<typeof ingestPdf>>; bytes: ArrayBuffer }[] = [];
        for (const m of manifest) {
          const bytes = await (await fetch(base + m.file)).arrayBuffer();
          const id = course.id === DEFAULT_SAMPLE_COURSE_ID ? 'sample-' + m.file : `sample-${course.id}-${m.file}`;
          const d = await ingestPdf(m.file, bytes, id);
          loaded.push({ doc: { ...d, sampleCourseId: course.id, lang: course.lang }, bytes });
        }

        if (mode === 'replace') {
          const oldIds = docs.filter(isSampleDoc).map((d) => d.id);
          localStorage.removeItem('lecturelens.exam.v1');
          if (!opts.skipConfirm && (progress.attempts.length > 0 || progress.cards.length > 0 || progress.exams.length > 0)) {
            setProgress(() => ({ attempts: [], cards: [], exams: [] }));
          }
          await docsApi.replace(oldIds, loaded);
        } else {
          await docsApi.replace([], loaded);
        }

        if (mode === 'replace' || !settings.courseName) {
          updateSettings({ courseName: displayName, sampleCourseId: course.id });
        } else {
          updateSettings({ sampleCourseId: course.id });
        }
      } finally {
        setBusy(null);
      }
    },
    [docs, docsApi, progress.attempts.length, progress.cards.length, progress.exams.length, setProgress, settings.courseName, settings.lang, t, updateSettings],
  );

  // ?sample=1 loads dsa-en; ?sample=<id> loads that sample course (for judges / demo links)
  const urlHandled = useRef(false);
  useEffect(() => {
    if (!docsApi.ready || urlHandled.current) return;
    urlHandled.current = true;
    const param = new URLSearchParams(location.search).get('sample');
    const target = resolveSampleParam(param);
    if (!target) return;
    const hasUserDocs = docs.some((d) => !isSampleDoc(d));
    const alreadyLoaded =
      docs.length > 0 &&
      (settings.sampleCourseId === target.id ||
        (!settings.sampleCourseId && target.id === DEFAULT_SAMPLE_COURSE_ID && docs.some((d) => d.id.startsWith('sample-'))));
    if (!docs.length || (!alreadyLoaded && !hasUserDocs)) {
      void loadSample(target.id, { mode: 'replace', skipConfirm: true });
    }
  }, [docsApi.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep default sample course name synced with UI language toggle (if not manually edited)
  const setLang = useCallback(
    (lang: AppCtx['lang']) => {
      const course = getSampleCourse(settings.sampleCourseId);
      if (course) {
        const knownNames = new Set(Object.values(course.name));
        if (!settings.courseName || knownNames.has(settings.courseName)) {
          updateSettings({ lang, courseName: courseDisplayName(course, lang) });
          return;
        }
      }
      updateSettings({ lang });
    },
    [settings.courseName, settings.sampleCourseId, updateSettings],
  );

  useEffect(() => {
    document.documentElement.lang = settings.lang;
  }, [settings.lang]);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system') return;
    return subscribeSystemTheme(() => applyTheme('system'));
  }, [settings.theme]);
  // Lazy-load the on-device multilingual embedding model only after documents exist
  // and the browser is idle, and only when the user has semantic search enabled.
  useEffect(() => {
    if (!settings.semanticSearch) {
      embedderRef.current?.dispose();
      embedderRef.current = null;
      setChunkVectors(new Map());
      setEmbedState({ status: 'idle', progress: 0, indexed: 0, total: 0 });
      return;
    }

    if (!index.chunks.length) {
      setChunkVectors(new Map());
      return;
    }

    let cancelled = false;
    const ctrl = new AbortController();
    let unsub: (() => void) | null = null;
    const chunks = index.chunks;

    const start = async () => {
      if (cancelled) return;
      const emb = (embedderRef.current ??= new WorkerEmbedder());
      const alreadyReady = emb.getState().status === 'ready';
      if (!alreadyReady) {
        setEmbedState({ status: 'loading', progress: emb.getState().progress, indexed: 0, total: chunks.length });
      }
      unsub = emb.subscribe((s) => {
        if (cancelled) return;
        if (s.status === 'loading') {
          setEmbedState((prev) => ({
            ...prev,
            status: 'loading',
            progress: Math.min(99, s.progress),
            total: chunks.length,
          }));
        } else if (s.status === 'error') {
          setEmbedState({ status: 'error', progress: 0, indexed: 0, total: chunks.length, error: s.error });
        }
      });

      const ok = await emb.warmup();
      if (cancelled) return;
      if (!ok) {
        const s = emb.getState();
        setEmbedState({ status: 'error', progress: 0, indexed: 0, total: chunks.length, error: s.error });
        return;
      }

      try {
        const vecs = await indexChunkVectors(chunks, emb, vectorCacheRef.current, {
          batchSize: 8,
          signal: ctrl.signal,
          onProgress: (indexed, total) => {
            if (cancelled) return;
            if (!alreadyReady) {
              const idxPct = 95 + Math.round((indexed / Math.max(1, total)) * 4);
              setEmbedState((prev) => ({
                ...prev,
                status: 'loading',
                progress: Math.max(prev.progress, Math.min(99, idxPct)),
                indexed,
                total,
              }));
            }
          },
        });
        if (cancelled) return;
        setChunkVectors(vecs);
        setEmbedState({ status: 'ready', progress: 100, indexed: vecs.size, total: chunks.length });
      } catch (err) {
        if (cancelled) return;
        setEmbedState({
          status: 'error',
          progress: 0,
          indexed: 0,
          total: chunks.length,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = w.requestIdleCallback
      ? w.requestIdleCallback(() => void start(), { timeout: 2000 })
      : window.setTimeout(() => void start(), 300);

    return () => {
      cancelled = true;
      ctrl.abort();
      unsub?.();
      if (w.cancelIdleCallback) w.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
    };
  }, [settings.semanticSearch, index]);

  useEffect(() => () => embedderRef.current?.dispose(), []);

  const viewTitle: Record<View, string> = {
    home: docs.length ? settings.courseName || t.nav_home : t.onb_title,
    ask: t.nav_ask,
    practice: practiceTab === 'review' ? t.nav_review : t.nav_exam,
    progress: t.nav_progress,
    materials: t.nav_library,
    settings: t.nav_settings,
  };

  useEffect(() => {
    document.title = `${viewTitle[view]} — LectureLens`;
  }, [view, practiceTab, settings.lang, loadedLang, settings.courseName, docs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearPending = useCallback(() => setPending({}), []);

  const setPracticeTab = useCallback((tab: PracticeTab) => {
    transitionView(() => setPracticeTabState(tab), { scrollTop: false, focusHeading: false });
  }, []);

  const go = useCallback((target: NavTarget, opts: NavOpts = {}) => {
    const resolved = resolveNav(target, opts.tab);
    const nextPending: PendingNav =
      opts.query || opts.focusTopic ? { query: opts.query, focusTopic: opts.focusTopic, nonce: ++nonceRef.current } : {};
    transitionView(() => {
      setPending(nextPending);
      if (resolved.practiceTab) setPracticeTabState(resolved.practiceTab);
      setView(resolved.view);
    });
  }, []);

  const due = dueCards(progress.cards).length;

  const ctx: AppCtx = {
    t,
    lang: settings.lang,
    view,
    practiceTab,
    setPracticeTab,
    settings,
    updateSettings,
    docsApi,
    docs,
    index,
    style,
    stats,
    topicsByDoc,
    progress,
    setProgress,
    llm,
    embedder: settings.semanticSearch ? embedderRef.current : null,
    embedState,
    chunkVectors,
    go,
    pending,
    clearPending,
    openSource: setSource,
    loadSample,
    busy,
  };

  const primaryNav = [
    { id: 'home' as const, label: t.nav_home, Icon: House, badge: 0 },
    { id: 'ask' as const, label: t.nav_ask, Icon: MessageCircleQuestion, badge: 0 },
    { id: 'practice' as const, label: t.nav_practice, Icon: PencilLine, badge: due },
    { id: 'progress' as const, label: t.nav_progress, Icon: ChartPie, badge: 0 },
  ];

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell" data-lang={loadedLang}>
        <a href="#main-content" className="skip-link visually-hidden">
          {t.skip_to_content}
        </a>

        {/* Desktop slim left rail (84px) */}
        <aside className="rail" aria-label={t.nav_primary}>
          <button
            type="button"
            className="brand-mark-btn"
            aria-label="LectureLens"
            title="LectureLens"
            onClick={() => go('home')}
          >
            <Search size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <nav className="rail-nav" aria-label={t.nav_primary}>
            {primaryNav.map(({ id, label, Icon, badge }) => (
              <button
                key={id}
                type="button"
                className="rail-item"
                aria-current={view === id ? 'page' : undefined}
                onClick={() => go(id)}
              >
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
                {badge > 0 && (
                  <span className="rail-badge" aria-label={`${badge} ${t.nav_review}`}>
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="rail-foot">
            <div className="rail-status" title={llm ? t.mode_llm : t.mode_offline}>
              <span className={`status-dot${llm ? ' llm' : ''}`} aria-hidden="true" />
              <span>{llm ? t.mode_llm : t.mode_offline}</span>
            </div>
            <div
              className="rail-status ai-rail-status"
              title={`${
                settings.semanticSearch && embedState.status === 'loading'
                  ? t.sem_status_loading(embedState.progress)
                  : settings.semanticSearch && embedState.status === 'ready'
                    ? t.sem_status_ready
                    : t.sem_status_keyword
              } — ${t.sem_tooltip}`}
            >
              <span
                className={`status-dot${
                  settings.semanticSearch && embedState.status === 'loading'
                    ? ' loading'
                    : settings.semanticSearch && embedState.status === 'ready'
                      ? ''
                      : ' muted'
                }`}
                aria-hidden="true"
              />
              <span>
                {settings.semanticSearch && embedState.status === 'loading'
                  ? t.sem_rail_loading(embedState.progress)
                  : settings.semanticSearch && embedState.status === 'ready'
                    ? t.sem_rail_ready
                    : t.sem_rail_keyword}
              </span>
            </div>
            <span className="rail-shield" title={t.disclaimer_short} aria-hidden="true">
              <ShieldCheck size={16} strokeWidth={1.75} />
            </span>
          </div>
        </aside>

        {/* Content column: slim top bar + main view + compact disclaimer */}
        <div className="content-col">
          <header className="topbar">
            <div className="topbar-left">
              <button type="button" className="topbar-brand" onClick={() => go('home')}>
                <span className="topbar-brand-mark" aria-hidden="true">
                  <Search size={16} strokeWidth={2.2} />
                </span>
                <span className="wordmark">
                  Lecture<span>Lens</span>
                </span>
              </button>
              {settings.courseName && docs.length > 0 && view !== 'home' && (
                <span className="topbar-course" title={settings.courseName}>
                  {settings.courseName}
                </span>
              )}
            </div>

            <div className="topbar-actions">
              {docs.length > 0 && <AiStatusChip className="topbar-ai-chip" />}
              <button
                type="button"
                className={`topbar-btn${view === 'materials' ? ' active' : ''}`}
                aria-current={view === 'materials' ? 'page' : undefined}
                aria-label={t.nav_library}
                title={t.nav_library}
                onClick={() => go('materials')}
              >
                <FolderOpen size={19} strokeWidth={1.75} aria-hidden="true" />
                <span className="topbar-label">{t.nav_library}</span>
                {docs.length > 0 && <span className="topbar-count">{docs.length}</span>}
              </button>

              <button
                type="button"
                className={`topbar-btn${view === 'settings' ? ' active' : ''}`}
                aria-current={view === 'settings' ? 'page' : undefined}
                aria-label={t.nav_settings}
                title={t.nav_settings}
                onClick={() => go('settings')}
              >
                <Settings size={19} strokeWidth={1.75} aria-hidden="true" />
                <span className="topbar-label">{t.nav_settings}</span>
              </button>

              <ThemeMenu t={t} value={settings.theme} onChange={(theme) => updateSettings({ theme })} />

              <LangPicker
                ariaLabel={t.set_lang}
                value={settings.lang}
                onChange={setLang}
              />
            </div>
          </header>

          <main id="main-content" className="main">
            {view === 'home' && <Home />}
            {view === 'ask' && <Ask />}
            {view === 'practice' && <Practice />}
            {view === 'progress' && <TopicMap />}
            {view === 'materials' && <Materials />}
            {view === 'settings' && <SettingsView />}

            <footer className="page-disclaimer" role="contentinfo">
              <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>{t.disclaimer_short}</span>
            </footer>
          </main>
        </div>

        {/* Mobile bottom tab bar (<= 760px) */}
        <nav className="bottom-nav" aria-label={t.nav_primary}>
          {primaryNav.map(({ id, label, Icon, badge }) => (
            <button
              key={id}
              type="button"
              className="bottom-item"
              aria-current={view === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
              {badge > 0 && (
                <span className="rail-badge" aria-label={`${badge} ${t.nav_review}`}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {source && <SourceDrawer c={source} onClose={() => setSource(null)} />}
      </div>
    </Ctx.Provider>
  );
}
