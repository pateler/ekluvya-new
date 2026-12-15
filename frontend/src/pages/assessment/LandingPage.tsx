import React from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, Atom, Dna, GraduationCap, Target } from 'lucide-react';
import { EXAMS, type ExamId } from '@/api/assessment';
import { RolePage } from '@/components/shell/RolePage';
import { useL } from '@/pages/account/ui';

const ICONS: Record<ExamId, React.ComponentType<{ className?: string }>> = { FOUNDATION: GraduationCap, JEE_MAINS: Atom, JEE_ADVANCED: Atom, NEET: Dna, EAMCET_MPC: Target };

/** Old /landing: pick the exam to practise for. */
export const LandingPage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const choose = (id: ExamId) => {
    window.localStorage.setItem('exam', id);
    navigate('/setup');
  };
  return (
    <RolePage isPublic title={l('Practice tests', 'अभ्यास टेस्ट')}>
      <p className="mb-6 max-w-2xl text-sm text-muted">
        {l('Choose the exam you are preparing for. You get a diagnostic test and a report with a study plan.', 'अपनी परीक्षा चुनें। आपको डायग्नोस्टिक टेस्ट और स्टडी प्लान वाली रिपोर्ट मिलेगी।')}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(EXAMS) as ExamId[]).map((id) => {
          const Icon = ICONS[id];
          return (
            <li key={id}>
              <button type="button" onClick={() => choose(id)} className="flex h-full w-full items-center gap-4 rounded-3xl border border-line bg-surface p-5 text-left shadow-1 transition-shadow hover:border-accent hover:shadow-2">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-ink">{EXAMS[id].title}</span>
                  <span className="block text-sm text-muted">{EXAMS[id].subjects}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </RolePage>
  );
};
