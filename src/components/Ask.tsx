import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Cpu,
  FolderOpen,
  MessageCircleQuestion,
  Search,
  SearchX,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { buildSuggestions, useApp } from '../ctx';
import { answerHybrid, answerOffline, answerWithLlm } from '../lib/answer';
import { newCard } from '../lib/srs';
import { words } from '../lib/text';
import type { Answer } from '../lib/types';
import { AiStatusChip } from './AiStatusChip';
import { CiteMark, shortDocTitle, SourceQuote } from './Cite';
import { EmptyState, IconButton, StatChip } from './ui';

interface QA {
  q: string;
  a: Answer;
  err?: string;
}

export function Ask() {
  const {
    t,
    lang,
    settings,
    index,
    llm,
    embedder,
    embedState,
    chunkVectors,
    pending,
    clearPending,
    openSource,
    setProgress,
    progress,
    go,
    docs,
  } = useApp();
  const [q, setQ] = useState(pending.query ?? '');
  const [log, setLog] = useState<QA[]>([]);
  const [thinking, setThinking] = useState(false);

  const suggestions = useMemo(() => buildSuggestions(index, lang, 4), [index, lang]);

  async function ask(question: string) {
    const qq = question.trim();
    if (!qq) return;
    setThinking(true);
    const semanticOpts =
      settings.semanticSearch && embedState.status === 'ready' && embedder && chunkVectors.size > 0
        ? { embedder, vectors: chunkVectors }
        : null;
    let a: Answer;
    let err: string | undefined;
    try {
      if (llm) {
        a = await answerWithLlm(index, qq, llm, lang, semanticOpts);
      } else if (semanticOpts) {
        a = await answerHybrid(index, qq, semanticOpts);
      } else {
        a = answerOffline(index, qq);
      }
    } catch (e) {
      if (llm) err = (e as Error).message;
      a = semanticOpts ? await answerHybrid(index, qq, semanticOpts) : answerOffline(index, qq);
    }
    setLog((l) => [{ q: qq, a, err }, ...l]);
    setThinking(false);
    setQ('');
  }

  useEffect(() => {
    if (pending.query && docs.length) {
      const target = pending.query;
      clearPending();
      void ask(target);
    }
  }, [pending.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  function save(item: QA) {
    const back = item.a.parts.map((p) => p.text).join(' ');
    const src = item.a.citations[0];
    if (!src) return;
    setProgress((p) => ({
      ...p,
      cards: [...p.cards, newCard('ask-' + Date.now(), item.q, back, src.topic, src)],
    }));
  }

  if (!docs.length) {
    return (
      <section className="view">
        <header className="view-head">
          <h1 tabIndex={-1}>{t.ask_title}</h1>
        </header>
        <EmptyState
          icon={<FolderOpen size={24} strokeWidth={1.75} />}
          title={t.lib_empty_title}
          description={t.ask_need_docs}
          action={{ label: t.nav_library, onClick: () => go('materials') }}
        />
      </section>
    );
  }

  return (
    <section className="view">
      <header className="view-head">
        <div className="view-head-row">
          <h1 tabIndex={-1}>{t.ask_title}</h1>
          <div className="ask-status-chips">
            <StatChip
              tone={llm ? 'amber' : 'neutral'}
              icon={llm ? <Sparkles size={13} strokeWidth={1.75} /> : <WifiOff size={13} strokeWidth={1.75} />}
              label={llm ? t.ask_llm_note : t.ask_offline_note}
            />
            <AiStatusChip />
          </div>
        </div>
      </header>

      <div className="ask-stack">
        <form
          className="askbar"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <Search size={20} strokeWidth={1.75} className="askbar-icon" aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.ask_placeholder}
            aria-label={t.ask_title}
          />
          <IconButton
            type="submit"
            variant="primary"
            label={t.ask_button}
            disabled={thinking || !q.trim()}
            icon={<ArrowUp size={19} strokeWidth={2} />}
          />
        </form>

        {!log.length && suggestions.length > 0 && (
          <div className="suggest">
            <span className="eyebrow">{t.ask_try}</span>
            <div className="chips">
              {suggestions.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => void ask(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {thinking && (
          <p className="muted small" role="status">
            {t.ask_thinking}
          </p>
        )}

        <div className="answer-list" aria-live="polite">
          {log.map((item, i) => {
            const hl = words(item.q);
            const saved = progress.cards.some((c) => c.front === item.q);
            const pct = Math.round(item.a.confidence * 100);

            return (
              <article key={log.length - i} className="answer-card">
                <div className="answer-q">
                  <MessageCircleQuestion size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{item.q}</span>
                </div>

                {item.a.status === 'answered' ? (
                  <>
                    <div className="answer-body">
                      {item.a.parts.map((p, j) => (
                        <span key={j}>
                          {p.text}
                          {p.cites.map((n) => {
                            const cite = item.a.citations[n - 1];
                            if (!cite) return null;
                            const d = docs.find((x) => x.id === cite.docId);
                            const tip = `${shortDocTitle(d?.title ?? cite.docName)} · ${t.page} ${cite.page}`;
                            return <CiteMark key={n} n={n} label={tip} onClick={() => openSource(cite)} />;
                          })}{' '}
                        </span>
                      ))}
                    </div>

                    <div className="answer-meta">
                      <StatChip
                        tone={item.a.mode === 'llm' ? 'amber' : 'neutral'}
                        icon={
                          item.a.mode === 'llm' ? (
                            <Sparkles size={13} strokeWidth={1.75} />
                          ) : (
                            <WifiOff size={13} strokeWidth={1.75} />
                          )
                        }
                        label={item.a.mode === 'llm' ? t.ask_llm_note : t.ask_offline_note}
                      />

                      {item.a.semantic && (
                        <StatChip
                          tone="primary"
                          icon={<Cpu size={13} strokeWidth={1.75} />}
                          label={t.sem_match_badge}
                          title={t.sem_tooltip}
                        />
                      )}

                      <span className="meter" title={`${t.ask_confidence}: ${pct}%`}>
                        {t.ask_confidence}
                        <span className="track" aria-hidden="true">
                          <i style={{ width: `${pct}%` }} />
                        </span>
                        <strong>{pct}%</strong>
                      </span>

                      <button
                        type="button"
                        className={`btn sm save-card-btn${saved ? ' saved' : ''}`}
                        disabled={saved || !item.a.citations.length}
                        onClick={() => save(item)}
                      >
                        {saved ? (
                          <BookmarkCheck size={15} strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <BookmarkPlus size={15} strokeWidth={1.75} aria-hidden="true" />
                        )}
                        {saved ? t.ask_saved : t.ask_save_card}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="refusal-box">
                    <div className="refusal-icon" aria-hidden="true">
                      <SearchX size={22} strokeWidth={1.75} />
                    </div>
                    <div className="refusal-copy">
                      <h3>{t.ask_not_found}</h3>
                      <p>{t.ask_not_found_hint}</p>
                    </div>
                  </div>
                )}

                {item.err && <p className="alert-list">Gemini: {item.err}</p>}

                {item.a.citations.length > 0 && (
                  <div className="sources-wrap">
                    <span className="eyebrow">
                      {item.a.status === 'answered' ? t.ask_sources : t.ask_nearest}
                    </span>
                    <div className="sources-grid">
                      {item.a.citations.map((c) => (
                        <SourceQuote key={c.n} c={c} highlight={hl} />
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
