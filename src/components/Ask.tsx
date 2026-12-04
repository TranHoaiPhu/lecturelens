import { useEffect, useMemo, useState } from 'react';
import { useApp, stripNum } from '../ctx';
import { answerOffline, answerWithLlm } from '../lib/answer';
import { extractFacts } from '../lib/questions';
import { newCard } from '../lib/srs';
import { words } from '../lib/text';
import type { Answer } from '../lib/types';
import { CiteMark, SourceQuote } from './Cite';

interface QA { q: string; a: Answer; err?: string }

export function Ask() {
  const { t, lang, index, llm, pending, openSource, setProgress, progress, go, docs } = useApp();
  const [q, setQ] = useState(pending.query ?? '');
  const [log, setLog] = useState<QA[]>([]);
  const [thinking, setThinking] = useState(false);

  const suggestions = useMemo(() => {
    const facts = extractFacts(index.chunks).filter((f) => f.kind === 'definition');
    const defs = facts.filter((_, i) => i % 3 === 1).slice(0, 2).map((f) => (lang === 'vi' ? `${f.term!.replace(/\s*\(.*\)/, '')} là gì?` : `What is ${f.term}?`));
    const topics = [...new Set(index.chunks.map((c) => c.topic))].filter((x) => /\d/.test(x)).slice(3, 20);
    const pick = topics.filter((_, i) => i % 4 === 1).slice(0, 2).map((x) => (lang === 'vi' ? `Độ phức tạp của ${stripNum(x).toLowerCase()}?` : `Complexity of ${stripNum(x).toLowerCase()}?`));
    const hasQuick = index.chunks.some((c) => /Sắp xếp nhanh/.test(c.topic));
    return [...(hasQuick ? [lang === 'vi' ? 'Trường hợp xấu nhất của sắp xếp nhanh là gì?' : 'sắp xếp nhanh trường hợp xấu nhất'] : []), ...defs, ...pick].slice(0, 4);
  }, [index, lang]);

  async function ask(question: string) {
    const qq = question.trim();
    if (!qq) return;
    setThinking(true);
    let a: Answer;
    let err: string | undefined;
    try {
      a = llm ? await answerWithLlm(index, qq, llm, lang) : answerOffline(index, qq);
    } catch (e) {
      err = (e as Error).message;
      a = answerOffline(index, qq);
    }
    setLog((l) => [{ q: qq, a, err }, ...l]);
    setThinking(false);
    setQ('');
  }

  useEffect(() => {
    if (pending.query) void ask(pending.query);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function save(item: QA) {
    const back = item.a.parts.map((p) => p.text).join(' ');
    const src = item.a.citations[0];
    setProgress((p) => ({ ...p, cards: [...p.cards, newCard('ask-' + Date.now(), item.q, back, src.topic, src)] }));
  }

  if (!docs.length)
    return (
      <section className="view">
        <header className="view-head"><span className="eyebrow">{t.ask_kicker}</span><h1>{t.ask_title}</h1></header>
        <p className="lede">{t.ask_need_docs}</p>
        <button className="btn primary" onClick={() => go('library')}>{t.nav_library} →</button>
      </section>
    );

  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.ask_kicker}</span>
        <h1>{t.ask_title}</h1>
      </header>
      <form className="askbar" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.ask_placeholder} aria-label={t.ask_title} autoFocus />
        <button className="btn primary" disabled={thinking || !q.trim()}>{t.ask_button}</button>
      </form>
      {!log.length && (
        <div className="suggest">
          <span className="eyebrow">{t.ask_try}</span>
          <div className="chips">
            {suggestions.map((s) => <button key={s} className="chip" onClick={() => void ask(s)}>{s}</button>)}
          </div>
        </div>
      )}
      {thinking && <p className="muted">{t.ask_thinking}</p>}
      {log.map((item, i) => {
        const hl = words(item.q);
        const saved = progress.cards.some((c) => c.front === item.q);
        return (
          <article key={log.length - i} className="answer">
            <h2 className="answer-q">{item.q}</h2>
            {item.a.status === 'answered' ? (
              <>
                <div className="answer-body">
                  {item.a.parts.map((p, j) => (
                    <span key={j}>
                      {p.text}
                      {p.cites.map((n) => <CiteMark key={n} n={n} onClick={() => openSource(item.a.citations[n - 1])} />)}{' '}
                    </span>
                  ))}
                </div>
                <div className="answer-meta">
                  <span>{item.a.mode === 'llm' ? t.ask_llm_note : t.ask_offline_note}</span>
                  <span className="meter" title={t.ask_confidence}>
                    {t.ask_confidence} <span className="track"><i style={{ width: `${Math.round(item.a.confidence * 100)}%` }} /></span>
                  </span>
                  <button className="link" disabled={saved} onClick={() => save(item)}>{saved ? t.ask_saved : t.ask_save_card}</button>
                </div>
              </>
            ) : (
              <div className="answer-none">
                <p className="answer-body">{t.ask_not_found}</p>
                <p className="muted">{t.ask_not_found_hint}</p>
              </div>
            )}
            {item.err && <p className="notes">Gemini: {item.err}</p>}
            {item.a.citations.length > 0 && (
              <div className="sources">
                <span className="eyebrow">{t.ask_sources}</span>
                {item.a.citations.map((c) => <SourceQuote key={c.n} c={c} highlight={hl} />)}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
