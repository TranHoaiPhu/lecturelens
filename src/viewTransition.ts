import { flushSync } from 'react-dom';

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function focusMainHeading() {
  requestAnimationFrame(() => {
    const h1 = document.querySelector<HTMLElement>('main h1');
    if (!h1) return;
    if (!h1.hasAttribute('tabindex')) h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  });
}

/**
 * Wraps SPA view changes in document.startViewTransition when supported,
 * respects prefers-reduced-motion, and moves programmatic focus to the new view's h1.
 */
export function transitionView(update: () => void, opts: { scrollTop?: boolean; focusHeading?: boolean } = {}) {
  const { scrollTop = true, focusHeading = true } = opts;
  const doc = document as ViewTransitionDoc;
  const finish = () => {
    if (scrollTop) window.scrollTo({ top: 0 });
    if (focusHeading) focusMainHeading();
  };

  if (prefersReducedMotion() || typeof doc.startViewTransition !== 'function') {
    update();
    finish();
    return;
  }

  const vt = doc.startViewTransition(() => {
    flushSync(update);
    if (scrollTop) window.scrollTo({ top: 0 });
  });

  vt.finished.catch(() => undefined).finally(() => {
    if (focusHeading) focusMainHeading();
  });
}
