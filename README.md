# ReviewAudit — AI Reputation Teardown for Local Businesses

Turn a business's customer reviews into a polished, evidence-backed reputation report in about a minute:

- **Reputation score** (0–100 + letter grade) and executive summary
- **Ranked complaint themes** with the real review quotes behind each one
- **What customers love** and how to leverage it
- **Watch-outs / risk flags** (unanswered negatives, refund/legal language, low rating)
- **"Fix this week" action plan** (quick win / medium lift / project)
- **3 reply drafts** for the most damaging unanswered negative reviews
- **Branded PDF report** ready to present on a call or leave with the owner
- **Google Maps link auto-fetch** — paste a business's Google Maps link and pull its name, category, address and reviews automatically (no typing). Built-in free fetcher + Outscraper API for full coverage
- **Sales kit at `/kit`** — locked PH launch pricing (Report only ₱1,999 · Teardown + walkthrough ₱2,999 · launch promo first 5 clients ₱1,999 · monthly ₱999/mo · agency ₱4,999/mo), copy-paste GCash sales messages, a printable acknowledgment-receipt generator with CSV log, and a delivery checklist (no DTI/PayMongo needed)

It runs locally on **macOS and Windows** with no native dependencies, and works in two modes:

| Mode | Needs an AI key? | What it does |
| --- | --- | --- |
| **AI analysis** | Yes (browser Settings or `.env.local`) | OpenAI-compatible LLM finds themes, fixes, risks and replies — every theme is grounded in real review IDs and validated with Zod |
| **Offline demo** | No | Deterministic keyword-heuristic analysis so you can test the full flow immediately |

> Counts, star averages, percentages and reply rate are **always computed in code** from the imported reviews — never by the LLM.

---

## The open-source projects we combined (and why)

| Pick | Repo | License | Role in ReviewAudit | Why this one |
| --- | --- | --- | --- | --- |
| 1 | [**gosom/google-maps-scraper**](https://github.com/gosom/google-maps-scraper) | MIT | **Review collection.** Its CSV exports a `user_reviews` column containing review text, rating, author, date and owner reply. Our Upload CSV tab detects that format natively. | ~8.9k stars, actively maintained, one command produces real Google reviews with no API key. We import its export rather than re-implement scraping (and you can also paste reviews or upload any CSV). |
| 2 | [**openai/openai-node**](https://github.com/openai/openai-node) + [**colinhacks/zod**](https://github.com/colinhacks/zod) | Apache-2.0 / MIT | **AI analysis engine.** `openai` calls any OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, Ollama…); Zod validates the model's JSON. | One small SDK unlocks every major provider via `baseURL`; Zod lets us accept slightly messy model output safely, then grounding code drops unknown review IDs and recomputes mentions/shares. |
| 3 | [**diegomura/react-pdf**](https://github.com/diegomura/react-pdf) | MIT | **Branded PDF export.** `/api/reports/[id]/pdf` renders a multi-page PDF from the report JSON. | ~16.9k stars, pure JS (no headless browser or native binaries), identical output on Mac and Windows, and the report layout is just React components. |

Supporting libraries: **Next.js 16** (App Router, API routes), **React 19**, **PapaParse** (forgiving CSV parsing — including the huge JSON column in the scraper export), **TypeScript**.

**Considered but not used in v1**

- **Playwright / Puppeteer** for PDF: would add a ~100–300 MB Chromium download per platform; `react-pdf` is lighter and cross-platform.
- **Vercel AI SDK**: excellent multi-provider toolkit, but `openai` + `baseURL` covers OpenAI/OpenRouter/Groq/Ollama with less surface area for a 24-hour build.
- **Python review scrapers** (e.g. `gaspa93/googlemaps-scraper`): would split the stack across two runtimes. The Go scraper is a single binary with Windows and macOS releases.

---

## Quick start (macOS and Windows)

**Prerequisites:** Node.js 20.9 or newer (tested on Node 26) and npm. No database, Docker, or native build tools needed.

```bash
cd "Finding Project/reviewaudit"
npm install
npm run dev
```

Then open **http://localhost:3000**.

1. Click **Load sample** (built-in 38-review fictional dental clinic).
2. Click **Run demo analysis — no key needed** — works with zero configuration.
3. You land on the report page. Click **Download PDF** for the branded PDF.

> Same commands on macOS Terminal, Windows PowerShell, and Windows Terminal. If port 3000 is busy: `npm run dev -- -p 3001`.

### Enable full AI analysis

Pick either option:

**Option A — in the browser (fastest):** click the pill in the top-right (`Demo mode · add AI key`), choose a provider preset, paste your API key, save. The key is stored only in that browser's `localStorage` and sent only to your local ReviewAudit server when you analyze.

**Option B — server environment file:**

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

Edit `.env.local`:

```env
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

Restart `npm run dev`. The header pill should read `AI key: server`.

| Provider | Base URL | Example model | Notes |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | Recommended default — cheap and reliable at JSON |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | One key for many models |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Fast, free tier |
| Ollama (local) | `http://localhost:11434/v1` | `llama3.1` | No key needed; run `ollama pull llama3.1` and keep `ollama serve` running |

Any OpenAI-compatible endpoint that supports chat completions + JSON output should work. The app retries without `response_format` if a provider rejects it.

---

## Use it as an app (PWA — installable on iPhone, Android and desktop)

ReviewAudit is also a **Progressive Web App**. You don't need an App Store or Play Store to use it like an app:

- **Home-screen icon, standalone window, splash colors** — `app/manifest.ts` + generated PNG icons in `public/icons/`.
- **Install banner** — Chrome/Edge/Android show a native **Install app** prompt; iOS Safari gets a **Share → Add to Home Screen** hint. Dismissals are remembered for 14 days.
- **Offline fallback** — the service worker (`public/sw.js`, registered in production builds) precaches the offline page and icons, caches static assets, and keeps the last-viewed home/report pages available without a connection. A friendly `/offline.html` appears for anything not cached.
- **Share button** on every report — opens the phone's native share sheet (PDF/report link) or copies the link on desktop.
- Mobile polish: safe-area padding for notched phones, 16px inputs so iOS doesn't zoom, and the report layout is responsive.

### How to install it

1. Build and run the production server (the service worker is registered only in production; dev mode skips it so hot reload stays fresh):

   ```bash
   npm run build
   npm run start
   ```

2. Open **http://localhost:3000** in Chrome or Edge — the bottom banner offers **Install app** (or use the install icon in the address bar).
3. On a phone:
   - **Android (Chrome/Edge):** open an **HTTPS** URL → banner **Install app** (or menu → *Install app / Add to Home screen*).
   - **iPhone/iPad (Safari):** open an **HTTPS** URL → banner explains it, or tap **Share → Add to Home Screen**.

> **Phone testing over your Wi-Fi:** `http://192.168.x.x:3000` is not a secure context, so service workers and install prompts won't run on the phone. Either use a quick HTTPS tunnel to your local server (for example `cloudflared tunnel --url http://localhost:3000` or `npx localtunnel --port 3000`) and open that HTTPS link on the phone, or deploy the app to an HTTPS host. The UI itself still works fine in a mobile browser over plain HTTP — you just can't "install" it or use offline caching from a non-HTTPS origin.

**What works offline:** the home page and any report page you've already opened, plus their static assets. **What needs a connection:** running a new analysis, saving a report, and downloading a new PDF (saved PDFs on your device open normally).

**App Store / Play Store:** this is a PWA, not a store-listed binary. For store listings later, wrap the hosted HTTPS app with Capacitor (iOS/Android projects, native share/camera plugins) — that requires a hosted backend URL and Apple/Google developer accounts ($99/yr + $25) and isn't part of this build yet.

---

## Getting real reviews

### Option 1 — Paste a Google Maps link (no typing)

In **The reviews** step choose the **Google Maps link** tab (the default), paste the business's link and click **Fetch reviews**. The app reads the business name, category, address and reviews, fills Step 01 automatically and shows how many reviews it collected vs how many Google lists.

Accepted links: `google.com/maps/place/…`, `maps.google.com/…`, country variants like `google.com.ph/maps/…`, and share links such as `maps.app.goo.gl/…`, `goo.gl/maps/…` or `g.page/…`. A link inside a longer message is also picked out. If the link is a search/list link, the first place result is opened.

There are two providers (auto-selected on the server):

| Provider | Needs | Coverage |
| --- | --- | --- |
| **Built-in (default, free)** | Google Chrome, Microsoft Edge or Chromium installed (auto-detected on Windows/macOS/Linux; override with `REVIEWS_BROWSER_PATH`) | Opens the public Google Maps page with a headless browser. Google exposes only a small sample to anonymous visitors (typically 3–5 reviews), so the app clearly labels the result **partial** and shows `3 of 1,974 listed`. Good for a quick demo + business details. |
| **Outscraper** | `OUTSCRAPER_API_KEY` in `.env.local` (free tier available at outscraper.com) | Full review fetching — up to `REVIEWS_FETCH_LIMIT` reviews (default 100, max 500), with author, rating, date, owner replies and reply rate. If the place has more reviews than the limit, it is marked partial. |

To enable full fetching (e.g. a 90-review restaurant):

```env
# .env.local
OUTSCRAPER_API_KEY=your_outscraper_key
# optional
REVIEWS_FETCH_LIMIT=100
# force the free built-in fetcher even when a key is set
# REVIEWS_FETCH_PROVIDER=builtin
```

Then restart the app. Outscraper is used automatically whenever the key is set. The UI always shows the provider used, the collected vs listed count, and a warning when the result is partial. If a fetch fails, use **Paste reviews** or **Upload CSV** as a fallback.

> Built-in fetching depends on Google's public page layout and may change or ask for a login. It also requires Chrome/Edge to be installed locally (the app uses `playwright-core` with your existing browser — no 300 MB Chromium download). Official alternatives for the future: Google Business Profile API (with the owner's OAuth consent) for complete, ongoing access.

### Option 2 — Google Maps Scraper CSV

Use [gosom/google-maps-scraper](https://github.com/gosom/google-maps-scraper) to export one business:

```bash
# queries.txt: one search per line, e.g.  "Northside Dental Studio, Portland, OR"
# or paste its Google Maps URL directly.

# macOS / Linux (release binary)
./google-maps-scraper -input queries.txt -results results.csv -extra-reviews -depth 1

# Windows PowerShell
.\google-maps-scraper.exe -input queries.txt -results results.csv -extra-reviews -depth 1
```

Docker also works on both platforms (see the scraper's README). `-extra-reviews` asks the browser for reviews beyond the default sample; Google may still serve a limited or partial set — the app warns you when the scraper reports a partial collection.

Then in ReviewAudit: **Upload CSV** → choose `results.csv`. The importer reads these columns automatically:

- `title` → business name
- `category` → category
- `address` → location
- `link` → Google Maps link
- `user_reviews` / `user_reviews_extended` → reviews (text, rating, author, date, owner reply)

If the CSV contains several businesses, ReviewAudit imports the first one that has reviews and tells you so. Export one business per file for others.

> Scrape responsibly and in line with Google's terms and local law. For a sanctioned data path, replace the CSV with the Google Places API — the importer lives in `lib/parse.ts`.

### Option 3 — any CSV

Columns are matched by name (case-insensitive):

| Column | Aliases | Required |
| --- | --- | --- |
| review text | `text`, `review`, `review_text`, `comment`, `content`, `body`, `description` | one of text/rating |
| rating | `rating`, `stars`, `review_rating`, `score` | one of text/rating |
| date | `date`, `review_date`, `when`, `published_at` | optional |
| reviewer | `author`, `reviewer`, `name` | optional |
| owner reply | `replied` (`yes`/`no`) or `reply`/`reply_text`/`response` | optional but unlocks reply-rate stats |
| source | `source`, `platform` | optional |

Use **Download CSV template** in the app for a working example.

### Option 4 — paste

In the **Paste reviews** tab, separate reviews with a blank line (or `---`):

```text
2/5 — 2026-09-14 — Marcus T. — replied: no
Waited 40 minutes past my appointment and nobody explained why.

5/5 — 2026-08-03 — Dana P.
Friendly team and painless cleaning. Easy to book online.
```

Also accepted: `★★★★★` star headers, `5 | 2026-08-02 | Jamie | Loved it` pipe rows, `Rating: 4` style headers, or a JSON array of `{ rating, text, author, date, replied }`.

### Selling it in the Philippines (manual GCash flow)

Open **`/kit`** (Sales kit in the header) for everything needed to collect your first payments without a DTI or PayMongo account yet:

- Locked launch pricing: **Report only ₱1,999** · **Teardown + 20-minute walkthrough ₱2,999** · **launch promo first 5 clients ₱1,999** (walkthrough included) · **monthly check-in ₱999/mo** · **agency ₱4,999/mo** for up to 5 audits. Review after your first 10 paying clients.
- Copy-paste scripts: cold DM, walk-in opener, what's included, follow-up, GCash payment steps, delivery email, referral ask
- **Acknowledgment receipt generator**: auto receipt numbers, default amount ₱2,999 (edit for Report only or the launch promo), printable receipt (print → save as PDF), saved locally in the browser, CSV export for bookkeeping. It is an acknowledgment receipt, **not an official BIR receipt**
- Scope reminders + interactive **delivery checklist** saved in the browser

The same templates are in [`docs/sales-kit.md`](docs/sales-kit.md) if you want to copy them into Messenger/email manually. Billing stays manual for now; once the app is deployed and you have DTI + a PayMongo Business account, add in-app billing (₱1,999 unlock + subscriptions).

---

## How the analysis works

1. **Parse & normalise** (`lib/parse.ts`) — reviews get canonical IDs `r1..rN`; ratings/dates are normalised.
2. **Deterministic stats** (`lib/stats.ts`) — average rating, 1–5★ distribution, positive/neutral/negative split, owner reply rate, unanswered negative reviews, date range.
3. **AI analysis** (`lib/llm.ts`) or **offline demo** (`lib/heuristic.ts`):
   - The prompt includes the computed stats and review lines like `[r12] rating=2/5 | date=… | author=… | owner_replied=no`.
   - The model must return a fixed JSON shape (`headline`, `overallScore`, `executiveSummary`, `praise[]`, `complaints[]`, `risks[]`, `actions[]`, `replies[]`), validated by Zod.
   - **Grounding pass:** unknown or malformed review IDs are dropped; themes with zero valid evidence are removed; mention counts and “% of at-risk / 4–5★ reviews” are recomputed from the evidence; reply drafts aimed at 4–5★ reviews are dropped; the letter grade is derived from the model's 0–100 score.
   - Large batches are bounded: up to 1,000 reviews per report, with a prompt budget that prioritises negative and neutral reviews.
4. **Store** (`lib/store.ts`) — the full report JSON is written to `data/reports/<id>.json`.
5. **Render** — `/report/<id>` (interactive checklist, copy-reply buttons, print stylesheet) and `/api/reports/<id>/pdf` (react-pdf, multi-page Letter PDF, special glyphs sanitised for built-in fonts).

The offline demo mode uses the same pipeline minus the LLM: keyword theme rules, deterministic scoring and templated replies. Its output is clearly labelled as heuristic so it is never mistaken for AI analysis.

---

## Project structure

```
reviewaudit/
├─ app/
│  ├─ page.tsx                  Home: hero, intake form, recent reports
│  ├─ report/[id]/page.tsx      Saved report viewer
│  ├─ kit/page.tsx              Sales kit: pricing, scripts, receipts, checklist
│  ├─ access/page.tsx           Access-code gate page (when APP_ACCESS_PASSWORD is set)
│  ├─ manifest.ts               PWA manifest (standalone, icons, theme)
│  ├─ globals.css               Full design system + responsive + print CSS
│  ├─ layout.tsx, not-found.tsx, icon.svg
│  └─ api/
│     ├─ access/route.ts        POST: verify access code + set signed session cookie
│     ├─ analyze/route.ts       POST: rate limit → validate → stats → AI/demo → save
│     ├─ reviews/fetch/route.ts POST: rate limit → fetch business + reviews from a Maps link
│     └─ reports/[id]/pdf/route.ts   GET: render PDF with react-pdf
├─ proxy.ts                     Access gate (Next 16 Proxy): page redirects + API 401s
├─ components/
│  ├─ SiteHeader.tsx            Brand, status pill, new-audit link
│  ├─ SettingsModal.tsx         Provider presets + bring-your-own-key dialog
│  ├─ AuditForm.tsx             Google Maps link / paste / CSV / sample intake, live preview
│  ├─ ReportView.tsx            Cover, charts, themes, quotes, plan, replies, Share
│  ├─ PwaRegistrar.tsx          Service-worker registration + install banner
│  ├─ SalesKit.tsx              Kit page: packages, scripts, upgrade callout
│  ├─ ReceiptGenerator.tsx      Printable acknowledgment receipt + local log + CSV
│  ├─ KitChecklist.tsx          Delivery checklist persisted in localStorage
│  ├─ CopyButton.tsx            Shared clipboard button with fallback
│  └─ Stars.tsx
├─ lib/
│  ├─ types.ts                  Shared data model
│  ├─ parse.ts                  Paste/JSON/CSV + Google Maps Scraper importer
│  ├─ reviews-fetch.ts          Google Maps link fetch: URL validation, built-in Playwright fetcher (local only), Outscraper provider
│  ├─ stats.ts                  Deterministic metrics + scoring helpers
│  ├─ heuristic.ts              Offline demo analyzer
│  ├─ llm.ts                    Prompt, OpenAI-compatible call, Zod + grounding
│  ├─ llm-config.ts             Browser localStorage config + presets
│  ├─ access.ts                 Access-code verification + signed session tokens
│  ├─ rate-limit.ts             Per-IP limits (Upstash REST → Supabase RPC → in-memory fallback)
│  ├─ sample-data.ts            38-review fictional sample
│  ├─ pdf.tsx                   Branded react-pdf report
│  └─ store.ts                  Report storage: Supabase Postgres when configured, local JSON fallback
├─ scripts/
│  ├─ selftest.ts               Parsing/stats/heuristic/prompt/deployment-helper checks
│  └─ generate-icons.mjs        Builds the PWA/home-screen PNG icons (sharp)
├─ public/
│  ├─ sw.js                     Service worker: offline shell + caches
│  ├─ offline.html              Offline fallback page
│  └─ icons/                    icon-192, icon-512, maskable-512, apple-touch-icon
├─ supabase/schema.sql          Reports + shared rate-limit table/RPC + RLS (run in Supabase SQL editor)
├─ docs/sales-kit.md            Portable copy of pricing, scripts, receipt + checklist
├─ docs/deployment.md           Step-by-step Vercel + Supabase Singapore + Outscraper guide
├─ data/reports/                Generated at runtime for local mode (gitignored)
├─ vercel.json                  Pins Vercel Functions to Singapore (sin1)
├─ .env.example
└─ next.config.ts               serverExternalPackages: ["@react-pdf/renderer", "playwright-core"]
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start dev server at http://localhost:3000 |
| `npm run build` | Production build (Turbopack) |
| `npm run start` | Serve the production build |
| `npm run selftest` | Parsing, CSV (including scraper export), stats, heuristic, prompt, access-token, rate-limit, storage-row and serverless checks (`tsx`) |
| `npm run icons` | Regenerate PWA icons in `public/icons/` from `scripts/generate-icons.mjs` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |

### Data & privacy

- Locally, saved reports live in `data/reports/*.json` (override with `REVIEWAUDIT_DATA_DIR`). Delete that folder to reset; it is gitignored.
- In production (Supabase configured), reports are stored in the Supabase Postgres `reports` table; only the server-side service role key can access it (RLS enabled, no public policies).
- With no AI key, nothing leaves your machine (except an Outscraper link fetch if you paste a Google Maps link with an Outscraper key configured).
- With AI mode, the reviews (truncated/bounded) are sent only to the provider/base URL you configured, from your server.
- The browser-stored API key stays in `localStorage` for this origin and is transmitted only to the app server.
- When `APP_ACCESS_PASSWORD` is set, pages require the access code and all API routes require the signed session cookie.

### Tested / verified in this build

- `npm run selftest` — **118 checks passed** (paste round-trips, star/pipe/JSON formats, generic CSV, Google Maps Scraper CSV with `user_reviews` + `user_reviews_extended`, stats, heuristic themes incl. restaurant food/atmosphere coverage, forgiving LLM JSON parsing, prompt contents, Google Maps URL validation/security, Outscraper response mapping incl. dedupe/limit/partial warnings, access-token signing/expiry, safe redirect paths, rate-limit rules/IP extraction, Supabase row mapping, partial-config guard, serverless runtime + link-fetch availability detection).
- `npm run build` — production build succeeds.
- End-to-end on the production server — **37 checks passed**: home render, demo analysis + saved report, report page, PDF export (7-page PDF with valid `%PDF` header), validation errors, AI mode against a mock OpenAI-compatible endpoint (grounding drops invalid IDs and positive-review replies, `#30` → `r30` normalisation, server-computed shares), unreachable-provider error message, 404s.
- Real-browser click-through of the full flow (load sample → demo analysis → report page) with no console errors.
- PWA checks on the production server: `/manifest.webmanifest` (standalone, icons, shortcut), all icon PNGs (192/512/maskable/apple 180) served as `image/png`, `/sw.js` + `/offline.html` served, service worker **activated and controlling the page**, precache populated (offline page, manifest, icons), and the install banner shows/dismisses when a `beforeinstallprompt` event fires. Offline page caching and cached-page fallbacks are implemented; true airplane-mode behaviour depends on your browser/device.
- **Google Maps link auto-fetch** verified in three ways:
  - Built-in fetcher against a live Google Maps restaurant page (`Tablo Kitchen x Cafe Timog QC`): returned business name, category, address, 4.6 rating, 1,974 listed count and 3 public reviews in ~12s with `partial: true` and a clear coverage warning.
  - Outscraper provider against a local mock endpoint (`OUTSCRAPER_API_BASE`): request signed with `X-API-KEY`, 6 of 90 reviews mapped with ratings/dates/owner replies, partial warning, UTF-8 text preserved.
  - Real-browser flow: invalid link → inline error; valid link → staged fetching state → coverage card + Step 01 auto-filled → preview → report generated for the fetched business; real-data report/PDF checked and heuristic praise corrected for restaurant reviews (food & atmosphere themes instead of "office").

> Live Outscraper and AI-provider validation requires real keys in `.env.local` (`OUTSCRAPER_API_KEY`, `OPENAI_API_KEY`); in this environment the AI and Outscraper paths were verified against local mock servers, and the built-in Google Maps fetch against the live public page. For Outscraper, adjust the endpoint in `lib/reviews-fetch.ts` if their API changes.

- **Deployment wiring simulation** (production `next start` with `VERCEL=1`, mock Supabase PostgREST + mock Outscraper) — **35 checks passed**: unauth redirect to `/access`, API `401`s, public PWA assets, wrong/right access code + signed cookie, report saved to Supabase (not local disk), report reload + recent list from Supabase, PDF from Supabase-stored report, Outscraper fetch on serverless, `429` + `Retry-After` for analyze/fetch/access limits, no server/browser errors. Serverless without Outscraper key returns `503` `builtin_unavailable` (unit-verified).

---

## Deployment (Vercel + Supabase Singapore + Outscraper)

The app is ready to host as a private preview. Full step-by-step instructions are in [`docs/deployment.md`](docs/deployment.md). Summary:

1. **Supabase (Singapore)** — create a project, run `supabase/schema.sql` in the SQL editor, set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-side only). Reports move from `data/reports/*.json` to the `reports` Postgres table automatically when those vars are present; the same SQL file also creates the shared `rate_limits` table + `check_rate_limit()` RPC used for rate limiting without Upstash.
2. **Outscraper** — set `OUTSCRAPER_API_KEY`; link fetching uses Outscraper automatically and the built-in Playwright fetcher is disabled on serverless hosts. Without the key, the home link tab shows an inline notice pointing to Paste reviews / Upload CSV / sample (and direct API calls return a clear `503` hint).
3. **Access gate** — set `APP_ACCESS_PASSWORD` (and optionally `APP_SESSION_SECRET`); unauthenticated pages redirect to `/access`, APIs return `401`, and a signed `httpOnly` cookie lasts 30 days. Leave it empty for local dev.
4. **Rate limits** — `/api/analyze`, `/api/reviews/fetch` and `/api/access` are limited per IP (`429` + `Retry-After`). They are shared across Vercel instances via **Upstash Redis** if `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set, otherwise via the **Supabase** `check_rate_limit()` RPC, with an in-memory per-instance fallback only if both are unavailable.
5. **Vercel** — import the repo, add env vars, deploy. `vercel.json` pins Functions to Singapore (`sin1`) to match Supabase.
6. **Post-deploy** — test the gate, save/reload a report, PDF download, Outscraper link fetch, rate-limit `429`, PWA install/offline, and mobile layout.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Demo mode · add AI key` in header | Add a key via the header pill, or set `OPENAI_API_KEY` in `.env.local` and restart. Offline demo still works. |
| “No AI key configured” toast/banner | Same as above, or choose **Run offline demo instead**. |
| 401 / 403 from provider | Wrong API key or the key lacks access to that model — check in Settings. |
| 404 from provider | Base URL or model name is wrong (e.g. OpenRouter expects `openai/gpt-4o-mini`). |
| 429 | Rate limit or quota exhausted — wait, check billing, or switch model/provider. |
| “Could not reach the AI provider…” | Check internet/base URL; for Ollama ensure `ollama serve` is running and try `http://localhost:11434/v1`. |
| CSV imports 0 reviews | Include `text`/`review`/`comment` + `rating`/`stars` columns, or use a Google Maps Scraper export with `user_reviews`. |
| Link fetch shows **partial** / only 3–5 reviews | Google's public page only exposes a small sample. Add `OUTSCRAPER_API_KEY` (free tier) to `.env.local` and restart for complete fetching, or upload a CSV. Use the Paste reviews tab as a fallback. |
| “No Chrome, Edge or Chromium browser was found” | Install Google Chrome or Microsoft Edge, or set `REVIEWS_BROWSER_PATH` to the browser executable. Alternatively configure Outscraper or upload a CSV. |
| “That isn't a Google Maps link” | Use a specific place link (e.g. `google.com/maps/place/…` or `maps.app.goo.gl/…`), not a website or social-media link. |
| Outscraper 401/402/429 messages | Check `OUTSCRAPER_API_KEY`, API credits, or wait and retry — the UI shows the specific reason. |
| Link fetch takes long / times out | The built-in fetcher launches Chrome and can take 10–40s. Make sure the app terminal is still running; retry once, or use CSV upload. |
| Port 3000 in use | `npm run dev -- -p 3001` (and `npm run start -- -p 3001` for production). |
| Hydration failed after switching between `npm run start` and `npm run dev` on the same port | A service worker from the earlier production/PWA run can serve stale JS against fresh dev HTML. Dev mode now auto-unregisters it, clears caches and reloads once — just refresh the page (twice at most). If it persists, hard-reload (`Ctrl+Shift+R`), or open DevTools → Application → Service Workers → Unregister, then disable extensions that modify the page. |
| Windows folder permissions / OneDrive sync | If saving to `data/reports` fails, set `REVIEWAUDIT_DATA_DIR` to a writable path such as `C:\Users\<you>\reviewaudit-data`. |
| PDF missing some characters | Built-in PDF fonts sanitise stars/arrows/emoji; custom brand fonts would require registering a `.ttf` in `lib/pdf.tsx`. |
| Redirected to `/access` or API returns `401 Access code required` | The access gate is on (`APP_ACCESS_PASSWORD` is set). Enter the access code, or clear the `ra_access` cookie to re-lock. Locally, leave `APP_ACCESS_PASSWORD` empty to disable the gate. |
| `429 Too many requests` | Per-IP rate limit hit (`/api/analyze`, `/api/reviews/fetch`, `/api/access`). Wait for `Retry-After`, or adjust `RATE_LIMIT_*` env vars. Limits are shared via Upstash if configured, otherwise via Supabase; if both are unavailable it falls back to per-instance memory. |
| `Report storage is not configured` on Vercel | Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the Vercel project and redeploy. Vercel refuses to write reports to its ephemeral filesystem. |
| `Built-in browser fetching isn't available on serverless hosting` | Add `OUTSCRAPER_API_KEY` in Vercel for Google Maps link fetching, or use Paste reviews / Upload CSV. The built-in Playwright fetcher only works locally. |

---

## What this v1 is not (and next steps for selling it)

- **Local single-user tool by default.** Billing and user accounts are not built yet. For hosting, the repo now includes a Supabase storage adapter, an access-code gate, per-IP rate limits and a serverless-safe Outscraper fetch path — see [`docs/deployment.md`](docs/deployment.md).
- **Review acquisition:** paste a Google Maps link (built-in free fetcher for public business details + a small review sample, or Outscraper via API key for complete fetching), upload a CSV, or paste reviews. Next: Google Business Profile OAuth for owners (official, ongoing access), plus a queue for large batch scraping. Built-in scraping depends on Google's public page layout and may change.
- **Monetisation hooks to add next:** a “Buy this report” Stripe Payment Link that gates PDF download, white-label logo/colors per report, competitor comparison (import a second business's reviews), and email delivery of the PDF.
- **Use AI output as a draft.** Keep the disclaimers; verify quotes and claims before sharing. The heuristic demo mode is intentionally simple and not a substitute for the AI analysis.
