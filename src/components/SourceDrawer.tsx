import { useEffect, useRef, useState } from 'react';
import { useApp, stripNum } from '../ctx';
import { renderPdfPage } from '../ingest';
import type { Citation } from '../lib/types';

export function SourceDrawer({ c, onClose }: { c: Citation; onClose: () => void }) {
  const { t, docs, docsApi } = useApp();
  const doc = docs.find((d) => d.id === c.docId);
  const page = doc?.pages.find((p) => p.page === c.page);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hasPdf, setHasPdf] = useState(false);
  const hl = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const bytes = await docsApi.bytes(c.docId);
      if (!live || !bytes || !canvas.current) return;
      setHasPdf(true);
      const drawer = canvas.current.closest('.drawer') as HTMLElement | null;
      const w = Math.max(240, Math.min(540, (drawer?.clientWidth ?? 600) - 58));
      await renderPdfPage(bytes, c.page, canvas.current, w);
    })().catch(() => setHasPdf(false));
    return () => { live = false; };
  }, [c, docsApi]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    hl.current?.scrollIntoView({ block: 'center' });
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const text = page?.text ?? '';
  const inRange = text.slice(c.start, c.end) === c.snippet;
  const s = inRange ? c.start : text.indexOf(c.snippet);
  return (
    <div className="drawer-wrap" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t.source_title}>
        <header className="drawer-head">
          <div>
            <span className="eyebrow">{t.source_title}</span>
            <div className="drawer-title">{doc?.title ?? c.docName}</div>
            <div className="muted small">{t.page} {c.page} · {stripNum(c.topic)}</div>
          </div>
          <button className="btn" onClick={onClose}>{t.close}</button>
        </header>
        <div className="drawer-page" style={{ display: hasPdf ? 'block' : 'none' }}>
          <canvas ref={canvas} />
        </div>
        <span className="eyebrow">{t.source_text}</span>
        <div className="drawer-text">
          {s >= 0 ? (
            <>
              {text.slice(0, s)}
              <mark ref={hl}>{c.snippet}</mark>
              {text.slice(s + c.snippet.length)}
            </>
          ) : (
            text
          )}
        </div>
      </aside>
    </div>
  );
}
