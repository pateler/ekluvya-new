# Ekluvya backend

The single API for the Ekluvya web app. It serves:
- the old site's routes (`/api/*`, Bearer tokens);
- the new site's routes (`/api/v1/*`, HttpOnly cookie session);
- the 17 new learning features (progress, streaks, reminders, quick checks, flashcards, notes, bookmarks, doubts, study groups, ratings, weak topics, AI tutor, planner, parent digest, school analytics, search, live classes);
- payments (Razorpay), SEO files and the SSR page data for the frontend.

Plain ESM JavaScript on Express 5 and Mongoose 9.

## Requirements
- Node.js **26.15.0** (current Active LTS; see `.nvmrc`). With nvm-windows: `nvm install 26.15.0 && nvm use 26.15.0`.
- MongoDB on localhost. You can use your own `mongod` (set `MONGO_URI` in `.env`), or the throwaway one bundled for development: `npm run db:local` runs a mongod on 127.0.0.1:27018 with its data in `.local-mongo/`.

## Run it
```bash
npm install
npm run dev:env      # once: writes .env with random dev secrets, mock providers, MONGO_URI=127.0.0.1:27018
npm run db:local     # in a second terminal, unless MONGO_URI points at your own mongod
npm run seed:dev     # optional: demo users + catalogue (local databases only; prints the DB name first)
npm start            # http://localhost:5000  ·  GET /api/health  ·  GET /api/ready (checks the DB)
```
Demo sign-in (OTP; in mock SMS mode the code is `123456`):

| Phone | Role |
|---|---|
| 9000000001 | student |
| 9000000002 | parent |
| 9000000003 | teacher |
| 9000000004 | school admin |
| 9000000005 | admin |

## Scripts
| Script | What it does |
|---|---|
| `npm start` | Production start (`node server.js`) |
| `npm run dev` | Restart on change (`node --watch server.js`) |
| `npm run lint` | ESLint (flat config) |
| `npm test` | Unit tests (`node:test`) |
| `npm run test:integration` | API tests with supertest on mongodb-memory-server (no local Mongo needed) |
| `npm run seed:dev` | Demo users, IIT JEE Foundation → Class 8 → Maths → "Mathematical Tools" with Ekluvya / AhaGuru / Tutorix, plans, site stats. Refuses non-local databases. |
| `npm run migrate:legacy` | Dry run: what the new collections need from the old data, plus missing indexes. `-- --commit` copies, `-- --indexes` builds indexes. |
| `npm run dev:env` | Writes `.env` for local development (key names printed, never values) |
| `npm run db:probe` | Read-only: database name, collection counts, expected field names (no values) |
| `npm run indexes:plan` / `indexes:apply` | Print / apply (with typed confirmation) indexes for the new feature collections only |
| `npm run db:local` | Throwaway local mongod on :27018 |
| `npm run routes` | Lists every route and diffs it against the handoff tables |
| `npm run check:contract` | Dev only. Reads `FRONTEND_DIR` (default `../frontend`) `src/api/{parent,teacher,roles}.ts` as text and checks that every parent/teacher call is mounted. Exits 1 with the mismatches. |
| `node scripts/portalProbe.js` | Read-only. Prints how the configured database stores users, roles, links, results and ratings: counts and field names only, never values. |

## Environment
`.env.example` lists every variable with comments, grouped by area. The ones you need first:

| Variable | Purpose |
|---|---|
| `PORT` | API port (default 5000; the frontend proxies to `http://localhost:5000`) |
| `MONGO_URI` | MongoDB connection string. Seeds and migrations refuse anything that is not on localhost. |
| `JWT_SECRET`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SESSION_SECRET` | Token and session secrets (unique random values in production) |
| `ALLOWED_ORIGINS` | Comma-separated browser origins for CORS and the cookie CSRF check. Include the frontend origin. |
| `SERVE_V1_SEO` | `true`: serve the new site's `robots.txt` / `sitemap.xml` (the frontend proxies both here) |
| `PROVIDERS_MODE` | `mock` (default outside production) or `live`. Production is always live. Per-provider: `SMS_MODE`, `EMAIL_MODE`, `PAYMENT_MODE`, `AI_MODE`, `CRM_MODE`. |
| `STORAGE_MODE` | `s3` or `local` (local disk under `uploads/`, `uploads-private/`) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payments (live mode) |
| `CLOUDFRONT_PRIVATE_KEY_PATH` | Path to the mounted CloudFront signing key (never commit a key file) |

In mock mode, `lib/networkGuard.js` blocks every outbound call except loopback, so a development machine cannot reach SMS, email, payment, CRM or AI providers by accident.

### Running against a shared (staging) database
`backend/.env` may point at the old site's staging cluster, which holds real users. The code enforces:

| Variable | Rule |
|---|---|
| `DB_NAME` | The database to use when `MONGO_URI` names none (staging: `ekluvya-stg-db`). The boot banner prints the name, never the URI. |
| `DEPLOY_ENV` | Only `production` makes this a production deploy. Anything else means every provider is mocked, workers are off, and no index is built. |
| `PROVIDERS_MODE`, `*_MODE` | Live only with `DEPLOY_ENV=production` **and** an explicit `live`. A `rzp_live` key outside production is forced to mock. |
| `WORKERS_ENABLED` | Subscription mails, reminders and digests start only with `true` **and** `DEPLOY_ENV=production`. |
| `DB_AUTO_INDEX` | Honoured only for a local (loopback) database. Shared databases get indexes only via `npm run indexes:plan` (prints) / `npm run indexes:apply` (asks for the DB name). Only new feature collections; old collections are never touched. |
| `E2E_TEST_USERS` | The only phones/emails that may use the fixed test OTP (`111100` old, `123456` v1); never in production. Empty means nobody. |

- Never run `npm run seed:dev`, `migrate:legacy -- --commit/--indexes` or `purgeDeletedAccounts` against a shared database (the seed refuses non-local hosts).
- `npm run db:probe` is read-only: collection counts and field names, no values.
- Tests always use an in-memory database: `tests/setupGuard.js` refuses a non-local `MONGO_URI` and never loads `.env`.
- Video playback needs `CLOUDFRONT_PRIVATE_KEY_PATH` (the CloudFront signing key file), and the CDN host in `NETWORK_ALLOWLIST` while mocks are on.

## How it talks to the frontend
- The browser only ever talks to the frontend host (`http://localhost:5173`). The host streams `/api/*` here unchanged: method, path, cookies, raw body (webhook HMACs depend on it) and every `Set-Cookie`. It also sets `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`, and this app trusts one proxy hop.
- Auth: old-site Bearer tokens and the new `ek_access` / `ek_refresh` cookies are both accepted on every logged-in route. Refresh tokens rotate; a reused one revokes the session. Cookie-authenticated writes must come from an allowed `Origin` (CSRF check).
- Server-side rendering asks `GET /api/v1/public/ssr-payload?path=/…` for page data.

## Route policy
- **Old routes for existing functionality.** Every `/api/*` mount of the old backend, with unchanged paths, request fields and response shapes. That includes the old `/api/v1/reports`.
- **New routes only for new features:** F1–F17 (`/api/progress`, `/api/gamification`, `/api/reminders`, `/api/quick-checks`, `/api/flashcards`, `/api/notes`, `/api/bookmarks`, `/api/doubts`, `/api/groups`, `/api/duels`, `/api/leaderboard`, `/api/ratings` extensions, `/api/weak-topics`, `/api/ai/tutor`, `/api/planner`, `/api/chapter-notes`, `/api/search`, `/api/live`), the parent/teacher/school-admin feature endpoints, and the public AI features `POST /api/ai/doubt-solver`, `GET /api/ai/doubt-solver/shared/:slug` and `POST /api/ai/support/chat`.
- **The new-site `/api/v1` layer was removed** (public catalogue / SSR data, v1 OTP auth, trial and billing, CMS, funnel, referrals, analytics, v1 learner and community, v1 AI duplicates). It is kept in `_archive/dropped/backend/`. Collections are untouched.
- **Auth:** the old login (`/api/auth/*`, Bearer token) is the primary login. Feature routes accept it through `middleware/anyAuth.js`, which also still accepts an `ek_access` cookie session if one exists. Role checks use the old roles (`role` / `roles_user`, `lib/roles.js`).

## Parent and teacher API
The contract is `_archive/docs/old-new-switch/PARENT-TEACHER-API.md`. It is the single source of truth for routes, inputs, response fields, errors, limits and the privacy allow-list.

| Layer | Mount | Auth | Notes |
|---|---|---|---|
| Old routes | `/api/parent` (links, children, digest), `/api/teacher` (summary, classes, students, progress-heatmap) | `protect` + role | Unchanged. |
| Dashboard (in use by the frontend) | `/api/parent/children/:id/{dashboard,ai-summary,consent}`, `/api/parent/preferences`, `/api/teacher/{overview,class-summary,students/:id/*,content,doubts,quick-checks,live,notes,feedback}` | `protect` + role + link/assignment | Shapes = `frontend/src/api/{parent,teacher}.ts`. Each route has per-user limits, a deny-by-default allow-list (`middleware/allowResponse.js`) and an AccessAudit row on reads of a child, a student or an AI summary. |
| v2 (complete brief) | `/api/parent/v2/*`, `/api/teacher/v2/*` | `anyAuth` (Bearer or cookie) + `requireParentOfChild` / `requireTeacherOfClass` / `requireTeacherOfStudent` | Every list is paginated (limit ≤ 100). Includes CSV export, digests and AI summaries, resources (S3 / local / mock storage) and feedback. |
| Inbox | `/api/notifications` | `anyAuth` | Own rows only. Expire after 90 days. |
| Admin | `POST /api/admin/digests/run?dryRun=true` | admin | Runs on a local database only. Refuses staging and production. |

- **Teacher assignment** (`TEACHER_ASSIGNMENT_MODE`): `both` is the default and uses the old `student_links` teacher rows plus the new `teacher_assignments`. `membership` uses only the old rows and `assignment` uses only the new ones.
- **Status rules** (`GET /api/teacher/v2/config/status-rules`):
  - Needs attention: average < 60 %, or inactive for 3 days or more, or under 30 minutes this week.
  - Excelling: average ≥ 85 % and active within 1 day.
  - Every threshold can be changed through env (see `.env.example`).
- **Cohort rule:** a class comparison needs at least 5 students. Below that it returns `{ available:false, reason:"cohort_too_small" }`.
- **Rate limits per user:** reads 120/min, writes 30/min, AI summary regeneration 6/hour (plus a 10-minute cooldown), CSV export 10/hour, link-by-code 5 per 10 minutes. Each can be lowered with `PORTAL_LIMIT_*`.
- **Digests:**
  - Texts come from the mock provider unless `DEPLOY_ENV=production` and the AI mode is live.
  - A generated text is checked against its payload (numbers, names, dates, the direction of a change, and section placement). It is regenerated once, then replaced by the deterministic template.
  - The weekly job (`jobs/weeklyDigestJob.js`) runs only with `WORKERS_ENABLED=true` and `DEPLOY_ENV=production`. It delivers once per digest and parent, and respects opt-outs and quiet hours.
- **Live reminders:** the reminder worker produces in-app `live_reminder` notifications `LIVE_REMINDER_LEAD_MIN` (default 30) minutes before a session. It runs only while workers are enabled.
- **Indexes:** `npm run indexes:plan` lists the new collections: `study_days`, `weekly_digests` (unique), `teacher_assignments`, `access_audits` (TTL 180 days), `inbox_notifications` (TTL 90 days), `digest_reports` and `teacher_resources`. Never run `indexes:apply` against staging, and keep `DB_AUTO_INDEX` off for remote databases.
- **dev:local sample data:** parent `9000000012` has two linked children, one of them Aarav K (Class 7). Teacher `9000000013` has Class 8 A (12 students) and Class 8 B (5 students), with doubts, quick checks, a live session, ratings, StudyDay rollups and cached digests and AI summaries. Every sample row is flagged (`is_sample` on users, `isSample` on the new collections), so the frontend shows the "Demo data" badge for those records only.

## Teacher and parent username login
Teachers and parents can sign in with a username and password that the platform admin creates. Students, school admins and admins cannot use it.
- `POST /api/auth/staff-login {username, password}` returns the old login shape (`token`, `refreshToken`, `deviceInfo`, `user`) plus `mustChangePassword`. The role is checked on the server. Every failure returns the same `Invalid username or password`, and an unknown username still costs one bcrypt compare.
- **Limits:** 10 attempts a minute per IP. Five failures in 15 minutes for one username and IP lock that pair for 15 minutes: the response is 429 with `Retry-After`. The lock is kept in memory, per process.
- **Password rules:** at least 10 characters, not the username, and not on the common-password list. Hashes use bcryptjs at cost 12.
- `POST /api/auth/staff-forgot {username}` always gives the same neutral answer. For a real account it opens one reset request, which the admin sees as "Reset requested".
- `POST /api/auth/staff-change-password` (signed in). A temporary password from the admin must be changed first: the frontend sends every page to `/change-password` until it is.
- **Admin, "Teacher and parent accounts" (`/admin/dashboard/staff`):** `GET|POST /api/admin/staff-accounts`, `POST /:id/reset-password` and `PUT /:id/disable`.
  - Creating a teacher writes a `teacher_assignments` row. Creating a parent writes parent `student_links`.
  - A generated password is returned once.
  - Every change is written to `staff_account_audits`.
  - A reset or disable ends the account's sessions.
- New fields on `users` (all additive): `passwordHash` (not selected by default), `mustChangePassword`, `passwordChangedAt`, `failedLoginCount`, `lockedUntil` and `isSample`. Usernames are unique, case-insensitively, and this is enforced in code. The matching index on `users` is printed by `indexes:plan` for owner review only, and `indexes:apply` never creates it.

## Demo logins (local only)
`npm run dev:local` creates two sample accounts in its in-memory database and prints them in its start-up banner. On the login page, choose **Parent / Teacher**:

| Role | Username | Password | Data |
|---|---|---|---|
| Teacher | `demo.teacher` | `Teach@Demo#2026` | Class 8 Section A (EKL-SAMPLE) with the 12 sample students |
| Parent | `demo.parent` | `Parent@Demo#2026` | Linked to the sample children Aarav K and Diya K |

- Both are flagged `isSample` and never need a password change.
- `scripts/seedStaffDemo.js` refuses to run unless the Mongo URI is in-memory or localhost and `DEPLOY_ENV` is not `production`.
- If either username exists in a database while `DEPLOY_ENV=production`, the server refuses to start.
- Never create these accounts on staging or production.

## Content-ID convention
New features refer to **old content by its old ObjectId**. They do not use the new-site catalogue.
- `video_id`: an old video. It is resolved by `services/progressService.js#resolveVideo`, in order:
  1. an episode in `shoseriesepisodes`;
  2. a single video in `masterdetails`;
  3. a movie in `shomovies`.
- `chapter_id`: an old `chapters` id. `course_id` / `class_id` / `subject_id` are the old `courses` / `classes` / `subjects` ids.
- Feature documents store these ids and are additionally scoped by `user_id` and the profile (`profile_id`; the account's default profile when none is sent).

## Folder structure
```
server.js            app setup and route mounting (old routes, /api/v1, new features)
config/              old-site constants and resource maps
controllers/         old-site and feature controllers
routes/              old-site + feature routers; routes/v1/ = new-site API
services/            business logic (services/v1/ = new-site services)
models/              Mongoose models (old collections + new-site collections)
middleware/          auth (old Bearer + v1 cookie), RBAC, CSRF, rate limits, validation
lib/                 env loading, provider modes, network guard, storage, sessions, helpers
scripts/             seeds, migrations, local Mongo, maintenance scripts
tests/               unit tests; tests/integration/ = API tests
```

## Build and deploy
- `Dockerfile`: `node:26.15.0-slim`, production dependencies only, non-root, `HEALTHCHECK` on `/api/health`. Pass secrets as environment variables. Mount the CloudFront key and set `CLOUDFRONT_PRIVATE_KEY_PATH`.
- Before the first deploy against the shared production database (back it up first):
  1. `npm run migrate:legacy` (dry run) and review the output.
  2. Copy the new-site documents into `learner_bookmarks` and `site_leads` (`-- --commit`). The old collections are left as they are.
  3. Drop `studyplans.userId_1`, then build the indexes (`-- --indexes`). Study plans are now unique per `{userId, profileId}`.
- Accounts the old site deleted are purged by `node scripts/purgeDeletedAccounts.js`: dry run by default; it keeps payment records.

## Dependency notes
- Every dependency is on its latest stable release, pinned exactly (`.npmrc` `save-exact=true`). `npm audit`: 0 vulnerabilities.
- npm 11 holds back the install scripts of `mongodb-memory-server` (it downloads its mongod binary on first use instead). You can approve it with `npm install-scripts approve mongodb-memory-server`.

## Known issues
- **AI course finder removed:** the `/api/v1/ai/course-finder` endpoint recommended courses from the new-site catalogue. To bring it back, rebuild it on the old `courses` / `classes` / `subjects`.
- The AI doubt solver answers without syllabus citations (the v1 retrieval indexed the new-site catalogue). Retrieval over old content (transcripts or titles) is a follow-up.
- The test OTP signs in **students only** (old-site rule, unchanged). Parent, teacher, school-admin and admin accounts need the real SMS OTP, so with SMS mocked they cannot sign in on staging.
- Old-site emails: `controllers/authController.js` calls `sendEmail(email, type, data)`, but `services/sendEmail.js` takes `{ email, subject, html }`. Welcome, email-verification and password-reset emails therefore fail quietly. This predates the port. Fix: use the template helpers in `sendEmail.js`.
- `GET /api/exam/questions/:class` fetches question PDFs from a public S3 bucket. In mock mode the network guard blocks that, so it returns 500 in development.
- The old `POST /api/create-order` answers 500 with the error message, even when payments are simply not configured.
- `/api/v1` OTP sign-in has no `ROLE_LOGIN_ENABLED` gate (the old site gates teacher and parent logins).
- Teachers can update site stats and approve CMS drafts through `/api/v1/admin`. This is old behaviour and should be reviewed.
- Teacher-uploaded chapter PDFs go live without moderation.
- People signed in on the new site before this release must sign in again once (refresh tokens are now stored hashed with SHA-256).
- ESLint: 96 warnings, all unused variables in old code. Left alone so behaviour cannot change.
- 217 `console.log` calls in the old code are the operational logging. A structured logger is a follow-up.

## TODO(content) placeholders
These must be replaced with real, signed-off content before launch:
- `routes/v1/publicRoutes.js`: the "verified active learners" home counter.
- The demo catalogue written by `npm run seed:dev`.
