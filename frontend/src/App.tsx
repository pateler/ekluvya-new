/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { LEGACY_REDIRECTS, withSearch } from '@/shared/constants';
import { AppFrame } from '@/layouts/AppFrame';
import type { SsrPayload } from '@/types/ssr';
import { HomePage } from '@/pages/HomePage';
import { ForParentsPage, ForSchoolsPage } from '@/pages/AudiencePages';
import { BlogPage } from '@/pages/BlogPages';
import {
  AboutPage,
  ContactPage,
  FaqPage,
  PolicyPage,
} from '@/pages/StaticPages';
import { LoginPage } from '@/pages/auth/AuthFlow';
import { DoubtSolverPage } from '@/pages/DoubtSolverPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LanderPage, POLICY_PAGES, VideosPage } from '@/pages/MarketingExtras';
import { CLIENT_REDIRECTS } from '@/routes/paths';
import { useThemeStore } from '@/theme/theme';

const named = <K extends string>(
  loader: () => Promise<Record<K, React.ComponentType<any>>>,
  name: K,
) => lazy(() => loader().then((m) => ({ default: m[name] })));

const DesignSystemPage = named(() => import('@/pages/DesignSystemPage'), 'DesignSystemPage');
const LearnerHomePage = named(() => import('@/pages/app/LearnerHomePage'), 'LearnerHomePage');
const CoursesExplorerPage = named(
  () => import('@/pages/app/CoursesExplorerPage'),
  'CoursesExplorerPage',
);
const WatchPage = named(() => import('@/pages/app/WatchPage'), 'WatchPage');
const hub = () => import('@/pages/app/LearnerHubPages');
const SavedPage = named(hub, 'SavedPage');
const NotesPage = named(hub, 'NotesPage');
const DoubtsPage = named(hub, 'DoubtsPage');
const LivePage = named(hub, 'LivePage');
const SocialPage = named(hub, 'SocialPage');
const RevisePage = named(hub, 'RevisePage');
const SearchPage = named(hub, 'SearchPage');
const TestsPage = named(hub, 'TestsPage');
const ReportsPage = named(hub, 'ReportsPage');
const CommunityPage = named(hub, 'CommunityPage');
const LearningPathPage = named(hub, 'LearningPathPage');
const TopicPage = named(hub, 'TopicPage');
const ContinueWatchingPage = named(hub, 'ContinueWatchingPage');
const AppNotFound = named(hub, 'AppNotFound');
// My Learning: authenticated lazy chunks per section (progress + list, planner, badges/groups/live, reports).
const myLearning = () => import('@/pages/my-learning/ProgressPages');
const MlProgressPage = named(myLearning, 'ProgressPage');
const MlListPage = named(myLearning, 'MyListPage');
const planner = () => import('@/pages/my-learning/PlannerPages');
const MlPlannerListPage = named(planner, 'PlannerListPage');
const MlPlannerWizardPage = named(planner, 'PlannerWizardPage');
const MlPlanViewPage = named(planner, 'PlanViewPage');
const community = () => import('@/pages/my-learning/CommunityPages');
const MlBadgesPage = named(community, 'BadgesPage');
const MlGroupsPage = named(community, 'GroupsPage');
const MlGroupDetailPage = named(community, 'GroupDetailPage');
const MlLivePage = named(community, 'LivePage');
const MlReportsPage = named(() => import('@/pages/my-learning/ReportsPage'), 'MlReportsPage');
const ExamPage = named(() => import('@/pages/app/ExamPage'), 'ExamPage');
const authFlow = () => import('@/pages/auth/AuthFlow');
const ProfilesPage = named(authFlow, 'ProfilePickerPage');
const DeviceLimitPage = named(authFlow, 'DeviceLimitPage');
const AuthCallbackPage = named(authFlow, 'AuthCallbackPage');
const misc = () => import('@/pages/account/MiscPages');
const DashboardRedirect = named(misc, 'DashboardRedirect');
const GuardianConsentPage = named(misc, 'GuardianConsentPage');
// Account & billing: one lazy chunk per screen, none in the public entry.
const ProfilePage = named(() => import('@/pages/account/ProfilePage'), 'ProfilePage');
const SettingsPage = named(() => import('@/pages/account/SettingsPage'), 'SettingsPage');
const ChangePasswordPage = named(() => import('@/pages/account/ChangePasswordPage'), 'ChangePasswordPage');
const AccountDeletePage = named(() => import('@/pages/account/AccountDeletePage'), 'AccountDeletePage');
const SubscriptionPage = named(() => import('@/pages/account/SubscriptionPage'), 'SubscriptionPage');
const PaymentPage = named(() => import('@/pages/account/PaymentPage'), 'PaymentPage');
const PaymentStatusPage = named(() => import('@/pages/account/PaymentStatusPage'), 'PaymentStatusPage');
const LandingPage = named(() => import('@/pages/assessment/LandingPage'), 'LandingPage');
const SetupPage = named(() => import('@/pages/assessment/SetupPage'), 'SetupPage');
const PracticePage = named(() => import('@/pages/assessment/PracticePage'), 'PracticePage');
const ReportPage = named(() => import('@/pages/assessment/ReportPage'), 'ReportPage');
const InvoicesPage = named(() => import('@/pages/account/InvoicesPage'), 'InvoicesPage');
const ParentPage = named(() => import('@/pages/parent/ParentPage'), 'ParentPage');
const TeacherPage = named(() => import('@/pages/teacher/TeacherPage'), 'TeacherPage');
const school = () => import('@/pages/roles/SchoolAdminPages');
const SchoolAdminDashboard = named(school, 'SchoolAdminDashboard');
const SchoolAdminReports = named(school, 'SchoolAdminReports');
const admin = () => import('@/pages/roles/AdminPages');
const AdminSignInPage = named(admin, 'AdminSignInPage');
const AdminConsolePage = named(admin, 'AdminConsolePage');

/** Old-site URL → new home, keeping the query string. */
const Redirect: React.FC<{ to: (p: Record<string, string | undefined>) => string }> = ({ to }) => {
  const params = useParams();
  const { search } = useLocation();
  return <Navigate to={withSearch(to(params), search)} replace />;
};

export interface AppProps {
  initialData?: Partial<SsrPayload>;
}

export const App: React.FC<AppProps> = ({ initialData }) => {
  // Theme: index.html already painted the right theme; this syncs the store and follows OS changes.
  useEffect(() => useThemeStore.getState().hydrate(), []);

  return (
    <Suspense fallback={null}>
      <Routes>
        {/* Every route is a child of AppFrame (sidebar, header, footer). check:layout enforces it. */}
        <Route element={<AppFrame />}>
        {/* Learner app (AppShell) */}
        <Route path="/app" element={<LearnerHomePage />} />
        {/* Old-site Courses family (public browsing). /app/courses is the new-site alias. */}
        <Route path="/home/courses" element={<CoursesExplorerPage />} />
        <Route path="/home/courses/:courseSlug" element={<CoursesExplorerPage />} />
        <Route path="/home/courses/:courseSlug/:classSlug" element={<CoursesExplorerPage />} />
        <Route
          path="/home/courses/:courseSlug/:classSlug/:subjectSlug"
          element={<CoursesExplorerPage />}
        />
        <Route
          path="/home/courses/:courseSlug/:classSlug/:subjectSlug/:chapterSlug"
          element={<CoursesExplorerPage />}
        />
        <Route path="/app/watch/v/:videoId" element={<WatchPage />} />
        <Route path="/app/tests" element={<TestsPage />} />
        <Route path="/app/saved" element={<SavedPage />} />
        <Route path="/app/notes" element={<NotesPage />} />
        <Route path="/app/doubts" element={<DoubtsPage />} />
        <Route path="/app/live" element={<LivePage />} />
        <Route path="/app/social" element={<SocialPage />} />
        <Route path="/app/revise" element={<RevisePage />} />
        <Route path="/app/search" element={<SearchPage />} />
        {/* MIGRATION-NOTE: My Learning B7. /reports is the Reports home; /app/reports (old links, and the server 301 target
            for full loads of /reports) shows the same page. A single test's report stays on the old page at /app/reports/:id. */}
        <Route path="/reports" element={<MlReportsPage />} />
        <Route path="/app/reports" element={<MlReportsPage />} />
        <Route path="/app/reports/:id" element={<ReportsPage />} />
        <Route path="/app/community" element={<CommunityPage />} />
        <Route path="/app/learning-path" element={<LearningPathPage />} />
        <Route path="/app/topic/:topicId" element={<TopicPage />} />
        <Route path="/app/continue-watching" element={<ContinueWatchingPage />} />
        <Route path="/my-learning" element={<MlProgressPage />} />
        <Route path="/my-learning/list" element={<MlListPage />} />
        <Route path="/my-learning/planner" element={<MlPlannerListPage />} />
        <Route path="/my-learning/planner/new" element={<MlPlannerWizardPage />} />
        <Route path="/my-learning/planner/:id" element={<MlPlanViewPage />} />
        <Route path="/my-learning/planner/:id/edit" element={<MlPlannerWizardPage />} />
        <Route path="/my-learning/badges" element={<MlBadgesPage />} />
        <Route path="/my-learning/groups" element={<MlGroupsPage />} />
        <Route path="/my-learning/groups/:id" element={<MlGroupDetailPage />} />
        <Route path="/my-learning/live" element={<MlLivePage />} />
        <Route path="/exam" element={<ExamPage />} />
        <Route path="/exam/:step" element={<ExamPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/account-delete" element={<AccountDeletePage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/report/:id" element={<ReportPage />} />
        <Route path="/app/*" element={<AppNotFound />} />

        {/* Account (any signed-in role) */}
        <Route path="/dashboard" element={<DashboardRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/profiles" element={<ProfilesPage />} />
        <Route path="/subscription" element={<SubscriptionPage />} />
        <Route path="/payment" element={<PaymentPage />} />
        <Route path="/payment-status" element={<PaymentStatusPage />} />
        <Route path="/device-limit" element={<DeviceLimitPage />} />
        <Route path="/consent" element={<GuardianConsentPage />} />

        {/* Role consoles */}
        <Route path="/parent" element={<ParentPage />} />
        <Route path="/parent/*" element={<ParentPage />} />
        <Route path="/teacher" element={<TeacherPage />} />
        <Route path="/teacher/:tab" element={<TeacherPage />} />
        <Route path="/teacher/students/:studentId" element={<TeacherPage />} />
        <Route path="/school-admin" element={<SchoolAdminDashboard />} />
        <Route path="/school-admin/reports" element={<SchoolAdminReports />} />
        <Route path="/admin/sign-in" element={<AdminSignInPage />} />
        <Route path="/admin/dashboard" element={<AdminConsolePage />} />
        <Route path="/admin/dashboard/:tab" element={<AdminConsolePage />} />

        {/* Old-site URLs (server 301s cover LEGACY_REDIRECTS on full loads; these cover in-app navigation) */}
        {Object.entries(LEGACY_REDIRECTS).map(([from, to]) => (
          <Route key={from} path={from} element={<Navigate to={to} replace />} />
        ))}
        {CLIENT_REDIRECTS.map((r) => (
          <Route key={r.from} path={r.from} element={<Redirect to={r.to} />} />
        ))}

        {/* Public & marketing SSR routes */}
          <Route path="/" element={<HomePage initialData={initialData} />} />
          {/* MIGRATION-NOTE (audit 2026-12-14): /classes, /exams, /courses/:slug, /subjects, /faculty, /results, /paywall,
              /app/planner, /app/practice, /app/watch/:courseSlug and /admin/{funnel,cms} were built on the dropped /api/v1
              backend; they now redirect (src/shared/constants.ts) and the pages are in _archive/dropped/frontend/. */}
          <Route path="/for-parents" element={<ForParentsPage />} />
          <Route path="/for-schools" element={<ForSchoolsPage />} />
          <Route path="/partner-with-us" element={<ForSchoolsPage />} />
          <Route path="/blog" element={<BlogPage initialData={initialData} />} />
          <Route path="/blog/:slug" element={<BlogPage initialData={initialData} />} />
          <Route path="/doubt-solver" element={<DoubtSolverPage />} />
          <Route path="/doubt-solver/:shareSlug" element={<DoubtSolverPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/videos" element={<VideosPage />} />
          <Route path="/e-learning" element={<LanderPage variant="e-learning" />} />
          <Route
            path="/e-learning/thanks"
            element={<LanderPage variant="e-learning" thanks />}
          />
          <Route path="/study-online" element={<LanderPage variant="study-online" />} />
          <Route
            path="/study-online/thanks"
            element={<LanderPage variant="study-online" thanks />}
          />
          {POLICY_PAGES.map((p) => (
            <Route
              key={p.slug}
              path={`/${p.slug}`}
              element={<PolicyPage title={p.title} slug={p.slug} summary={p.summary} />}
            />
          ))}
          {/* Component showcase: dev builds only (no production route, so it 404s and stays out of the sitemap). */}
          {import.meta.env.DEV && (
            <Route path="/design-system" element={<DesignSystemPage />} />
          )}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
};
