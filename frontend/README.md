# Ekluvya frontend

The Ekluvya web app: React 19, Vite 8 and Tailwind 4. It is served by a small Express host (`server/`) that does three things:
- renders pages on the server (SSR);
- streams `/api/*`, `/sitemap.xml` and `/robots.txt` to the backend;
- answers old-site URLs with 301 redirects and unknown URLs with a real 404.

The host has no database: all data comes from the backend.

## Requirements
- Node.js **26.15.0** (current Active LTS; see `.nvmrc`). With nvm-windows: `nvm install 26.15.0 && nvm use 26.15.0`.
- The backend running on `http://localhost:5000` (see `../backend/README.md`). Without it pages still render, but with no data and with API errors.

## Run it
```bash
npm install
npm run dev        # http://localhost:5173: SSR + Vite hot reload, /api proxied to BACKEND_URL
```
Production:
```bash
npm run build      # client bundle + SSR bundle + compiled host (dist/)
npm start          # serves dist/ on PORT (default 5173)
```

**Demo logins (local only):** with the backend on `npm run dev:local`, choose **Parent / Teacher** on `/login` and use `demo.teacher` / `Teach@Demo#2026` or `demo.parent` / `Parent@Demo#2026`. See "Demo logins (local only)" in `backend/README.md`. These accounts exist only in the in-memory database.

## Scripts
| Script | What it does |
|---|---|
| `npm run dev` | Development SSR host with Vite middleware (HMR) on :5173 |
| `npm run build` | `build:client` (dist/client), `build:ssr` (dist/server), `build:host` (dist/host, the Express host) |
| `npm start` / `npm run preview` | Production SSR host from `dist/` |
| `npm run lint` | ESLint (flat config) |
| `npm run typecheck` | TypeScript for the app and for the host |
| `npm test` | Unit tests (Vitest): SSR render, role guards, redirects, the host's proxy/redirect layer, UI primitives |
| `npm run test:contract` | Runs the client's own API functions against the real backend: 59 checks over the catalogue, account, learner features, every role console and cross-role flows. It starts `../backend` itself (override with `BACKEND_DIR`) on an in-memory MongoDB with mocked providers. |
| `npm run test:e2e` | Playwright smoke: home SSR, then student login → /app → watch. Needs the backend running and seeded (`npm run seed:dev && npm start` in `../backend`). Uses your installed Chrome (`E2E_CHANNEL=msedge` for Edge), so nothing is downloaded. |
| `npm run check:bundle` | Public-page JavaScript budget: under 200 KB gzip (currently about 183 KB) |
| `npm run format` | Prettier |

## Environment
Copy `.env.example` to `.env` (a default `.env` is already there; it holds no secrets).

| Variable | Purpose |
|---|---|
| `PORT` | Host port (default 5173) |
| `BACKEND_URL` | Backend origin for the proxy and for SSR page data (default `http://localhost:5000`) |
| `VITE_API_BASE` | Optional: call another API origin from the browser (default: same origin through the proxy) |
| `VITE_USE_FIXTURES` | `true`: screens use built-in sample data instead of the API (design review only) |
| `VITE_FIXTURE_ROLE` | Role shown with fixtures: `student`, `parent`, `teacher`, `schoolAdmin` or `admin` |
| `VITE_STUDIO_URL` | Old content-studio link on the admin sign-in page |

### Staging and old variable names
- `.env` may contain the old site's CRA names (`REACT_APP_*`). Vite never exposes them: only `VITE_*` reach the browser, so nothing in them ships. Public old settings are mapped one by one when needed. `REACT_APP_STUDIO_ENCRYPTION_KEY` is never mapped: it was public in the old build and must be rotated.
- `PORT` in `.env` decides the dev/production port (the staging `.env` uses 3000). The backend's CORS allows `http://localhost:3000` and `http://localhost:5173` outside production.
- Screenshots and E2E runs against staging use only the test accounts in the backend's `E2E_TEST_USERS`. Without one, only logged-out, public and catalogue screens are captured (no real users' data).

## How it talks to the backend
- Browser code always calls same-origin `/api/...`. The host streams those requests to `BACKEND_URL` unchanged: cookies, raw body and every `Set-Cookie`. It replaces `X-Forwarded-For` with the client IP it resolved and sets `X-Forwarded-Proto` and `X-Forwarded-Host`. If the backend is down the proxy answers 502.
- Sessions are the backend's HttpOnly cookies (`ek_access`, `ek_refresh`), which reach the browser through the proxy. Old-site tokens in storage are sent as Bearer.
- SSR: for each page the host fetches `GET {BACKEND_URL}/api/v1/public/ssr-payload?path=…`. It renders with React 19 and puts the page's `<title>`, meta, canonical and JSON-LD into `<head>`. It writes `lang` and `data-theme` on `<html>` from the `ek_lang` and `ek-theme` cookies, so there is no theme flash, and answers 404 for unknown routes.
- Old-site URLs get a 301 to their new home. The table is in `src/shared/constants.ts`: `LEGACY_REDIRECTS` and `PATTERN_REDIRECTS`.
- `/design-system` (the component showcase) only exists in development builds.

## Folder structure
```
server/            Express SSR host: dev.ts (npm run dev), prod.ts (npm start), app.ts, env.ts, middleware/
src/
  api/             HTTP client, response parsers (zod/mini), API modules, fixtures (design review only)
  auth/            RoleGuard and role homes
  components/      layout, shell, learner widgets, UI primitives
  pages/           public pages, auth/account, learner app (/app), role consoles
  shared/          brand constants, redirect tables, base translations
  i18n/            English and Hindi strings
  routes/          known paths and client-side redirects
  theme/ styles/   theme store, design tokens (Tailwind 4 @theme)
contract/          API contract suite (npm run test:contract)
e2e/               Playwright smoke (npm run test:e2e)
scripts/           check-bundle.mjs
```

## Build and deploy
- `Dockerfile`: a multi-stage build on `node:26.15.0-slim`. Run it with `BACKEND_URL=http://<backend>:5000`. It has a `HEALTHCHECK` on `/healthz`.
- Put the backend's public origin for this site in the backend's `ALLOWED_ORIGINS`.

## Dependency notes
- Everything is on its latest stable release and pinned exactly (`.npmrc` `save-exact=true`). `npm audit`: 0 vulnerabilities.
- **TypeScript 6.0.3, not 7.0.x.** typescript-eslint 8.75 (the latest) supports TypeScript up to 6.0. Move to 7 when typescript-eslint does.
- Removed as unused: `framer-motion`, `jsdom`, `@testing-library/*` (the tests render with `react-dom/server`).
- `tailwind.config.cjs` is no longer loaded. The theme lives in `src/styles/tokens.css` (`@theme`); the old file is kept for reference.

## Known issues
- Not testable offline:
  - Google sign-in (`googleLogin`; there is also no button in the UI yet);
  - exam questions (the backend fetches them from S3, which mock mode blocks);
  - partner exam sign-on;
  - approving CMS drafts (none are seeded).
- The course page's sample quick check and the chapter page's five sample questions are sent with their answers. This is deliberate for the public demo widgets.
- "Continue watching" shows the chapter's progress, because the backend roll-up has no per-video length.
- ESLint: 12 warnings (old `no-explicit-any` hits and one `exhaustive-deps`), left alone so behaviour cannot change.

## TODO(content) placeholders
These must be replaced with real, signed-off content before launch:
- `src/pages/HomePage.tsx`: the "verified active learners" counter and the "Senior Maths Faculty" profile.
- `src/pages/PricingPage.tsx`: final INR prices (two plans and the note).
- `src/pages/AudiencePages.tsx`: "Verified Student Ranks & Testimonials Pending Sign-Off".
- `src/pages/CourseDetailPage.tsx`: one placeholder in the course detail copy.
