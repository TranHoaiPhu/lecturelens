import { ClipboardList, Layers } from 'lucide-react';
import { useApp, type PracticeTab } from '../ctx';
import { dueCards } from '../lib/srs';
import { Segmented } from './ui';
import { ExamView } from './Exam';
import { Review } from './Review';

export function Practice() {
  const { t, practiceTab, setPracticeTab, progress } = useApp();
  const due = dueCards(progress.cards).length;

  return (
    <section className="view">
      <header className="practice-head">
        <h1 tabIndex={-1}>{t.practice_title}</h1>
        <Segmented<PracticeTab>
          mode="tablist"
          ariaLabel={t.practice_tabs}
          value={practiceTab}
          onChange={setPracticeTab}
          options={[
            {
              id: 'tab-exam',
              value: 'exam',
              label: t.nav_exam,
              icon: <ClipboardList size={16} strokeWidth={1.75} />,
            },
            {
              id: 'tab-review',
              value: 'review',
              label: t.nav_review,
              icon: <Layers size={16} strokeWidth={1.75} />,
              badge: due,
            },
          ]}
        />
      </header>

      <div
        role="tabpanel"
        aria-labelledby={practiceTab === 'exam' ? 'tab-exam' : 'tab-review'}
      >
        {practiceTab === 'exam' ? <ExamView embedded /> : <Review embedded />}
      </div>
    </section>
  );
}
