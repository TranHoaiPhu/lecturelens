import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useApp, stripNum } from '../ctx';
import { renderPdfPage } from '../ingest';
import type { Citation } from '../lib/types';
import { IconButton } from './ui';
import { DocAttributionLine } from './CoursePicker';

export function SourceDrawer({ c, onClose }: { c: Citation; onClose: () => void }) {
  const { t, docs, docsApi } = useApp();
  const doc = docs.find((d) => d.id === c.docId);
  const page = doc?.pages.find((p) => p.page === c.page);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hl = useRef<HTMLElement>(null);
  const titleId = useId();
  const [hasPdf, setHasPdf] = useState(false);

  // Open natively as a modal dialog + light-dismiss fallback when closedby is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [onClose]);

  useEffect(() => {
    let live = true;
    setHasPdf(false);
    (async () => {
      const bytes = await docsApi.bytes(c.docId);
      if (!live || !bytes || !canvas.current) return;
      setHasPdf(true);
      const drawerW = dialogRef.current?.clientWidth ?? 580;
      const w = Math.max(240, Math.min(520, drawerW - 56));
      await renderPdfPage(bytes, c.page, canvas.current, w);
    })()
      .catch(() => setHasPdf(false))
      .finally(() => {
        if (live) {
          requestAnimationFrame(() => {
            hl.current?.scrollIntoView({ block: 'nearest' });
          });
        }
      });
    return () => {
      live = false;
    };
  }, [c, docsApi]);

  const text = page?.text ?? '';
  const inRange = text.slice(c.start, c.end) === c.snippet;
  const s = inRange ? c.start : text.indexOf(c.snippet);
  const topic = stripNum(c.topic);

  return (
    <dialog
      ref={dialogRef}
      className="source-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <header className="drawer-head">
        <div>
          <span className="eyebrow">{t.source_title}</span>
          <h2 id={titleId} className="drawer-title">
            {doc?.title ?? c.docName}
          </h2>
          <div className="drawer-meta-row">
            <span className="quote-page">
              {t.page} {c.page}
            </span>
            {topic && <span className="muted small">{topic}</span>}
          </div>
          {doc && <DocAttributionLine doc={doc} />}
        </div>
        <IconButton
          label={t.close}
          variant="surface"
          autoFocus
          icon={<X size={18} strokeWidth={1.75} />}
          onClick={() => dialogRef.current?.close()}
        />
      </header>

      <div ref={bodyRef} className="drawer-body">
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
      </div>
    </dialog>
  );
}
