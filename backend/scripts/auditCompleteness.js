// Dev-only completeness matrix (COMPLETENESS-REPORT.md): one row per old / new feature, one column per layer.
//   node scripts/auditCompleteness.js [--label before|after]
// Evidence is static and repeatable: file existence, the mounted route list (scripts/listRoutes.js, no DB
// connection), string references in the frontend API modules / pages / tests / seeds / docs, and the App.tsx route
// table. Cells: OK / PARTIAL / MISSING / n/a. Counts are written to audit/completeness-<label>.json.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BE = path.resolve(here, "..");
const FE = path.resolve(BE, "../frontend");
const DOCS = path.resolve(BE, "../_archive/docs");
const OUT_DIR = path.join(DOCS, "old-new-switch/audit");
const label = process.argv.includes("--label") ? process.argv[process.argv.indexOf("--label") + 1] : "now";

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "");
const walk = (dir, re) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ["node_modules", "dist", "audit", ".local-mongo", "snapshots"].includes(e.name) ? [] : walk(p, re);
    return re.test(e.name) ? [p] : [];
  });
};
const corpus = (files) => files.map((f) => read(f)).join("\n");

const routes = execFileSync(process.execPath, [path.join(here, "listRoutes.js")], { cwd: BE, encoding: "utf8", env: { ...process.env, SERVER_AUTOSTART: "false" } })
  .split("\n")
  .map((l) => l.trim().split(/\s+/))
  .filter(([m]) => /^(GET|POST|PUT|PATCH|DELETE|ALL)$/.test(m))
  .map(([, p]) => p);
const feApi = corpus(walk(path.join(FE, "src/api"), /\.ts$/)) + corpus(walk(path.join(FE, "src"), /\.tsx$/));
const app = read(path.join(FE, "src/App.tsx"));
const known = read(path.join(FE, "src/routes/paths.ts")) + read(path.join(FE, "src/shared/constants.ts"));
const beTests = corpus(walk(path.join(BE, "tests"), /\.js$/));
const feTests = corpus([...walk(path.join(FE, "src"), /\.test\.tsx?$/), ...walk(path.join(FE, "e2e"), /\.ts$/), ...walk(path.join(FE, "server"), /\.test\.ts$/)]);
const seeds = corpus(walk(path.join(BE, "scripts"), /^seed.*\.js$/)) + read(path.join(BE, "scripts/devLocal.js"));
const docs = corpus(walk(DOCS, /\.md$/));
const learning = read(path.join(BE, "models/Learning.js"));

// Page route → source file (named lazy loaders, direct imports, POLICY_PAGES).
const loaders = Object.fromEntries([...app.matchAll(/const (\w+) = \(\) => import\('@\/([^']+)'\)/g)].map((m) => [m[1], m[2]]));
const comp = {};
for (const m of app.matchAll(/const (\w+) = named\((\w+|\(\) => import\('@\/([^']+)'\)), '(\w+)'\)/g)) comp[m[1]] = m[3] || loaders[m[2]];
for (const m of app.matchAll(/const (\w+) = lazy\(\(\) => import\('@\/([^']+)'\)/g)) comp[m[1]] = m[2];
for (const m of app.matchAll(/import \{([^}]+)\} from '@\/(pages\/[^']+)'/g)) for (const n of m[1].split(",")) comp[n.trim().split(" as ").pop()] = m[2];
for (const m of app.matchAll(/import (\w+) from '@\/(pages\/[^']+)'/g)) comp[m[1]] = m[2];
const pageFile = (p) => {
  const m = app.match(new RegExp(`path="${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*element=\\{<(\\w+)`));
  const rel = m && comp[m[1]];
  if (!rel) return null;
  for (const ext of [".tsx", ".ts", "/index.tsx"]) if (fs.existsSync(path.join(FE, "src", rel + ext))) return path.join(FE, "src", rel + ext);
  return null;
};
const hasPage = (p) => app.includes(`path="${p}"`) || (p.startsWith("/") && known.includes(`'${p}'`)) || /POLICY_PAGES/.test(app) && /policy|terms|gdpr|security|compliance|trademark|spam|ipr|refund|grievance|delivery/.test(p);

const cell = (ok, total) => (total === 0 ? "n/a" : ok === total ? "OK" : ok === 0 ? "MISSING" : "PARTIAL");
const modelOk = (n) => fs.existsSync(path.join(BE, "models", `${n}.js`)) || new RegExp(`export const ${n}\\b`).test(learning);
const fileOk = (rel) => fs.existsSync(path.join(BE, rel));
const routeOk = (prefix) => routes.some((r) => r === prefix || r.startsWith(`${prefix}/`) || r.startsWith(`${prefix}$`));

// [name, kind, models[], services[], controllers[], apiPrefixes[], pages[], seedNeedles[]]
const F = [
  ["Home / landing", "old", ["HomepageConfig"], ["services/courseService.js"], ["controllers/courseController.js"], ["/api/home"], ["/"], ["homepage"]],
  ["Courses catalogue (course → class → subject → chapter)", "old", ["Course", "Class", "Subject", "Chapter"], [], ["controllers/courseController.js"], ["/api/home"], ["/home/courses", "/home/courses/:courseSlug/:classSlug/:subjectSlug/:chapterSlug"], ["chapters"]],
  ["Video player + signed playback", "old", ["ShoSeriesEpisode", "MasterDetail"], [], ["controllers/videoController.js"], ["/api/videos", "/api/get-signed-cookies"], ["/app/watch/v/:videoId", "/videos"], ["shoseriesepisodes"]],
  ["Watch history / continue watching", "old", ["WatchDurationHistoryStudio", "WatchHistoryStudio"], [], ["controllers/watchHistoryController.js"], ["/api/watch-history"], ["/app/continue-watching"], ["watchdurationhistorystudios", "Watch"]],
  ["Login: mobile OTP, admission no. + password, Google", "old", ["User", "Otp", "UserDevice"], [], ["controllers/authController.js"], ["/api/auth"], ["/login", "/auth/callback"], ["users"]],
  ["Multi-profile + PIN", "old", ["Profile", "DefaultAvatar"], [], ["controllers/multiProfileController.js"], ["/api/multi-profile", "/api/profile"], ["/profiles"], ["profiles"]],
  ["Profile, settings, change password, account delete", "old", ["User"], ["services/accountService.js"], ["controllers/profileController.js", "controllers/adminListController.js"], ["/api/user", "/api/auth"], ["/profile", "/settings", "/change-password", "/account-delete"], []],
  ["Subscription, payments, coupons", "old", ["Subscription", "Payment", "PaymentOrder", "Coupons", "UserCoupon"], [], ["controllers/subscriptionController.js"], ["/api/subscriptions", "/api/create-order", "/api/verify-payment", "/api/coupons"], ["/subscription", "/payment", "/payment-status"], ["subscriptions"]],
  ["Exam family (exam, question, result, review)", "old", ["ExamResult"], [], ["controllers/examController.js"], ["/api/exam"], ["/exam", "/exam/:step"], ["exam"]],
  ["Assessment (landing, setup, practice, report + AI stream)", "old", ["Assessment"], [], [], ["/api/assessment", "/api/questions", "/api/report"], ["/landing", "/setup", "/practice", "/report/:id"], ["assessments"]],
  ["School admin (dashboard, reports, teachers, OTT usage)", "old", ["TeacherAssignment"], [], ["controllers/schoolAdminController.js"], ["/api/school-admin", "/api/v1/reports"], ["/school-admin", "/school-admin/reports"], ["school"]],
  ["Admin (sign-in, dashboard)", "old", ["User"], [], [], ["/api/user", "/api/leads", "/api/coupons", "/api/doubts"], ["/admin/sign-in", "/admin/dashboard"], ["admin"]],
  ["Teacher and parent links (old /api/teacher, /api/parent, /api/student)", "old", ["StudentLink", "StudentLinkCode", "TeacherAssignment"], [], ["controllers/teacherController.js", "controllers/parentController.js"], ["/api/teacher", "/api/parent", "/api/student"], [], ["student_links", "StudentLink"]],
  ["Blog list + post", "old", [], [], [], [], ["/blog", "/blog/:slug"], []],
  ["FAQ + user guides", "old", [], [], [], [], ["/faq"], []],
  ["About, contact, enterprise contact, leads, email", "old", ["Lead", "EmailNotification"], [], ["controllers/leadController.js"], ["/api/leads", "/api/send-enterprise-email", "/api/send-email"], ["/about", "/contact", "/about-us", "/contact-us", "/enterprise-contact"], ["leads"]],
  ["Policy pages (11)", "old", [], [], [], [], ["/privacy-policy", "/terms-of-service", "/refund-and-cancellation-policy"], []],
  ["Landers: e-learning, study-online (+ thanks)", "old", ["Lead"], [], [], ["/api/leads"], ["/e-learning", "/study-online", "/e-learning/thanks"], []],
  ["Community", "old", [], [], [], [], ["/app/community"], []],
  ["Topic + learning path", "old", ["TopicMastery"], [], [], ["/api/weak-topics"], ["/app/topic/:topicId", "/app/learning-path"], []],
  ["Ratings", "old", ["Rating"], [], ["controllers/ratingController.js"], ["/api/ratings"], [], ["ratings", "Rating"]],
  ["Suggestions", "old", [], [], ["controllers/suggestionController.js"], ["/api/suggestions"], [], []],
  ["Sitemap", "old", [], [], ["controllers/sitemapController.js"], ["/sitemap.xml"], [], []],
  ["F1 Progress + resume", "new", ["Progress", "ChapterProgress"], ["services/studentProgress.service.js"], [], ["/api/progress"], ["/app/continue-watching"], ["progress"]],
  ["F2 Streaks, goals, badges", "new", ["LearnerStat", "Badge", "UserBadge"], ["services/gamificationService.js"], ["controllers/gamificationController.js"], ["/api/gamification"], ["/my-learning/badges"], ["learner_stats", "badges"]],
  ["F3 Reminders", "new", ["ReminderPreference", "ReminderLog"], [], [], ["/api/reminders"], ["/settings"], ["reminder"]],
  ["F4 Quick checks", "new", ["QuickCheck", "Attempt"], [], [], ["/api/quick-checks"], ["/app/watch/v/:videoId"], ["QuickCheck", "quickchecks"]],
  ["F5 Flashcards / revise", "new", ["Flashcard"], [], [], ["/api/flashcards"], ["/app/revise"], ["flashcard"]],
  ["F6 Timestamped notes", "new", ["VideoNote"], [], [], ["/api/notes"], ["/app/notes", "/my-learning/list"], ["videonotes"]],
  ["F7 Bookmarks / My List", "new", ["LearnerBookmark", "Bookmark"], [], [], ["/api/bookmarks"], ["/app/saved", "/my-learning/list"], ["bookmark"]],
  ["F8 Doubts", "new", ["Doubt"], [], [], ["/api/doubts"], ["/app/doubts"], ["Doubt"]],
  ["F9 Study groups, duels, leaderboard", "new", ["StudyGroup", "FriendChallenge", "LeaderboardOptIn"], ["services/socialService.js"], [], ["/api/groups", "/api/duels", "/api/leaderboard"], ["/app/social", "/my-learning/groups"], ["studygroups"]],
  ["F10 Ratings + teacher compare", "new", ["TeacherReview", "Rating"], [], [], ["/api/ratings"], ["/teacher/:tab"], ["Rating"]],
  ["F11 Weak topics", "new", ["TopicMastery"], ["services/weakTopicService.js"], [], ["/api/weak-topics"], ["/reports"], ["topic_mastery"]],
  ["F12 AI tutor", "new", ["AIConversation", "AiUsage"], [], [], ["/api/ai/tutor"], ["/app/watch/v/:videoId"], []],
  ["F13 Planner (learning path) + My Learning planner", "new", ["StudyPlan", "LearnerStudyPlan"], ["services/planner/plannerService.js"], [], ["/api/planner"], ["/app/learning-path", "/my-learning/planner"], ["learner_study_plans", "createPlan"]],
  ["F14 Parent + school reports", "new", ["WeeklyDigest", "ParentPreference", "DigestReport"], ["services/parentDashboardService.js"], [], ["/api/parent/v2", "/api/v1/reports"], ["/parent", "/school-admin/reports"], ["parent"]],
  ["F15 Chapter notes PDF + playback", "new", ["ChapterNote"], [], [], ["/api/chapter-notes"], ["/teacher/:tab"], ["chapter-notes", "ChapterNote"]],
  ["F16 Search + command palette", "new", [], ["services/searchService.js"], [], ["/api/search"], ["/app/search"], []],
  ["F17 Live sessions", "new", ["LiveSession", "LiveRegistration"], ["services/liveService.js"], [], ["/api/live"], ["/app/live", "/my-learning/live"], ["livesessions", "LiveSession"]],
  ["AI doubt solver + support bot", "new", ["AiUsage"], [], [], ["/api/ai"], ["/doubt-solver", "/doubt-solver/:shareSlug"], []],
  ["Parent dashboard (tabs + settings)", "hub", ["ParentPreference", "ParentAiSummary"], ["services/parentDashboardService.js"], [], ["/api/parent/children", "/api/parent/preferences"], ["/parent", "/parent/*"], ["seedParentDemo", "PARENT_DEMO"]],
  ["Teacher dashboard (overview, student, doubts, checks, live, resources, feedback)", "hub", ["TeacherAssignment", "TeacherResource", "TeacherAiSummary"], [], [], ["/api/teacher", "/api/chapter-notes"], ["/teacher", "/teacher/:tab", "/teacher/students/:studentId"], ["seedTeacherDemo"]],
  ["Parent v2 + Teacher v2 APIs (backend-only by design, PARENT-TEACHER-API.md)", "hub", ["TeacherAssignment", "ParentPreference"], ["services/parentDashboardService.js"], [], ["/api/parent/v2", "/api/teacher/v2"], [], ["seedTeacherDemo"]],
  ["My Learning: Progress + My List", "hub", ["LearnerStat", "VideoNote"], ["services/myLearning/overviewService.js", "services/myLearning/listService.js"], ["controllers/myLearningController.js"], ["/api/my-learning"], ["/my-learning", "/my-learning/list"], ["seedMyLearning"]],
  ["My Learning: Study planner", "hub", ["LearnerStudyPlan"], ["services/planner/plannerService.js", "services/planner/planEngine.js"], ["controllers/learnerPlannerController.js"], ["/api/planner/plans", "/api/planner/options"], ["/my-learning/planner", "/my-learning/planner/new", "/my-learning/planner/:id"], ["createPlan"]],
  ["My Learning: Badges, Groups, Live, Reports", "hub", ["Badge", "GroupReport", "LiveSession"], ["services/myLearning/badgeService.js", "services/myLearning/groupsService.js", "services/myLearning/liveService.js", "services/myLearning/reportsService.js"], ["controllers/myLearningController.js"], ["/api/my-learning/badges", "/api/my-learning/groups", "/api/my-learning/live", "/api/my-learning/reports"], ["/my-learning/badges", "/my-learning/groups", "/my-learning/live", "/reports"], ["livesessions", "studygroups"]],
  ["Notifications bell", "hub", ["Notification"], [], [], ["/api/notifications"], [], ["notifications"]],
  ["Header: streak chip, theme toggle, language switch", "hub", [], [], [], ["/api/gamification"], [], []],
];

const EXTRA = {
  "Courses catalogue (course → class → subject → chapter)": ["pages/app/CoursesExplorerPage.tsx", "pages/ChapterPage.tsx"],
  "Teacher dashboard (overview, student, doubts, checks, live, resources, feedback)": ["pages/teacher/Overview.tsx", "pages/teacher/Student.tsx", "pages/teacher/Doubts.tsx", "pages/teacher/Checks.tsx", "pages/teacher/Live.tsx", "pages/teacher/Resources.tsx", "pages/teacher/Feedback.tsx", "pages/teacher/shared.tsx"],
  "F10 Ratings + teacher compare": ["pages/teacher/Feedback.tsx", "pages/teacher/shared.tsx"],
  "F15 Chapter notes PDF + playback": ["pages/teacher/Resources.tsx", "pages/teacher/shared.tsx"],
  "Parent dashboard (tabs + settings)": ["pages/parent/tabs.tsx", "pages/parent/SettingsTab.tsx"],
  "Notifications bell": ["layouts/AppHeader.tsx"],
  "Header: streak chip, theme toggle, language switch": ["layouts/AppHeader.tsx", "components/ui/ThemeToggle.tsx", "components/ui/LanguageSwitcher.tsx"],
};
const STATE_RE = { loading: /Skeleton|isLoading|isPending|aria-busy/, empty: /EmptyState/, error: /ErrorState|isError/, denied: /RoleGuard|StatusScreen|403|404|NotFound|notFound/ };
const rows = F.map(([name, kind, models, services, controllers, prefixes, pages, seedNeedles]) => {
  const files = [...new Set([...pages.map(pageFile), ...(EXTRA[name] ?? []).map((r) => path.join(FE, "src", r))].filter((f) => f && fs.existsSync(f)))];
  const src = corpus(files);
  const states = files.length ? Object.values(STATE_RE).filter((re) => re.test(src)).length : 0;
  // A page path counts when a test names it literally or its static part before the first :param (template URLs).
  const staticPart = (p) => p.split("/:")[0];
  const testHit =
    prefixes.some((p) => beTests.includes(p)) ||
    pages.some((p) => [p, staticPart(p) + (p.includes("/:") ? "/" : "")].some((q) => feTests.includes(`'${q}`) || feTests.includes(`"${q}`) || feTests.includes(`\`${q}`)));
  const docHit = prefixes.some((p) => docs.includes(p)) || pages.some((p) => docs.includes(p));
  return {
    name,
    kind,
    model: cell(models.filter(modelOk).length, models.length),
    service: cell(services.filter(fileOk).length, services.length),
    controller: cell(controllers.filter(fileOk).length, controllers.length),
    route: cell(prefixes.filter(routeOk).length, prefixes.length),
    feApi: cell(prefixes.filter((p) => feApi.includes(p)).length, prefixes.filter((p) => p !== "/sitemap.xml").length),
    page: cell(pages.filter(hasPage).length, pages.length),
    uiStates: pages.length || EXTRA[name] ? (files.length ? (states === 4 ? "OK" : states === 0 ? "MISSING" : `PARTIAL (${states}/4)`) : "MISSING") : "n/a",
    i18n: pages.length || EXTRA[name] ? (files.length && /\bt\(|useT\(|useMl\(|useL\(|useLang\(|s\.language/.test(src) ? "OK" : "MISSING") : "n/a",
    tests: testHit ? "OK" : "MISSING",
    seed: seedNeedles.length ? (seedNeedles.some((n) => seeds.includes(n)) ? "OK" : "MISSING") : "n/a",
    docs: docHit ? "OK" : "MISSING",
    files: files.map((f) => path.relative(FE, f).replace(/\\/g, "/")),
  };
});
// Cells re-verified by reading the files (audit spot-check 2026-12-14) where the static evidence is misleading.
const OVERRIDES = {
  "Landers: e-learning, study-online (+ thanks)": { tests: "PARTIAL", uiStates: "OK" }, // only the lead API is tested; form has sending/done/error
  "Home / landing": { uiStates: "OK", seed: "n/a" }, // loading + error + empty tracks; HomepageConfig auto-created by courseController
  // uiStates read by hand: the missing families do not apply (no list = no empty state; public page = no denied state) or
  // are handled by a shared component (DataTable renders EmptyState; RolePage / MyLearningLayout guard roles).
  "Courses catalogue (course → class → subject → chapter)": { uiStates: "OK" },
  "Login: mobile OTP, admission no. + password, Google": { uiStates: "OK" },
  "Multi-profile + PIN": { uiStates: "OK" },
  "Profile, settings, change password, account delete": { uiStates: "OK" },
  "Subscription, payments, coupons": { uiStates: "OK" },
  "Exam family (exam, question, result, review)": { uiStates: "OK" },
  "Assessment (landing, setup, practice, report + AI stream)": { uiStates: "OK" },
  "School admin (dashboard, reports, teachers, OTT usage)": { uiStates: "OK" },
  "FAQ + user guides": { uiStates: "n/a" }, // static content
  "Policy pages (11)": { uiStates: "n/a" }, // static content
  "F3 Reminders": { uiStates: "OK" },
  "F11 Weak topics": { uiStates: "OK" },
  "AI doubt solver + support bot": { uiStates: "OK" }, // loading + error; no list
  "My Learning: Progress + My List": { uiStates: "OK" },
  "Notifications bell": { uiStates: "OK" }, // loading / error+retry / empty added in the spot-check
  "Header: streak chip, theme toggle, language switch": { uiStates: "n/a" },
  "Community": { tests: "OK" }, // src/routes/frame.test.tsx renders every KNOWN_PATTERNS route (incl. /app/community); its doubts + leaderboard APIs have integration tests
  "About, contact, enterprise contact, leads, email": { uiStates: "OK", seed: "n/a" }, // leads are external submissions, not demo data
};
for (const r of rows) Object.assign(r, OVERRIDES[r.name] ?? {});
const COLS = ["model", "service", "controller", "route", "feApi", "page", "uiStates", "i18n", "tests", "seed", "docs"];
const tally = { OK: 0, PARTIAL: 0, MISSING: 0, "n/a": 0 };
for (const r of rows) for (const c of COLS) tally[r[c].startsWith("PARTIAL") ? "PARTIAL" : r[c]] += 1;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, `completeness-${label}.json`), JSON.stringify({ tally, rows }, null, 1));
const md = [
  `| feature | kind | ${COLS.join(" | ")} |`,
  `|---|---|${COLS.map(() => "---").join("|")}|`,
  ...rows.map((r) => `| ${r.name} | ${r.kind} | ${COLS.map((c) => r[c]).join(" | ")} |`),
];
fs.writeFileSync(path.join(OUT_DIR, `completeness-${label}.md`), md.join("\n") + "\n");
console.log(`features ${rows.length}; cells`, JSON.stringify(tally));
