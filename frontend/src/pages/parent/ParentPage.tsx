/** /parent(/progress|results|performance|ai|settings): the parent dashboard. One lazy, signed-in chunk. */
import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { getChildren, getDashboard, type Child, type Dashboard } from '@/api/parent';
import { RolePage } from '@/components/shell/RolePage';
import { Button } from '@/components/ui/Button';
import { ChildHeader, TabsBar } from '@/components/ui/KitCharts';
import { FIELD, Panel } from '@/components/ui/Kit';
import { EmptyState, ErrorState, StatusScreen } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { useSessionUser } from '@/auth/RoleGuard';
import { useT } from '@/i18n';
import { useL } from '@/pages/account/ui';
import { LinkChildForm, SettingsTab } from './SettingsTab';
import { AiTab, OverviewTab, PerformanceTab, ProgressTab, ResultsTab } from './tabs';
import './print.css';

const TABS = ['overview', 'progress', 'results', 'performance', 'ai', 'settings'] as const;
type Tab = (typeof TABS)[number];
// Earlier addresses of this screen.
const MOVED: Record<string, string> = { reports: 'results', reminders: 'settings', billing: 'settings', overview: '' };

const tabPath = (tab: string) => (tab === 'overview' ? '/parent' : `/parent/${tab}`);

const Loading = () => (
  <div className="space-y-4" aria-busy="true">
    <Skeleton className="h-36" />
    <Skeleton className="h-14" />
    <Skeleton className="h-72" />
  </div>
);

const Report: React.FC<{ tab: Tab; data: Dashboard }> = ({ tab, data }) =>
  tab === 'progress' ? (
    <ProgressTab data={data} />
  ) : tab === 'results' ? (
    <ResultsTab data={data} />
  ) : tab === 'performance' ? (
    <PerformanceTab data={data} />
  ) : tab === 'ai' ? (
    <AiTab data={data} />
  ) : (
    <OverviewTab data={data} />
  );

const ChildView: React.FC<{ tab: Tab; items: Child[] }> = ({ tab, items }) => {
  const L = useL();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [printing, setPrinting] = useState(false);
  const childId = items.find((c) => c.id === params.get('child'))?.id ?? items[0].id;
  const q = useQuery({ queryKey: ['parent-dashboard', childId], queryFn: () => getDashboard(childId) });

  const names: Record<Tab, string> = {
    overview: L('Overview', 'सारांश'),
    progress: L('Progress', 'प्रगति'),
    results: L('Results', 'परिणाम'),
    performance: L('Performance', 'प्रदर्शन'),
    ai: L('AI analysis', 'AI विश्लेषण'),
    settings: L('Settings', 'सेटिंग'),
  };
  const data = q.data;

  if (printing && data) {
    return (
      <div className="parent-print space-y-4">
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {L('Print or save as PDF', 'प्रिंट करें या PDF सहेजें')}
          </Button>
          <Button variant="outline" onClick={() => setPrinting(false)}>
            {L('Back to dashboard', 'डैशबोर्ड पर लौटें')}
          </Button>
        </div>
        <Panel>
          <h2 className="text-lg font-semibold text-ink">{data.child.name}</h2>
          <p className="text-sm text-muted">{new Date().toLocaleDateString()}</p>
          {data.child.sample && <p className="text-sm font-semibold text-warning">{L('Demo data', 'डेमो डेटा')}</p>}
        </Panel>
        <OverviewTab data={data} />
        <ResultsTab data={data} />
        <AiTab data={data} />
      </div>
    );
  }

  const meta = data
    ? [data.child.class ? `${L('Class', 'कक्षा')} ${data.child.class}` : null, data.child.track].filter(Boolean).join(' · ')
    : '';
  const switcher =
    items.length > 1 ? (
      <label className="flex w-full flex-col gap-1 text-xs font-medium text-muted sm:w-52">
        {L('Child', 'बच्चा')}
        <select
          aria-label={L('Child', 'बच्चा')}
          value={childId}
          onChange={(e) => {
            const next = new URLSearchParams(params);
            next.set('child', e.target.value);
            setParams(next);
          }}
          className={FIELD}
        >
          {items.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    ) : undefined;

  return (
    <div className="space-y-4">
      <ChildHeader
        name={data?.child.name ?? items.find((c) => c.id === childId)!.name}
        meta={meta}
        badge={data?.child.sample ? L('Demo data', 'डेमो डेटा') : undefined}
        note={L('You can see progress and results only. Your child’s notes, doubts and private chats stay private.', 'आप केवल प्रगति और परिणाम देख सकते हैं। बच्चे के नोट्स, डाउट और निजी चैट निजी रहते हैं।')}
        switcher={switcher}
      />
      <TabsBar
        label={L('Dashboard sections', 'डैशबोर्ड के भाग')}
        panelId="parent-panel"
        value={tab}
        tabs={TABS.map((id) => ({ id, label: names[id] }))}
        onSelect={(id, viaKeyboard) => navigate({ pathname: tabPath(id), search: params.toString() }, { replace: viaKeyboard })}
      />
      {(tab === 'overview' || tab === 'results' || tab === 'ai') && data && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setPrinting(true)}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {L('Download report', 'रिपोर्ट डाउनलोड करें')}
          </Button>
        </div>
      )}
      <div id="parent-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'settings' ? (
          <SettingsTab items={items} />
        ) : q.isError ? (
          <ErrorState onRetry={() => q.refetch()} />
        ) : data ? (
          <Report key={childId} tab={tab} data={data} />
        ) : (
          <Skeleton className="h-72" />
        )}
      </div>
    </div>
  );
};

const Body: React.FC<{ tab: Tab }> = ({ tab }) => {
  const L = useL();
  const { data: user } = useSessionUser();
  const children = useQuery({ queryKey: ['parent-children'], queryFn: getChildren, enabled: user?.role === 'parent' });
  if (children.isError) return <ErrorState onRetry={() => children.refetch()} />;
  if (!children.data) return <Loading />;
  if (!children.data.length) {
    return (
      <div className="max-w-xl space-y-4">
        <EmptyState title={L('Link your child', 'अपने बच्चे को जोड़ें')} body={L('Enter the code from your child’s account to see their progress.', 'प्रगति देखने के लिए बच्चे के खाते का कोड डालें।')} />
        <Panel>
          <LinkChildForm />
        </Panel>
      </div>
    );
  }
  return <ChildView tab={tab} items={children.data} />;
};

export const ParentPage: React.FC = () => {
  const L = useL();
  const { t } = useT();
  const { data: user } = useSessionUser();
  const { pathname, search } = useLocation();
  const section = pathname.split('/')[2] ?? '';
  if (section in MOVED) return <Navigate to={{ pathname: MOVED[section] ? `/parent/${MOVED[section]}` : '/parent', search }} replace />;
  const tab = (TABS as readonly string[]).includes(section) ? (section as Tab) : 'overview';
  // Admins pass the route guard everywhere, but this data is for parents only. Others are refused by RolePage.
  if (user?.role === 'admin') return <StatusScreen code={403} role={t('common.role.parent')} />;
  return (
    <RolePage roles={['parent']} title={L('Parent dashboard', 'अभिभावक डैशबोर्ड')}>
      <Body tab={tab} />
    </RolePage>
  );
};
