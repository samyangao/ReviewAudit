# Deploying ReviewAudit (Vercel + Supabase + Outscraper)

This guide takes the app from local-only to a private hosted deployment:

- **Vercel** hosts the Next.js app and API routes, pinned to **Singapore (`sin1`)** via `vercel.json`.
- **Supabase (Singapore)** stores reports in Postgres when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set.
- **Outscraper** handles Google Maps link fetching in production (the built-in Playwright fetcher only works locally).
- **Access gate** (`APP_ACCESS_PASSWORD`) keeps the deployment private until you are ready to open it.
- **Rate limits** protect `/api/analyze`, `/api/reviews/fetch` and `/api/access` (Upstash Redis recommended on Vercel).

Everything is already wired in the codebase; you only need accounts, keys and environment variables.

---

## 1. Supabase (Singapore)

1. Create a project at [supabase.com](https://supabase.com) and choose the **Southeast Asia (Singapore)** region.
2. Open **SQL Editor** and run [`supabase/schema.sql`](../supabase/schema.sql). It creates the `public.reports` table, index, and enables RLS with no public policies.
3. Open **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role secret** → `SUPABASE_SERVICE_ROLE_KEY`

> The service role key bypasses RLS and must stay server-side only. Never prefix it with `NEXT_PUBLIC_`, never paste it in chat, and never commit it. The browser never talks to Supabase directly in this app.

When these two variables are present, reports are saved/read through Supabase PostgREST. Locally, without them, reports still save to `data/reports/*.json`. On Vercel, saving a report without Supabase configured returns a clear error instead of silently writing to an ephemeral filesystem.

Optional: `SUPABASE_REPORTS_TABLE` (default `reports`).

---

## 2. Outscraper (required for link fetching in production)

1. Create an account at [outscraper.com](https://outscraper.com) and copy your API key.
2. Set `OUTSCRAPER_API_KEY` in Vercel.

How fetching behaves:

- With `OUTSCRAPER_API_KEY` set, link fetching uses Outscraper automatically (up to `REVIEWS_FETCH_LIMIT`, default 100 reviews).
- On serverless hosts (Vercel/Lambda/etc.) without an Outscraper key, the built-in Playwright fetcher is skipped: the home **Google Maps link** tab shows an inline notice pointing to **Paste reviews / Upload CSV / sample** instead of a dead-end, and the API returns a clear `503` hint if called directly.
- The built-in fetcher remains available for local development when no key is set.

Optional: `REVIEWS_FETCH_LIMIT` (1–500), `OUTSCRAPER_API_BASE` (defaults to Outscraper's API).

---

## 3. AI provider

Set `OPENAI_API_KEY` (and optionally `OPENAI_BASE_URL`, `OPENAI_MODEL`) in Vercel. Any OpenAI-compatible provider works.

- With a server key set, users do not need their own key; the header pill shows **AI · server**.
- Without a server key, users can still add their own key in the app's **Settings** dialog, or use **Offline demo** mode.

---

## 4. Access gate (private preview)

Set these in Vercel:

| Variable | Purpose |
| --- | --- |
| `APP_ACCESS_PASSWORD` | Required access code users type on `/access`. Leave empty to disable the gate (local dev default). |
| `APP_SESSION_SECRET` | Optional but recommended: random secret used to sign the 30-day `ra_access` cookie. If empty, the access password is used as the signing key. |

Generate values locally, for example:

```powershell
# PowerShell
[Convert]::ToBase64String((1..24 | ForEach-Object { Get-Random -Maximum 256 }))
```

```bash
# macOS / Linux
openssl rand -base64 24
```

What the gate does:

- Unauthenticated page requests redirect to `/access?next=…`.
- Unauthenticated `/api/*` requests (except `/api/access`) return `401` JSON.
- PWA files (`/sw.js`, `/manifest.webmanifest`, `/offline.html`, `/icon.svg`, `/icons/*`) and Next static assets stay public so the login page and offline shell can load.
- After unlocking, an `httpOnly`, `SameSite=Lax`, `Secure` cookie is set for 30 days.
- Changing `APP_SESSION_SECRET` (or `APP_ACCESS_PASSWORD` if no separate secret is set) invalidates all existing sessions.
- To lock a shared device, clear the `ra_access` cookie or use a private window.

---

## 5. Rate limits (Upstash Redis recommended)

Rate limits are applied to:

| Route | Default limit | Env overrides |
| --- | --- | --- |
| `POST /api/analyze` | 10 requests / 10 min per IP | `RATE_LIMIT_ANALYZE_MAX`, `RATE_LIMIT_ANALYZE_WINDOW_SEC` |
| `POST /api/reviews/fetch` | 8 requests / 10 min per IP | `RATE_LIMIT_FETCH_MAX`, `RATE_LIMIT_FETCH_WINDOW_SEC` |
| `POST /api/access` | 15 attempts / 15 min per IP | `RATE_LIMIT_ACCESS_MAX`, `RATE_LIMIT_ACCESS_WINDOW_SEC` |

Blocked requests receive `429` with a `Retry-After` header (the login form redirects back to `/access?error=rate`).

On Vercel, create a free **Upstash Redis** database (choose Singapore / `ap-southeast-1`) and set:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Without Upstash, the app falls back to a shared **Supabase** rate limiter (`public.check_rate_limit()` in `supabase/schema.sql`, using the already-configured service role key) — atomic and consistent across Vercel instances. If Supabase is unavailable too, it falls back to an in-memory fixed-window limiter per serverless instance (not shared; resets on cold starts).

---

## 6. Vercel deployment

1. Push this repository to GitHub (already on `main`).
2. In [vercel.com](https://vercel.com), **Add New → Project** and import the repo.
3. Framework preset: **Next.js**. Build command `npm run build`; install command `npm install`.
4. Region: [`vercel.json`](../vercel.json) sets `"regions": ["sin1"]` (Singapore). This matches Supabase Singapore and overrides the dashboard setting. Hobby plans can select one region; Pro can add more.
5. Add environment variables (Production, and Preview if desired):

```env
# Storage (required on Vercel)
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role secret>

# Link fetching (required on Vercel for Google Maps links)
OUTSCRAPER_API_KEY=<outscraper key>
# REVIEWS_FETCH_LIMIT=100

# AI (optional if users bring their own key in Settings)
OPENAI_API_KEY=<openai-compatible key>
# OPENAI_BASE_URL=https://api.openai.com/v1
# OPENAI_MODEL=gpt-4o-mini

# Access gate
APP_ACCESS_PASSWORD=<access code for invited users>
APP_SESSION_SECRET=<random signing secret>

# Shared rate limits (recommended)
UPSTASH_REDIS_REST_URL=<upstash rest url>
UPSTASH_REDIS_REST_TOKEN=<upstash rest token>
```

6. Deploy. Changing environment variables later requires a new deployment.

Notes:

- `app/api/analyze/route.ts` and `app/api/reviews/fetch/route.ts` set `maxDuration = 120`. If your Vercel plan caps function duration lower, lower those values (Outscraper calls usually take 10–40s; AI analysis 20–60s).
- `/kit` is statically prerendered but still protected by the proxy gate.
- The Supabase free tier pauses projects after about a week of inactivity; for steady production use, upgrade or keep it warm.

---

## 7. Post-deploy verification checklist

Run these against your `https://<your-app>.vercel.app` URL:

1. **Gate**
   - Open `/` in a private window → redirected to `/access`.
   - Enter a wrong code → error shown, no `ra_access` cookie.
   - Enter the correct code → lands on the app; `/report/...` deep links return you to the requested page after unlock.
   - Without the cookie: `POST /api/analyze` and `POST /api/reviews/fetch` return `401`.
   - `/sw.js`, `/manifest.webmanifest`, `/offline.html` return `200` without login.
2. **Storage**
   - Run a demo audit (Load sample → Run demo analysis).
   - Report opens, reloads correctly, appears under **Recent reports**, and **Download PDF** returns a valid PDF.
   - In Supabase → Table Editor → `reports`, confirm the row exists.
   - Redeploy (or wait) and reopen the report — it should still load from Supabase.
3. **Link fetch**
   - Paste a real Google Maps link → coverage card shows **Outscraper**, collected/listed counts, and partial warning if applicable; preview fills.
   - With `OUTSCRAPER_API_KEY` removed on a preview deployment, the same request should return a clear `503` hint instead of hanging/launching a browser.
4. **Rate limits**
   - Repeatedly calling `/api/analyze` or `/api/reviews/fetch` past the configured limit returns `429` with `Retry-After`.
5. **PWA**
   - Manifest, icons and service worker load over HTTPS; install banner appears (Chrome/Edge) or iOS Add to Home Screen instructions show.
   - After unlocking and visiting a report, it remains viewable offline.
6. **Mobile**
   - Quick check at 360px width: Home, Report and Sales kit have no horizontal overflow; access page fits.

---

## Local production simulation (optional)

You can test the production wiring locally without real accounts by pointing the env vars at mock servers (as done during development): run `next start` with `VERCEL=1`, `SUPABASE_URL` pointing to a local mock PostgREST server, `OUTSCRAPER_API_KEY` + `OUTSCRAPER_API_BASE` pointing to a local mock Outscraper endpoint, and `APP_ACCESS_PASSWORD` set. The app then exercises the gate, Supabase storage, Outscraper fetch and rate limits exactly as in production.
