import { existsSync } from "node:fs";
import type { BusinessInfo, Review } from "./types";
import { normalizeDate, toRating } from "./stats";

export type ReviewFetchProvider = "outscraper" | "builtin";

export type ReviewFetchMeta = {
  provider: ReviewFetchProvider;
  providerLabel: string;
  sourceUrl: string;
  placeName?: string;
  listedTotal: number | null;
  listedAvg: number | null;
  collected: number;
  partial: boolean;
  warnings: string[];
  fetchedAt: string;
};

export type ReviewFetchResult = {
  business: Partial<BusinessInfo>;
  reviews: Review[];
  meta: ReviewFetchMeta;
};

export class ReviewFetchError extends Error {
  status: number;
  code?: string;
  hint?: string;
  constructor(message: string, status = 502, code?: string, hint?: string) {
    super(message);
    this.name = "ReviewFetchError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

type RawReview = {
  key?: string;
  rating: number | null;
  text: string;
  author?: string;
  date?: string;
  replied?: boolean;
  replyText?: string;
  source?: string;
};

const DEFAULT_FETCH_LIMIT = 100;

export function getReviewFetchLimit(): number {
  const raw = Number(process.env.REVIEWS_FETCH_LIMIT || DEFAULT_FETCH_LIMIT);
  if (!Number.isFinite(raw)) return DEFAULT_FETCH_LIMIT;
  return Math.max(1, Math.min(500, Math.floor(raw)));
}

/** True on Vercel/Lambda-style serverless hosts where launching a local browser is not possible. */
export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY || process.env.CF_PAGES);
}

/** Pick Outscraper when its key is configured; otherwise use the free built-in fetcher. */
export function getReviewFetchProvider(): ReviewFetchProvider {
  const explicit = (process.env.REVIEWS_FETCH_PROVIDER || "").trim().toLowerCase();
  if (explicit === "builtin" || explicit === "free" || explicit === "scrape") return "builtin";
  if (process.env.OUTSCRAPER_API_KEY?.trim()) return "outscraper";
  return "builtin";
}

/** Whether link fetching can work in this runtime (Outscraper key or local built-in browser). */
export function isReviewFetchConfigured(): boolean {
  if (getReviewFetchProvider() === "outscraper") return true;
  return !isServerlessRuntime();
}

// ---------------------------------------------------------------------------
// Google Maps URL validation
// ---------------------------------------------------------------------------

const GOOGLE_HOST_RE = /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/i;

function isAllowedMapsUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  const path = url.pathname || "/";
  if (GOOGLE_HOST_RE.test(host)) {
    return host.startsWith("maps.") || path.startsWith("/maps");
  }
  if (host === "maps.app.goo.gl") return path.length > 1;
  if (host === "goo.gl") return path.startsWith("/maps");
  if (host === "g.page") return path.length > 1;
  return false;
}

/**
 * Validate and normalise a pasted Google Maps link. Accepts full place URLs,
 * google.com/maps links, google.co.uk / google.com.ph variants and share links
 * (maps.app.goo.gl, goo.gl/maps, g.page). Never lets arbitrary URLs through.
 */
export function normalizeGoogleMapsUrl(raw: string): string {
  let input = (raw || "").trim();
  if (!input) {
    throw new ReviewFetchError("Paste a Google Maps link first.", 400, "empty_url");
  }
  // If the user pasted a whole message, pull the first URL out of it.
  const embedded = input.match(/https?:\/\/[^\s]+/i);
  if (embedded) {
    input = embedded[0].replace(/[).,;!?]+$/g, "");
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    input = `https://${input}`;
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ReviewFetchError(
      "That doesn't look like a valid link. Paste a Google Maps URL such as https://maps.google.com/… or https://maps.app.goo.gl/…",
      400,
      "invalid_url",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ReviewFetchError("Only http(s) Google Maps links are supported.", 400, "invalid_protocol");
  }
  if (!isAllowedMapsUrl(url)) {
    throw new ReviewFetchError(
      "That isn't a Google Maps link. Paste a link from Google Maps like https://www.google.com/maps/place/… or a share link like https://maps.app.goo.gl/…",
      400,
      "invalid_host",
    );
  }
  return url.toString();
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function cleanText(value: unknown, max = 8000): string {
  if (value == null) return "";
  return String(value).replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim().slice(0, max);
}

function cleanLine(value: unknown, max = 180): string {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

/** Dedupe, sanitise and assign canonical r1..rN ids. */
export function buildFetchedReviews(raw: RawReview[], limit: number): Review[] {
  const seen = new Set<string>();
  const out: Review[] = [];
  for (const r of raw) {
    if (out.length >= limit) break;
    const text = cleanText(r.text);
    const rating = toRating(r.rating);
    if (!text && rating == null) continue;
    const key =
      cleanLine(r.key, 300).toLowerCase() ||
      `${(r.author ?? "").toLowerCase()}|${r.date ?? ""}|${text.slice(0, 90)}|${rating ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const review: Review = { id: `r${out.length + 1}`, rating, text };
    const author = cleanLine(r.author, 80);
    if (author) review.author = author;
    const date = cleanLine(r.date, 40);
    if (date) review.date = date;
    if (typeof r.replied === "boolean") review.replied = r.replied;
    const replyText = cleanText(r.replyText, 4000);
    if (replyText) review.replyText = replyText;
    review.source = cleanLine(r.source, 40) || "Google";
    out.push(review);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Outscraper provider (full coverage; needs OUTSCRAPER_API_KEY)
// ---------------------------------------------------------------------------

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function pickOutscraperPlace(json: unknown): Record<string, unknown> | null {
  if (!json || typeof json !== "object") return null;
  const data = (json as { data?: unknown }).data;
  const candidates: unknown[] = [];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (Array.isArray(item)) candidates.push(...item);
      else candidates.push(item);
    }
  }
  for (const c of candidates) {
    if (c && typeof c === "object" && Array.isArray((c as Record<string, unknown>).reviews_data)) {
      return c as Record<string, unknown>;
    }
  }
  for (const c of candidates) {
    if (c && typeof c === "object") return c as Record<string, unknown>;
  }
  return null;
}

function outscraperReviewDate(r: Record<string, unknown>): string | undefined {
  const ts = numOrNull(r.review_timestamp);
  if (ts != null && ts > 0) {
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const raw = r.review_datetime_utc ?? r.review_datetime ?? r.review_date;
  if (typeof raw === "string" && raw.trim()) return normalizeDate(raw.trim());
  return undefined;
}

/** Convert one Outscraper place object into ReviewAudit's fetch result shape. */
export function mapOutscraperPlace(
  place: Record<string, unknown>,
  sourceUrl: string,
  requestedLimit: number,
): ReviewFetchResult {
  const name = cleanLine(place.name, 120);
  let category = cleanLine(place.category, 80);
  if (!category) {
    const subtypes = place.subtypes;
    if (Array.isArray(subtypes) && subtypes.length > 0) category = cleanLine(subtypes[0], 80);
    else if (typeof subtypes === "string") category = cleanLine(subtypes.split(",")[0], 80);
  }
  const location = cleanLine(place.full_address ?? place.address, 160);
  const listedTotal = numOrNull(place.reviews);
  const listedAvg = numOrNull(place.rating);

  const rows = Array.isArray(place.reviews_data) ? (place.reviews_data as unknown[]) : [];
  const raw: RawReview[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const replyText = cleanText(r.owner_answer, 4000);
    raw.push({
      key: cleanLine(r.review_id ?? r.reviews_id ?? r.review_link, 300) || undefined,
      rating: toRating(r.review_rating ?? r.rating),
      text: cleanText(r.review_text ?? r.text, 8000),
      author: cleanLine(r.author_title ?? r.author_name ?? r.author, 80),
      date: outscraperReviewDate(r),
      replied: Boolean(replyText),
      replyText: replyText || undefined,
      source: "Google",
    });
  }

  const reviews = buildFetchedReviews(raw, requestedLimit);
  if (reviews.length === 0) {
    throw new ReviewFetchError(
      "Outscraper found this place but returned no reviews. Check that the link points to a specific business with reviews.",
      422,
      "no_reviews",
    );
  }

  const partial = listedTotal != null ? reviews.length < listedTotal : false;
  const warnings: string[] = [];
  if (partial && listedTotal != null) {
    const extra =
      reviews.length >= requestedLimit
        ? ` The fetch limit is ${requestedLimit} reviews (raise REVIEWS_FETCH_LIMIT for more).`
        : "";
    warnings.push(`Collected ${reviews.length.toLocaleString("en-US")} of ${listedTotal.toLocaleString("en-US")} reviews listed on Google.${extra}`);
  }

  const business: Partial<BusinessInfo> = {};
  if (name) business.name = name;
  if (category) business.category = category;
  if (location) business.location = location;
  const link = cleanLine(place.location_link, 500);
  business.mapsUrl = /^https?:\/\//i.test(link) ? link : sourceUrl;

  return {
    business,
    reviews,
    meta: {
      provider: "outscraper",
      providerLabel: "Outscraper",
      sourceUrl,
      placeName: name || undefined,
      listedTotal,
      listedAvg,
      collected: reviews.length,
      partial,
      warnings,
      fetchedAt: new Date().toISOString(),
    },
  };
}

async function fetchWithOutscraper(normalizedUrl: string, limit: number): Promise<ReviewFetchResult> {
  const apiKey = (process.env.OUTSCRAPER_API_KEY || "").trim();
  if (!apiKey) {
    throw new ReviewFetchError(
      "No Outscraper API key configured.",
      400,
      "missing_outscraper_key",
      "Add OUTSCRAPER_API_KEY to .env.local (or your hosting environment) and restart, or use Paste reviews / Upload CSV.",
    );
  }
  const customBase = (process.env.OUTSCRAPER_API_BASE || "").trim().replace(/\/+$/, "");
  const endpoints = customBase
    ? [`${customBase}/google-maps-reviews`]
    : ["https://api.outscraper.cloud/google-maps-reviews", "https://api.app.outscraper.com/maps/reviews-v3"];

  let lastError: ReviewFetchError | null = null;
  for (const endpoint of endpoints) {
    const params = new URLSearchParams({
      query: normalizedUrl,
      reviewsLimit: String(limit),
      async: "false",
      language: "en",
    });
    let res: Response;
    try {
      res = await fetch(`${endpoint}?${params.toString()}`, {
        headers: { "X-API-KEY": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(95000),
        cache: "no-store",
      });
    } catch {
      lastError = new ReviewFetchError(
        "Could not reach Outscraper. Check your internet connection and try again.",
        502,
        "network",
      );
      continue;
    }

    if (res.status === 401 || res.status === 403) {
      throw new ReviewFetchError(
        "Outscraper rejected the API key. Check OUTSCRAPER_API_KEY and restart.",
        502,
        "outscraper_auth",
      );
    }
    if (res.status === 402) {
      throw new ReviewFetchError(
        "Outscraper has no credits left for this API key. Top up your Outscraper plan or upload a CSV instead.",
        502,
        "outscraper_credits",
      );
    }
    if (res.status === 429) {
      throw new ReviewFetchError("Outscraper is rate-limiting requests. Wait a moment and try again.", 502, "rate_limit");
    }
    if (res.status === 404) {
      lastError = new ReviewFetchError("Outscraper endpoint not found.", 502, "outscraper_not_found");
      continue;
    }
    if (!res.ok) {
      lastError = new ReviewFetchError(
        `Outscraper returned an error (${res.status}). Try again, or use the Paste reviews / Upload CSV tabs.`,
        502,
        "outscraper_upstream",
      );
      continue;
    }

    const json: unknown = await res.json().catch(() => null);
    const status = (json as { status?: unknown } | null)?.status;
    if (typeof status === "string" && status.toLowerCase() !== "success") {
      lastError = new ReviewFetchError(
        `Outscraper could not process that link (status: ${status}). Try the Paste reviews or Upload CSV tabs.`,
        502,
        "outscraper_failed",
      );
      continue;
    }
    const place = pickOutscraperPlace(json);
    if (!place) {
      lastError = new ReviewFetchError(
        "Outscraper could not find a business from that link. Make sure it's a specific Google Maps place URL.",
        422,
        "place_not_found",
      );
      continue;
    }
    return mapOutscraperPlace(place, normalizedUrl, limit);
  }
  throw lastError ?? new ReviewFetchError("Outscraper fetch failed. Try again or upload a CSV.", 502, "outscraper_failed");
}

// ---------------------------------------------------------------------------
// Built-in fetcher (free; uses locally installed Chrome/Edge via playwright-core)
// ---------------------------------------------------------------------------

export function findBrowserExecutable(): string | null {
  const configured = [
    process.env.REVIEWS_BROWSER_PATH,
    process.env.CHROME_PATH,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  ].filter((p): p is string => Boolean(p && p.trim()));
  for (const candidate of configured) {
    if (existsSync(candidate)) return candidate;
  }

  const candidates: string[] = [];
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    candidates.push(
      `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
      `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
      local ? `${local}\\Google\\Chrome\\Application\\chrome.exe` : "",
      `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${pf}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/microsoft-edge",
      "/snap/bin/chromium",
    );
  }
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

type BuiltinInfo = {
  name: string;
  category: string;
  location: string;
  listedAvg: number | null;
  listedTotal: number | null;
};

async function fetchWithBuiltin(url: string, limit: number): Promise<ReviewFetchResult> {
  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new ReviewFetchError(
      "No Chrome, Edge or Chromium browser was found on this machine, so the built-in fetcher can't open Google Maps.",
      503,
      "browser_missing",
      "Install Google Chrome or Microsoft Edge, set REVIEWS_BROWSER_PATH to a browser executable, or add OUTSCRAPER_API_KEY for API-based fetching. CSV upload always works.",
    );
  }

  let chromium: typeof import("playwright-core").chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    throw new ReviewFetchError(
      "The built-in review fetcher is unavailable because playwright-core is missing.",
      500,
      "dependency_missing",
      "Run npm install and restart the app.",
    );
  }

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    try {
      browser = await chromium.launch({
        executablePath,
        headless: true,
        args: [
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-extensions",
          "--disable-background-networking",
          "--lang=en-US",
          "--disable-blink-features=AutomationControlled",
        ],
      });
    } catch (error) {
      console.error("Built-in fetcher browser launch failed:", error);
      throw new ReviewFetchError(
        "Could not launch Chrome/Edge to fetch the Google Maps page.",
        502,
        "browser_launch_failed",
        "Make sure Chrome/Edge opens normally, or set REVIEWS_BROWSER_PATH. CSV upload always works.",
      );
    }

    const context = await browser.newContext({
      locale: "en-US",
      viewport: { width: 1280, height: 950 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    } catch {
      throw new ReviewFetchError(
        "Could not open that Google Maps link. Check the link and your internet connection, then try again.",
        502,
        "navigation_failed",
      );
    }
    await page.waitForTimeout(3000);

    // Handle a Google consent page if one appears (mostly EU visitors).
    try {
      const isConsent = page.url().includes("consent.google.");
      const consentBtn = page.locator('button:has-text("Accept all"), button:has-text("Reject all")').first();
      if ((isConsent || (await consentBtn.count()) > 0) && (await consentBtn.count()) > 0) {
        await consentBtn.click({ timeout: 4000 }).catch(() => undefined);
        await page.waitForTimeout(3000);
      }
    } catch {
      // ignore consent handling failures
    }

    // If the link opened a search/map list, open the first place result.
    let hasPlace =
      (await page.locator("h1.DUwDvf").count()) > 0 ||
      (await page.locator('button[role="tab"]:has-text("Reviews")').count()) > 0;
    if (!hasPlace) {
      const firstPlace = page.locator('a[href*="/maps/place/"]').first();
      if ((await firstPlace.count()) > 0) {
        await firstPlace.click({ timeout: 8000 }).catch(() => undefined);
        await page.waitForTimeout(3500);
        hasPlace =
          (await page.locator("h1.DUwDvf").count()) > 0 ||
          (await page.locator('button[role="tab"]:has-text("Reviews")').count()) > 0;
      }
    }
    if (!hasPlace) {
      throw new ReviewFetchError(
        "That link didn't open a single business on Google Maps. Paste the link to the specific restaurant or shop (not a list or a map pin).",
        422,
        "place_not_found",
      );
    }

    const info: BuiltinInfo = await page.evaluate(() => {
      const clean = (s: string | null | undefined) => (s || "").replace(/\s+/g, " ").trim();
      const textOf = (el: Element | null) => clean(el ? el.textContent : "");
      const name =
        textOf(document.querySelector("h1.DUwDvf")) ||
        clean((document.title || "").replace(/\s*-\s*Google Maps.*$/i, ""));
      const category = textOf(document.querySelector("button.DkEaL"));
      const addrEl = document.querySelector('[data-item-id="address"]');
      let location = addrEl ? clean(addrEl.getAttribute("aria-label") || addrEl.textContent) : "";
      location = location.replace(/^Address:\s*/i, "").trim();

      let listedAvg: number | null = null;
      let listedTotal: number | null = null;
      const ratingEl = document.querySelector('.F7nice [aria-label*="star"]');
      if (ratingEl) {
        const m = (ratingEl.getAttribute("aria-label") || "").match(/(\d+(?:\.\d+)?)/);
        if (m) listedAvg = Number(m[1]);
      }
      const countEl = document.querySelector('.F7nice [aria-label*="review"]');
      if (countEl) {
        const m = (countEl.getAttribute("aria-label") || countEl.textContent || "").match(/([\d,]+)/);
        if (m) listedTotal = Number(m[1].replace(/,/g, ""));
      }
      const body = (document.body.innerText || "").replace(/\u00a0/g, " ");
      if (listedTotal == null) {
        const m = body.match(/\b([\d,]+)\s+reviews?\b/i);
        if (m) listedTotal = Number(m[1].replace(/,/g, ""));
      }
      if (listedAvg == null) {
        const m = body.match(/(\d\.\d)\s*\(?[\d,]+\s*\)?/);
        if (m) listedAvg = Number(m[1]);
      }
      return {
        name,
        category,
        location,
        listedAvg: listedAvg != null && Number.isFinite(listedAvg) ? listedAvg : null,
        listedTotal: listedTotal != null && Number.isFinite(listedTotal) ? listedTotal : null,
      };
    });

    // Open the Reviews tab if it isn't already showing review cards.
    if ((await page.locator(".jftiEf").count()) === 0) {
      const tab = page.locator('button[role="tab"]:has-text("Reviews")').first();
      if ((await tab.count()) > 0) {
        await tab.click({ timeout: 8000 }).catch(() => undefined);
        await page.waitForTimeout(4200);
      } else {
        await page.waitForTimeout(2000);
      }
    }

    const collected = new Map<string, RawReview>();
    const deadline = Date.now() + 27000;
    let stagnant = 0;

    for (let round = 0; round < 16; round += 1) {
      if (Date.now() > deadline || collected.size >= limit) break;

      // Expand "More" buttons so long reviews include their full text.
      await page
        .evaluate(() => {
          document.querySelectorAll(".jftiEf .w8nwRe").forEach((btn) => {
            try {
              (btn as HTMLElement).click();
            } catch {
              /* ignore */
            }
          });
        })
        .catch(() => undefined);
      await page.waitForTimeout(160);

      const batch = await page
        .evaluate(() => {
          const cards = Array.from(document.querySelectorAll(".jftiEf"));
          return cards.map((c) => {
            const q = (sel: string) => c.querySelector(sel);
            const txt = (el: Element | null) => (el ? ((el as HTMLElement).innerText || el.textContent || "").replace(/\s+/g, " ").trim() : "");
            const author = txt(q(".d4r55"));
            const ratingLabel = q(".kvMYJc")?.getAttribute("aria-label") || "";
            const rm = ratingLabel.match(/(\d(?:\.\d)?)\s*star/i);
            const textEl = q(".wiI7pd") || q(".MyEned");
            const text = textEl ? ((textEl as HTMLElement).innerText || textEl.textContent || "").trim() : "";
            const date = txt(q(".rsqaWe"));
            const replyEl = q(".CDe7pd");
            let replyText = replyEl ? ((replyEl as HTMLElement).innerText || replyEl.textContent || "").trim() : "";
            replyText = replyText.replace(/^Response from the owner\s*/i, "").trim();
            return {
              key: c.getAttribute("data-review-id") || `${author}|${date}|${text.slice(0, 60)}`,
              author,
              rating: rm ? Number(rm[1]) : null,
              date,
              text,
              replied: Boolean(replyEl),
              replyText,
            };
          });
        })
        .catch(() => [] as RawReview[]);

      let added = 0;
      for (const r of batch) {
        if (!collected.has(r.key || "")) {
          collected.set(r.key || `${r.author}|${r.date}|${r.text.slice(0, 60)}`, { ...r, source: "Google" });
          added += 1;
        }
      }
      if (Date.now() > deadline || collected.size >= limit) break;
      if (added === 0) stagnant += 1;
      else stagnant = 0;
      if (stagnant >= 3) break;

      const scrolled = await page
        .evaluate(() => {
          const sc = Array.from(document.querySelectorAll("div")).find((el) => {
            const cs = getComputedStyle(el);
            return (
              el.scrollHeight > el.clientHeight + 120 &&
              /(auto|scroll)/.test(cs.overflowY) &&
              el.clientHeight > 200 &&
              el.clientWidth > 250
            );
          });
          if (!sc) return false;
          const before = sc.scrollTop;
          sc.scrollTop = Math.min(sc.scrollHeight, sc.scrollTop + Math.max(800, sc.clientHeight * 1.1));
          sc.dispatchEvent(new Event("scroll", { bubbles: true }));
          return sc.scrollTop !== before || sc.scrollHeight > sc.clientHeight;
        })
        .catch(() => false);
      if (!scrolled) break;
      await page.waitForTimeout(round === 0 ? 1300 : 850);
    }

    const reviews = buildFetchedReviews(Array.from(collected.values()), limit);
    if (reviews.length === 0) {
      throw new ReviewFetchError(
        "Google Maps didn't show any reviews on the public page for that link.",
        422,
        "no_reviews",
        "Google sometimes asks for a login or changes its page. For complete review fetching, add OUTSCRAPER_API_KEY (free tier available); CSV upload and pasting always work.",
      );
    }

    const listedTotal = info.listedTotal;
    const partial = listedTotal != null ? reviews.length < listedTotal : true;
    const warnings: string[] = [];
    if (listedTotal != null && partial) {
      warnings.push(
        `Google's public page exposed ${reviews.length} of ${listedTotal.toLocaleString("en-US")} reviews to this anonymous fetch. For complete coverage, add an OUTSCRAPER_API_KEY (free tier available) or upload a CSV export.`,
      );
    } else if (listedTotal == null) {
      warnings.push(
        "Couldn't confirm the total review count from Google Maps, so treat these reviews as a sample. Add OUTSCRAPER_API_KEY for complete fetching.",
      );
    }

    const business: Partial<BusinessInfo> = {};
    if (info.name) business.name = info.name.slice(0, 120);
    if (info.category) business.category = info.category.slice(0, 80);
    if (info.location) business.location = info.location.slice(0, 160);
    business.mapsUrl = url;

    return {
      business,
      reviews,
      meta: {
        provider: "builtin",
        providerLabel: "Google Maps public page",
        sourceUrl: url,
        placeName: info.name || undefined,
        listedTotal,
        listedAvg: info.listedAvg,
        collected: reviews.length,
        partial,
        warnings,
        fetchedAt: new Date().toISOString(),
      },
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

/** Fetch business details + reviews from a pasted Google Maps link. */
export async function fetchGoogleMapsReviews(rawUrl: string): Promise<ReviewFetchResult> {
  const normalized = normalizeGoogleMapsUrl(rawUrl);
  const limit = getReviewFetchLimit();
  const provider = getReviewFetchProvider();
  if (provider === "outscraper") return fetchWithOutscraper(normalized, limit);
  if (isServerlessRuntime()) {
    throw new ReviewFetchError(
      "Built-in browser fetching isn't available on serverless hosting.",
      503,
      "builtin_unavailable",
      "Add OUTSCRAPER_API_KEY in your hosting environment for link fetching, or use Paste reviews / Upload CSV.",
    );
  }
  return fetchWithBuiltin(normalized, limit);
}
