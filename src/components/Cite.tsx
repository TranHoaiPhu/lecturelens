import { BookOpen } from 'lucide-react';
import { useApp, stripNum } from '../ctx';
import type { Citation } from '../lib/types';

export function shortDocTitle(title: string): string {
  const lead = title.split(/[.:–—-]/)[0]?.trim() || title;
  if (lead.length >= 4 && lead.length <= 28) return lead;
  return title.length > 28 ? title.slice(0, 27).trimEnd() + '…' : title;
}

/** Compact source card with page badge, short doc label, section, Source Serif 4 quote, and page viewer CTA. */
export function SourceQuote({ c, highlight, hideNum = false }: { c: Citation; highlight?: string[]; hideNum?: boolean }) {
  const { t, docs, openSource } = useApp();
  const doc = docs.find((d) => d.id === c.docId);
  const fullTitle = doc?.title ?? c.docName;
  const topic = stripNum(c.topic);

  return (
    <figure className="quote">
      <figcaption>
        {!hideNum && <span className="quote-n">{c.n}</span>}
        <span className="quote-page">
          {t.page} {c.page}
        </span>
        <span className="quote-doc" title={fullTitle}>
          {shortDocTitle(fullTitle)}
        </span>
        {topic && topic !== fullTitle && (
          <span className="quote-topic" title={topic}>
            · {topic}
          </span>
        )}
      </figcaption>
      <blockquote>{mark(c.snippet, highlight)}</blockquote>
      <div className="quote-foot">
        <button type="button" className="quote-open" onClick={() => openSource(c)}>
          <BookOpen size={14} strokeWidth={1.75} aria-hidden="true" />
          {t.ask_open_source}
        </button>
      </div>
    </figure>
  );
}

export function mark(text: string, words?: string[]) {
  if (!words?.length) return text;
  const esc = words
    .filter((w) => w.length > 1)
    .map((w) => {
      const e = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (/(?:rion|non|ium)$/i.test(w)) return e.slice(0, -2) + '(?:on|um|a)';
      if (w.length >= 4 && !/[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏõốồổỗộớờởỡợụủũứừửữựỳỷỹ]/i.test(w)) return e + '(?:es|s)?';
      return e;
    });
  if (!esc.length) return text;
  const re = new RegExp(`(?<!\\p{L})(${esc.join('|')})(?!\\p{L})`, 'giu');
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

export function CiteMark({ n, label, onClick }: { n: number; label?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="cite"
      onClick={onClick}
      title={label}
      aria-label={label ? `[${n}] ${label}` : `source ${n}`}
    >
      {n}
    </button>
  );
}
