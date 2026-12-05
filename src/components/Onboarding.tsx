import { useRef } from 'react';
import { BookOpen, Upload } from 'lucide-react';
import { useApp } from '../ctx';
import { useFileIngest } from '../useIngest';
import { CoursePicker } from './CoursePicker';

export function Onboarding() {
  const { t, docsApi, llm, busy } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const { handleFiles, msgs, working } = useFileIngest(docsApi, llm, t);

  const steps = [
    { img: './illustrations/step-upload.webp', title: t.onb_step1_title, cap: t.onb_step1_cap },
    { img: './illustrations/step-ask.webp', title: t.onb_step2_title, cap: t.onb_step2_cap },
    { img: './illustrations/step-practice.webp', title: t.onb_step3_title, cap: t.onb_step3_cap },
  ];

  const isBusy = Boolean(busy?.startsWith('sample:')) || working.length > 0;

  return (
    <section className="onb">
      <div className="onb-hero-wrap">
        <div className="onb-hero">
          <div className="onb-copy">
            <h1 tabIndex={-1}>{t.onb_title}</h1>
            <p className="onb-sub">{t.onb_sub}</p>
            <div className="onb-ctas">
              <button
                type="button"
                className="btn primary"
                disabled={isBusy}
                onClick={() => inputRef.current?.click()}
              >
                <Upload size={18} strokeWidth={1.75} aria-hidden="true" />
                {working.length > 0 ? `${t.lib_processing}…` : t.onb_upload}
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".pdf,.md,.txt,image/*"
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            {msgs.length > 0 && (
              <ul className="alert-list" role="alert">
                {msgs.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="onb-art-frame">
            <img
              src="./illustrations/hero.webp"
              alt={t.onb_hero_alt}
              width={1200}
              height={900}
              fetchPriority="high"
              decoding="async"
              className="onb-art"
            />
          </div>
        </div>
      </div>

      {/* Visual sample course picker */}
      <section className="onb-courses" aria-labelledby="onb-courses-title">
        <div className="onb-courses-head">
          <h2 id="onb-courses-title" className="section-title">
            <BookOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            {t.course_picker_title}
          </h2>
          <p className="muted small">{t.course_picker_sub}</p>
        </div>
        <CoursePicker mode="replace" disabled={working.length > 0} />
      </section>

      <div className="onb-steps-wrap">
        <ol className="onb-steps" role="list">
          {steps.map((s) => (
            <li key={s.title} className="onb-step">
              <img
                src={s.img}
                alt=""
                width={560}
                height={560}
                loading="lazy"
                decoding="async"
                className="onb-step-art"
              />
              <span className="onb-step-title">{s.title}</span>
              <p className="onb-step-cap">{s.cap}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
