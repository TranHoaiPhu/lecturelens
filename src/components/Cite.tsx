import { useApp, stripNum } from '../ctx';
import type { Citation } from '../lib/types';

/** A quoted source with document, page and section, opening the page viewer. */
export function SourceQuote({ c, highlight }: { c: Citation; highlight?: string[] }) {
  const { t, docs, openSource } = useApp();
  const doc = docs.find((d) => d.id === c.docId);
  return (
    <figure className="quote">
      <figcaption>
        <span className="quote-n">{c.n}</span>
        <span className="quote-doc">{doc?.title ?? c.docName}</span>
        <span className="quote-page">{t.page} {c.page}</span>
        <span className="quote-topic">{stripNum(c.topic)}</span>
      </figcaption>
      <blockquote>{mark(c.snippet, highlight)}</blockquote>
      <button className="link" onClick={() => openSource(c)}>{t.ask_open_source} {c.page} →</button>
    </figure>
  );
}

export function mark(text: string, words?: string[]) {
  if (!words?.length) return text;
  const esc = words.filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!esc.length) return text;
  const re = new RegExp(`(${esc.join('|')})`, 'giu');
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

export function CiteMark({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button className="cite" onClick={onClick} aria-label={`source ${n}`}>
      {n}
    </button>
  );
}
