import { useId, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  ClipboardCheck,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Layers,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useApp } from '../ctx';
import { chunkDoc } from '../lib/search';
import { useFileIngest } from '../useIngest';
import { CoursePicker, CoursePickerDialog, DocAttributionLine } from './CoursePicker';
import { IconButton, StatChip } from './ui';

export function Materials() {
  const { t, docs, docsApi, busy, llm, settings, updateSettings, index } = useApp();
  const [drag, setDrag] = useState(false);
  const [pickerMode, setPickerMode] = useState<'replace' | 'add' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const courseInputId = useId();
  const { handleFiles, msgs, working } = useFileIngest(docsApi, llm, t);

  const lectures = docs.filter((d) => !d.isExam);
  const pastExams = docs.filter((d) => d.isExam);
  const totalPages = docs.reduce((a, d) => a + d.pages.length, 0);
  const totalTopics = new Set(index.chunks.filter((c) => c.topic !== c.docTitle).map((c) => c.topic)).size;
  const sampleBusy = Boolean(busy?.startsWith('sample:'));

  return (
    <section className="view">
      <header className="view-head">
        <div className="view-head-row">
          <h1 tabIndex={-1}>{t.lib_title}</h1>
          {docs.length > 0 && (
            <div className="course-field">
              <label htmlFor={courseInputId}>{t.lib_course_name}</label>
              <input
                id={courseInputId}
                value={settings.courseName}
                onChange={(e) => updateSettings({ courseName: e.target.value })}
                placeholder={t.home_default_course}
              />
            </div>
          )}
        </div>
        {docs.length > 0 && (
          <div className="materials-bar">
            <div className="row">
              <StatChip icon={<BookOpen size={14} strokeWidth={1.75} />} value={lectures.length} label={t.lib_stat_lectures} tone="primary" />
              <StatChip icon={<FileText size={14} strokeWidth={1.75} />} value={totalPages} label={t.lib_pages} />
              <StatChip icon={<Layers size={14} strokeWidth={1.75} />} value={totalTopics} label={t.lib_topics} />
              {pastExams.length > 0 && (
                <StatChip icon={<ClipboardCheck size={14} strokeWidth={1.75} />} value={pastExams.length} label={t.lib_stat_exams} tone="amber" />
              )}
            </div>
            <div className="materials-course-actions">
              <button
                type="button"
                className="btn sm"
                disabled={sampleBusy}
                onClick={() => setPickerMode('replace')}
              >
                <ArrowLeftRight size={14} strokeWidth={1.85} aria-hidden="true" />
                {t.course_switch}
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={sampleBusy}
                onClick={() => setPickerMode('add')}
              >
                <Plus size={14} strokeWidth={2} aria-hidden="true" />
                {t.course_add}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Drop zone */}
      <button
        type="button"
        className={`dropzone${drag ? ' drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
      >
        <span className="dropzone-icon" aria-hidden="true">
          <UploadCloud size={28} strokeWidth={1.75} />
        </span>
        <span className="dropzone-title">{t.lib_drop}</span>
        <span className="dropzone-hint">{t.lib_drop_hint}</span>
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

      {msgs.length > 0 && (
        <ul className="alert-list" role="alert">
          {msgs.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      {docs.length === 0 && working.length === 0 ? (
        <section className="onb-courses" aria-labelledby="lib-courses-title">
          <div className="onb-courses-head">
            <h2 id="lib-courses-title" className="section-title">
              <BookOpen size={18} strokeWidth={1.75} aria-hidden="true" />
              {t.course_picker_title}
            </h2>
            <p className="muted small">{t.course_picker_sub}</p>
          </div>
          <CoursePicker mode="replace" />
        </section>
      ) : (
        <div className="doc-grid-wrap">
          <ul className="doc-grid" role="list">
            {docs.map((d) => {
              const passages = d.isExam ? 0 : chunkDoc(d).length;
              const sectionCount = d.pages.flatMap((p) => p.headings).slice(1).length;
              const KindIcon = d.kind === 'pdf' ? FileText : d.kind === 'image' ? ImageIcon : FileCode2;
              const toggleLabel = `${d.isExam ? t.lib_mark_lecture : t.lib_mark_exam}: ${d.title}`;
              const removeLabel = `${t.lib_remove}: ${d.title}`;

              return (
                <li key={d.id} className="doc-item">
                  <article className="doc-card">
                    <div className="doc-card-head">
                      <div className="doc-badges">
                        <span className={`kind-badge ${d.kind === 'pdf' ? 'pdf' : d.kind === 'image' ? 'img' : ''}`}>
                          <KindIcon size={13} strokeWidth={2} aria-hidden="true" />
                          {d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? 'IMG' : 'TXT'}
                        </span>
                        <span className={`role-tag${d.isExam ? ' exam' : ''}`}>
                          {d.isExam ? t.lib_exam_badge : t.lib_lecture_badge}
                        </span>
                      </div>

                      <div className="doc-card-actions">
                        <IconButton
                          label={toggleLabel}
                          icon={
                            d.isExam ? (
                              <BookOpen size={18} strokeWidth={1.75} />
                            ) : (
                              <ClipboardCheck size={18} strokeWidth={1.75} />
                            )
                          }
                          onClick={() => docsApi.update(d.id, { isExam: !d.isExam })}
                        />
                        <IconButton
                          label={removeLabel}
                          variant="danger"
                          icon={<Trash2 size={18} strokeWidth={1.75} />}
                          onClick={() => void docsApi.remove(d.id)}
                        />
                      </div>
                    </div>

                    <div>
                      <h2 className="doc-card-title">{d.title}</h2>
                      <p className="doc-card-file">{d.name}</p>
                    </div>

                    <div className="doc-card-foot">
                      <div className="doc-card-stats">
                        <span>
                          {d.pages.length} {t.lib_pages}
                        </span>
                        {sectionCount > 0 && (
                          <span>
                            {sectionCount} {t.lib_topics}
                          </span>
                        )}
                        {!d.isExam && (
                          <span>
                            {passages} {t.lib_passages}
                          </span>
                        )}
                      </div>
                      <DocAttributionLine doc={d} />
                    </div>
                  </article>
                </li>
              );
            })}

            {working.map((w) => (
              <li key={w} className="doc-item">
                <article className="doc-card working" aria-busy="true">
                  <div className="doc-badges">
                    <span className="kind-badge">…</span>
                  </div>
                  <h2 className="doc-card-title">
                    {t.lib_processing} {w}
                  </h2>
                </article>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pickerMode && <CoursePickerDialog mode={pickerMode} onClose={() => setPickerMode(null)} />}
    </section>
  );
}
