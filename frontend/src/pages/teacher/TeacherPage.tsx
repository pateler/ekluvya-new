/**
 * Teacher dashboard: /teacher, /teacher/students/:id and /teacher/{doubts,checks,live,resources,feedback}.
 * Each section is its own lazy chunk behind a teacher-only frame; the tab strip follows the address.
 */
import React, { Suspense, lazy, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { RolePage } from '@/components/shell/RolePage';
import { TabsBar } from '@/components/ui/KitCharts';
import { StatusScreen } from '@/components/ui/States';
import { useSessionUser } from '@/auth/RoleGuard';
import { useL } from '@/pages/account/ui';
import { Loading } from './shared';

const Overview = lazy(() => import('./Overview'));
const Student = lazy(() => import('./Student'));
const Doubts = lazy(() => import('./Doubts'));
const Checks = lazy(() => import('./Checks'));
const Live = lazy(() => import('./Live'));
const Resources = lazy(() => import('./Resources'));
const Feedback = lazy(() => import('./Feedback'));

const SECTIONS = { overview: Overview, doubts: Doubts, checks: Checks, live: Live, resources: Resources, feedback: Feedback };
type Tab = keyof typeof SECTIONS;
const MOVED: Record<string, string> = { notes: '/teacher/resources', overview: '/teacher' };
const tabPath = (tab: string) => (tab === 'overview' ? '/teacher' : `/teacher/${tab}`);

export const TeacherPage: React.FC = () => {
  const L = useL();
  const navigate = useNavigate();
  const { data: user } = useSessionUser();
  const { tab: raw = '', studentId } = useParams();
  const [studentTitle, setStudentTitle] = useState<string | null>(null);

  if (MOVED[raw]) return <Navigate to={MOVED[raw]} replace />;
  const tab = (raw || 'overview') as Tab;
  if (!(tab in SECTIONS)) return <StatusScreen code={404} />;
  // Outside RolePage so the 403 screen keeps the only h1.
  if (user && user.role !== 'teacher' && user.role !== 'admin') return <StatusScreen code={403} role={user.role} />;

  const names: Record<Tab, string> = {
    overview: L('Class overview', 'कक्षा सारांश'),
    doubts: L('Doubts', 'प्रश्न'),
    checks: L('Quick checks', 'क्विक चेक'),
    live: L('Live sessions', 'लाइव सत्र'),
    resources: L('Resources', 'संसाधन'),
    feedback: L('Feedback', 'प्रतिक्रिया'),
  };
  const Section = SECTIONS[tab];
  const title = studentId ? (studentTitle ?? L('Student progress', 'विद्यार्थी की प्रगति')) : names[tab];

  return (
    <RolePage roles={['teacher']} title={title} eyebrow={L('Teacher', 'शिक्षक')}>
      <div className="min-w-0 space-y-4">
        <TabsBar
          label={L('Teacher sections', 'शिक्षक अनुभाग')}
          panelId="teacher-panel"
          value={tab}
          tabs={(Object.keys(SECTIONS) as Tab[]).map((id) => ({ id, label: names[id] }))}
          onSelect={(id, viaKeyboard) => navigate(tabPath(id), { replace: viaKeyboard })}
        />
        <div id="teacher-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-w-0 space-y-4">
          <Suspense fallback={<Loading />}>{studentId ? <Student key={studentId} id={studentId} onTitle={setStudentTitle} /> : <Section />}</Suspense>
        </div>
      </div>
    </RolePage>
  );
};
