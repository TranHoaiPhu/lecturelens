import { useEffect, useId, useRef } from 'react';
import {
  Atom,
  BookOpen,
  Check,
  Cpu,
  Dna,
  ExternalLink,
  FlaskConical,
  Scale,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../ctx';
import {
  courseDisplayName,
  docAttribution,
  SAMPLE_COURSES,
  type SampleCourse,
} from '../courses';
import type { DocRec } from '../lib/types';
import { IconButton } from './ui';

function subjectVisual(subject: string): { Icon: typeof BookOpen; tone: string } {
  switch (subject) {
    case 'cs':
      return { Icon: Cpu, tone: 'primary' };
    case 'biology':
      return { Icon: Dna, tone: 'green' };
    case 'physics':
      return { Icon: Atom, tone: 'amber' };
    case 'economics':
      return { Icon: TrendingUp, tone: 'accent' };
    case 'chemistry':
      return { Icon: FlaskConical, tone: 'weak' };
    default:
      return { Icon: BookOpen, tone: 'primary' };
  }
}

export function CoursePicker({
  mode = 'replace',
  onPicked,
  disabled = false,
}: {
  mode?: 'replace' | 'add';
  onPicked?: () => void;
  disabled?: boolean;
}) {
  const { t, lang, settings, docs, loadSample, busy } = useApp();
  const isBusy = disabled || Boolean(busy?.startsWith('sample:'));
  const activeId = docs.length > 0 ? settings.sampleCourseId : '';

  async function pick(course: SampleCourse) {
    await loadSample(course.id, { mode });
    onPicked?.();
  }

  return (
    <div className="course-grid-wrap">
      <div className="course-grid" role="list">
        {SAMPLE_COURSES.map((course) => {
          const { Icon, tone } = subjectVisual(course.subject);
          const name = courseDisplayName(course, lang);
          const code = course.lang.toUpperCase();
          const isLoading = busy === 'sample:' + course.id;
          const isActive = mode === 'replace' && activeId === course.id;

          return (
            <button
              key={course.id}
              type="button"
              role="listitem"
              className={`course-card${isActive ? ' active' : ''}`}
              disabled={isBusy}
              aria-busy={isLoading || undefined}
              onClick={() => void pick(course)}
            >
              <div className="course-card-top">
                <span className={`course-icon tone-${tone}`} aria-hidden="true">
                  <Icon size={20} strokeWidth={1.85} />
                </span>
                <div className="course-badges">
                  <span className="lang-badge" title={t.course_doc_lang(code)}>
                    {code}
                  </span>
                  {isActive && (
                    <span className="active-badge">
                      <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                      {t.course_active}
                    </span>
                  )}
                </div>
              </div>

              <span className="course-card-name">{name}</span>

              <div className="course-card-foot">
                <span className="course-card-meta">
                  {isLoading ? t.course_loading : t.course_meta_bundle}
                </span>
                <span className="license-chip">{course.license}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CoursePickerDialog({
  mode,
  onClose,
}: {
  mode: 'replace' | 'add';
  onClose: () => void;
}) {
  const { t } = useApp();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);
    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let downOutside = false;
    const onDown = (e: PointerEvent) => {
      downOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (downOutside && isOutside(e)) dialog.close();
      downOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const closeNow = () => {
    if (dialogRef.current?.open) dialogRef.current.close();
    else onCloseRef.current();
  };

  return (
    <dialog
      ref={dialogRef}
      className="course-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <header className="course-dialog-head">
        <div>
          <h2 id={titleId}>
            {mode === 'add' ? t.course_dialog_title_add : t.course_dialog_title_switch}
          </h2>
          <p className="muted small">{t.course_picker_sub}</p>
        </div>
        <IconButton
          label={t.close}
          variant="surface"
          autoFocus
          icon={<X size={18} strokeWidth={1.75} />}
          onClick={closeNow}
        />
      </header>
      <div className="course-dialog-body">
        <CoursePicker mode={mode} onPicked={closeNow} />
      </div>
    </dialog>
  );
}

/** Short clickable attribution line for bundled sample documents (Materials & SourceDrawer). */
export function DocAttributionLine({ doc }: { doc: DocRec }) {
  const { t } = useApp();
  const attr = docAttribution(doc);
  if (!attr) return null;

  return (
    <div className="doc-attr">
      <Scale size={12} strokeWidth={1.85} aria-hidden="true" />
      {attr.source ? (
        <>
          <a
            href={attr.source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={attr.source.title}
          >
            Wikipedia
            <ExternalLink size={11} strokeWidth={2} aria-hidden="true" />
          </a>
          <span aria-hidden="true">·</span>
          <a href={attr.licenseUrl} target="_blank" rel="noopener noreferrer">
            {attr.license}
          </a>
        </>
      ) : (
        <>
          <span>{t.course_attr_original}</span>
          <span aria-hidden="true">·</span>
          <a href={attr.licenseUrl} target="_blank" rel="noopener noreferrer">
            {attr.license}
          </a>
        </>
      )}
    </div>
  );
}
