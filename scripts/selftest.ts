/**
 * Dependency-light self test for the parsing, stats and demo-analysis layers.
 * Run with: npm run selftest
 */
import Papa from "papaparse";
import { parseCsvText, parseReviewsText, reviewsToPasteText } from "../lib/parse";
import { computeStats, gradeFromScore, normalizeDate, toRating } from "../lib/stats";
import { heuristicAnalysis } from "../lib/heuristic";
import { buildAnalysisPrompt, parseRawJson } from "../lib/llm";
import { buildFetchedReviews, getReviewFetchProvider, isReviewFetchConfigured, isServerlessRuntime, mapOutscraperPlace, normalizeGoogleMapsUrl, ReviewFetchError } from "../lib/reviews-fetch";
import { createAccessToken, isAccessGateEnabled, isValidAccessCode, safeNextPath, verifyAccessToken } from "../lib/access";
import { getClientIp, getRateLimitRule } from "../lib/rate-limit";
import { getSupabaseConfig, reportToMeta, reportToRow, rowToMeta, storageBackend } from "../lib/store";
import { sampleBusiness, sampleReviews } from "../lib/sample-data";

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function eq<T>(name: string, actual: T, expected: T): void {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// ---------------------------------------------------------------------------
// 1. Stats on the bundled sample
// ---------------------------------------------------------------------------
const stats = computeStats(sampleReviews);
eq("sample total", stats.total, 38);
eq("sample rated", stats.rated, 38);
eq("sample avg", stats.avgRating, 3.8);
eq("sample distribution", stats.distribution, { "1": 4, "2": 4, "3": 4, "4": 9, "5": 17 });
eq("sample positive", stats.positive, 26);
eq("sample neutral", stats.neutral, 4);
eq("sample negative", stats.negative, 8);
eq("sample positivePct", stats.positivePct, 68);
eq("sample negativePct", stats.negativePct, 21);
eq("sample responseRate", stats.responseRate, 53);
eq("sample unrepliedNegative", stats.unrepliedNegative, 6);
eq("sample dateFrom", stats.dateFrom, "2025-11-14");
eq("sample dateTo", stats.dateTo, "2026-11-18");

// ---------------------------------------------------------------------------
// 2. Paste round-trip of the sample
// ---------------------------------------------------------------------------
const pasted = reviewsToPasteText(sampleReviews);
const roundTrip = parseReviewsText(pasted);
eq("paste round-trip count", roundTrip.reviews.length, 38);
check(
  "paste round-trip first review",
  roundTrip.reviews[0].rating === 5 &&
    roundTrip.reviews[0].author === "Megan R." &&
    roundTrip.reviews[0].date === "2025-11-14" &&
    roundTrip.reviews[0].replied === true &&
    roundTrip.reviews[0].text.startsWith("I've been coming here"),
  JSON.stringify(roundTrip.reviews[0]),
);
check(
  "paste round-trip last review",
  roundTrip.reviews[37].rating === 1 &&
    roundTrip.reviews[37].author === "Greg F." &&
    roundTrip.reviews[37].replied === false &&
    roundTrip.reviews[37].text.includes("Overpriced and dismissive"),
  JSON.stringify(roundTrip.reviews[37]),
);
const rtStats = computeStats(roundTrip.reviews);
eq("paste round-trip stats match", rtStats, stats);

// ---------------------------------------------------------------------------
// 3. Other paste formats
// ---------------------------------------------------------------------------
const pipe = parseReviewsText(
  "5 | 2026-08-02 | Jamie | Loved it, will be back\n\n2 | Marcus | Waited 40 minutes past my appointment",
);
eq("pipe row count", pipe.reviews.length, 2);
eq("pipe row 1", [pipe.reviews[0].rating, pipe.reviews[0].date, pipe.reviews[0].author, pipe.reviews[0].text], [5, "2026-08-02", "Jamie", "Loved it, will be back"]);
eq("pipe row 2", [pipe.reviews[1].rating, pipe.reviews[1].author, pipe.reviews[1].text], [2, "Marcus", "Waited 40 minutes past my appointment"]);

const stars = parseReviewsText("★★★★★\nAmazing service and friendly staff\n\n★★☆☆☆\nRude staff and a long wait");
eq("star block ratings", stars.reviews.map((r) => r.rating), [5, 2]);
check("star block text", stars.reviews[0].text === "Amazing service and friendly staff" && stars.reviews[1].text === "Rude staff and a long wait");

const sep = parseReviewsText("5/5 — 2026-01-02 — Ana\nGreat visit\n\n2/5 — 2026-01-03 — Ben — replied: yes\nSlow service");
eq("dash block count", sep.reviews.length, 2);
eq("dash block 2 replied", sep.reviews[1].replied, true);

const json = parseReviewsText(
  JSON.stringify({
    business: { name: "Test Biz", category: "Cafe" },
    reviews: [
      { rating: 5, text: "Lovely place", author: "A", date: "2026-02-01" },
      { rating: 1, text: "Never again", author: "B", replied: false },
    ],
  }),
);
eq("json paste count", json.reviews.length, 2);
eq("json paste business", json.business?.name, "Test Biz");

// ---------------------------------------------------------------------------
// 4. Generic CSV
// ---------------------------------------------------------------------------
const genericCsv = [
  "rating,date,reviewer,text,replied",
  '5,2026-01-02,Ana,"Great, friendly, quick",yes',
  '1,2026-02-03,Ben,"Rude staff, long wait",no',
].join("\n");
const generic = parseCsvText(genericCsv);
eq("generic csv count", generic.reviews.length, 2);
eq("generic csv ratings", generic.reviews.map((r) => r.rating), [5, 1]);
eq("generic csv text with comma", generic.reviews[0].text, "Great, friendly, quick");
eq("generic csv replied", generic.reviews.map((r) => r.replied), [true, false]);

// ---------------------------------------------------------------------------
// 5. Google Maps Scraper (gosom/google-maps-scraper) CSV
// ---------------------------------------------------------------------------
const gosomCsv = Papa.unparse([
  {
    input_id: "1",
    link: "https://www.google.com/maps/place/Test+Cafe",
    title: "Test Cafe",
    category: "Cafe",
    address: "123 Main St, Portland, OR",
    review_count: "3",
    review_rating: "4.5",
    user_reviews: JSON.stringify([
      {
        Name: "Jane D.",
        Rating: 5,
        Description: "Great coffee and friendly staff",
        When: "2 months ago",
        reply_text: "Thanks Jane!",
        review_id: "abc123",
      },
      {
        Name: "Bob",
        Rating: 1,
        Description: "Rude barista and slow service",
        When: "1 month ago",
        reply_text: "",
        posted_at_unix_micros: 1760000000000000,
        review_id: "def456",
      },
    ]),
    user_reviews_extended: JSON.stringify([
      {
        name: "Cara",
        rating: 4,
        description: "Nice place to work",
        published_at: "2026-05-01T10:00:00Z",
        posted_at_unix_micros: 1767225600000000,
      },
    ]),
  },
]);
const gosom = parseCsvText(gosomCsv);
eq("gosom format", gosom.format, "Google Maps Scraper CSV");
eq("gosom business", [gosom.business?.name, gosom.business?.category, gosom.business?.location], ["Test Cafe", "Cafe", "123 Main St, Portland, OR"]);
eq("gosom review count", gosom.reviews.length, 3);
eq("gosom review 1", [gosom.reviews[0].author, gosom.reviews[0].rating, gosom.reviews[0].text, gosom.reviews[0].replied, gosom.reviews[0].replyText], ["Jane D.", 5, "Great coffee and friendly staff", true, "Thanks Jane!"]);
eq("gosom review 2", [gosom.reviews[1].author, gosom.reviews[1].rating, gosom.reviews[1].replied, gosom.reviews[1].date], ["Bob", 1, false, "2025-10-09"]);
eq("gosom review 3", [gosom.reviews[2].author, gosom.reviews[2].rating, gosom.reviews[2].text, gosom.reviews[2].date, gosom.reviews[2].replied], ["Cara", 4, "Nice place to work", "2026-05-01", false]);

let gosomNoReviewsError = "";
try {
  parseCsvText("input_id,title,category,user_reviews\n1,Cafe,Cafe,[]");
} catch (e) {
  gosomNoReviewsError = e instanceof Error ? e.message : "";
}
check("gosom empty reviews gives helpful error", gosomNoReviewsError.includes("user_reviews"));

// ---------------------------------------------------------------------------
// 6. Small helpers
// ---------------------------------------------------------------------------
eq("toRating variants", [toRating("5"), toRating("4/5"), toRating("3 stars"), toRating("x"), toRating(2), toRating(9)], [5, 4, 3, null, 2, null]);
eq("normalizeDate iso", normalizeDate("2026-05-01T10:00:00Z"), "2026-05-01");
eq("normalizeDate relative label", normalizeDate("2 months ago"), "2 months ago");
eq("gradeFromScore", [gradeFromScore(91), gradeFromScore(75), gradeFromScore(50), gradeFromScore(39)], ["A+", "B+", "C-", "F"]);

// ---------------------------------------------------------------------------
// 7. Heuristic demo analysis
// ---------------------------------------------------------------------------
const analysis = heuristicAnalysis(sampleBusiness, sampleReviews, stats);
eq("heuristic grade matches score", analysis.grade, gradeFromScore(analysis.overallScore));
check("heuristic score in range", analysis.overallScore >= 25 && analysis.overallScore <= 98, String(analysis.overallScore));
check("heuristic complaint themes found", analysis.complaints.length >= 3, `got ${analysis.complaints.length}`);
check(
  "heuristic top complaints include billing and staff",
  analysis.complaints.slice(0, 3).some((t) => t.title === "Billing & cost surprises") &&
    analysis.complaints.slice(0, 3).some((t) => t.title === "Rude or dismissive staff"),
  analysis.complaints.map((t) => `${t.title}(${t.mentions})`).join(", "),
);
check("heuristic praise themes found", analysis.praise.length === 3, analysis.praise.map((t) => `${t.title}(${t.mentions})`).join(", "));
eq("heuristic top praise", analysis.praise[0]?.title, "Friendly, caring staff");
eq("heuristic reply count", analysis.replies.length, 3);
check(
  "heuristic replies target negative reviews",
  analysis.replies.every((r) => {
    const rev = sampleReviews.find((x) => x.id === r.reviewId);
    return rev && rev.rating != null && rev.rating <= 2 && rev.replied === false;
  }),
  analysis.replies.map((r) => `${r.reviewId}:${r.reply.slice(0, 24)}`).join(" | "),
);
check("heuristic first action is answering reviews", analysis.actions[0]?.timeframe === "today" && analysis.actions[0].title.includes("Reply to"));
check("heuristic risks include unanswered negatives", analysis.risks.some((r) => r.title === "Unanswered negative reviews"));
const ids = new Set(sampleReviews.map((r) => r.id));
check(
  "heuristic evidence ids are valid",
  [...analysis.complaints, ...analysis.praise].every((t) => t.evidence.every((e) => ids.has(e.reviewId))),
);
const billing = analysis.complaints.find((t) => t.title === "Billing & cost surprises");
check("billing mentions all matching negative/neutral reviews", (billing?.mentions ?? 0) === 7, String(billing?.mentions));
check("executive summary mentions rating", analysis.executiveSummary.includes("3.8★"), analysis.executiveSummary.slice(0, 120));
check("headline non-empty", analysis.headline.length > 10);
check(
  "heuristic sample clean praise stays office-specific",
  analysis.praise.some((t) => t.title === "Clean, modern office"),
  analysis.praise.map((t) => t.title).join(", "),
);
const cafeReviews = [
  { id: "c1", rating: 5, text: "Amazing food with huge sharing portions. The cozy vibe and attentive staff made our meal better." },
  { id: "c2", rating: 2, text: "The pasta was bland and the small portion was disappointing. The room was noisy and cramped.", replied: false },
];
const cafeAnalysis = heuristicAnalysis({ name: "Cafe Test", category: "Restaurant" }, cafeReviews);
check(
  "heuristic restaurant praise includes food and atmosphere",
  cafeAnalysis.praise.some((t) => t.title === "Great food & portions") &&
    cafeAnalysis.praise.some((t) => t.title === "Cozy atmosphere") &&
    !cafeAnalysis.praise.some((t) => t.title === "Clean, modern office"),
  cafeAnalysis.praise.map((t) => t.title).join(", "),
);
check(
  "heuristic restaurant complaint includes food quality",
  cafeAnalysis.complaints.some((t) => t.title === "Food quality & portions"),
  cafeAnalysis.complaints.map((t) => t.title).join(", "),
);
check(
  "heuristic food complaint reply mentions food",
  Boolean(cafeAnalysis.replies[0]?.reply.toLowerCase().includes("food")),
  cafeAnalysis.replies[0]?.reply.slice(0, 100),
);

// ---------------------------------------------------------------------------
// 8. LLM JSON parsing is forgiving about optional / missing fields
// ---------------------------------------------------------------------------
const parsedRaw = parseRawJson(
  JSON.stringify({
    headline: "H",
    overallScore: "48",
    praise: [{ title: "P", evidence: [{ reviewId: "r1" }] }],
    complaints: [{ title: "C", severity: "high", evidence: ["r2", { reviewId: "r3" }, { reviewId: "r3" }] }],
  }),
);
check("raw parse fills missing arrays", parsedRaw.risks.length === 0 && parsedRaw.actions.length === 0 && parsedRaw.replies.length === 0);
check("raw parse keeps partial themes", parsedRaw.praise.length === 1 && parsedRaw.praise[0].fix === "" && parsedRaw.praise[0].impact === "");
check(
  "raw parse accepts string evidence ids",
  parsedRaw.complaints[0].evidence.map((e) => e.reviewId).join(",") === "r2,r3,r3",
  JSON.stringify(parsedRaw.complaints[0].evidence),
);
check("raw parse coerces numeric score", parsedRaw.overallScore === 48);
const fenced = parseRawJson("```json\n" + JSON.stringify({ headline: "Fenced", praise: [], complaints: [], risks: [], actions: [], replies: [] }) + "\n```");
check("raw parse strips code fences", fenced.headline === "Fenced");

// ---------------------------------------------------------------------------
// 9. LLM prompt building
// ---------------------------------------------------------------------------
// Simulate the API route, which reassigns canonical IDs r1..rN before prompting.
const canonicalReviews = sampleReviews.map((r, i) => ({ ...r, id: `r${i + 1}` }));
const prompt = buildAnalysisPrompt(sampleBusiness, canonicalReviews, stats);
check("prompt includes business name", prompt.user.includes("Northside Dental Studio"));
check("prompt includes review ids", prompt.user.includes("[r1]") && prompt.user.includes("[r38]"));
check("prompt includes stats", prompt.user.includes('"avgRating":3.8'));
check("prompt includes schema keys", ["overallScore", "complaints", "replies", "executiveSummary"].every((k) => prompt.system.includes(k)));
check("prompt warns against inventing", prompt.system.includes("NEVER invent"));

// ---------------------------------------------------------------------------
// 10. Google Maps link fetching (URL validation + Outscraper mapping)
// ---------------------------------------------------------------------------
const validLinks: [string, string][] = [
  ["https://www.google.com/maps/place/Bella+Restaurant/data=!4m2!3m1!1s0x0:0x0?hl=en", "/maps/place/Bella"],
  ["maps.google.com/?cid=1234567890", "https://maps.google.com/?cid=1234567890"],
  ["https://maps.app.goo.gl/AbCdEf123", "maps.app.goo.gl/AbCdEf123"],
  ["https://goo.gl/maps/xyz789", "goo.gl/maps/xyz789"],
  ["https://www.google.com.ph/maps/place/Barrio+Fiesta/@14.6,121.0,17z", "google.com.ph/maps/place"],
  ["https://maps.google.co.uk/maps?q=restaurant+london", "google.co.uk"],
  ["Hey, check this place: https://maps.app.goo.gl/ShareLink99 — thoughts?", "maps.app.goo.gl/ShareLink99"],
  ["https://g.page/bella-resto?share", "g.page/bella-resto"],
];
for (const [input, expected] of validLinks) {
  try {
    const normalized = normalizeGoogleMapsUrl(input);
    check(`maps link accepted (${input.slice(0, 42)})`, normalized.includes(expected), normalized);
  } catch (e) {
    check(`maps link accepted (${input.slice(0, 42)})`, false, String(e));
  }
}
const badLinks = [
  "https://example.com/maps/place/foo",
  "https://google.com.evil.com/maps/place/foo",
  "https://www.google.com/search?q=restaurant",
  "javascript:alert(1)",
  "not a link at all",
  "",
];
for (const bad of badLinks) {
  let threw = false;
  try {
    normalizeGoogleMapsUrl(bad);
  } catch (e) {
    threw = e instanceof ReviewFetchError && e.status === 400;
  }
  check(`maps link rejected (${bad || "empty"})`, threw);
}

const outscraperPlace = {
  name: "Bella's Restaurant",
  category: "Filipino restaurant",
  full_address: "123 Ayala Ave, Makati",
  rating: 4.5,
  reviews: 90,
  location_link: "https://www.google.com/maps/place/Bella",
  reviews_data: [
    {
      review_id: "a1",
      author_title: "Maria",
      review_text: "Great chicken inasal and friendly staff!",
      review_rating: 5,
      review_timestamp: 1760000000,
      owner_answer: "Thank you Maria!",
    },
    {
      review_id: "a2",
      author_title: "Jose",
      review_text: "Long wait but the BBQ chicken was worth it.",
      review_rating: 3,
      review_datetime_utc: "10/15/2025 12:00:00",
      owner_answer: null,
    },
    { review_id: "a1", author_title: "Maria", review_text: "duplicate should be dropped", review_rating: 5 },
  ],
};
const mapped = mapOutscraperPlace(outscraperPlace, "https://maps.google.com/place/bella", 100);
eq("outscraper business", [mapped.business.name, mapped.business.category, mapped.business.location], ["Bella's Restaurant", "Filipino restaurant", "123 Ayala Ave, Makati"]);
eq("outscraper maps link", mapped.business.mapsUrl, "https://www.google.com/maps/place/Bella");
eq("outscraper review count after dedupe", mapped.reviews.length, 2);
eq("outscraper first review", [mapped.reviews[0].id, mapped.reviews[0].rating, mapped.reviews[0].author, mapped.reviews[0].replied, mapped.reviews[0].replyText], ["r1", 5, "Maria", true, "Thank you Maria!"]);
eq("outscraper first review date", mapped.reviews[0].date, new Date(1760000000 * 1000).toISOString().slice(0, 10));
eq("outscraper second review", [mapped.reviews[1].id, mapped.reviews[1].rating, mapped.reviews[1].author, mapped.reviews[1].replied], ["r2", 3, "Jose", false]);
check("outscraper second review date parsed", (mapped.reviews[1].date ?? "").startsWith("2025-10-15"), String(mapped.reviews[1].date));
eq("outscraper meta totals", [mapped.meta.provider, mapped.meta.listedTotal, mapped.meta.listedAvg, mapped.meta.collected, mapped.meta.partial], ["outscraper", 90, 4.5, 2, true]);
check("outscraper partial warning", mapped.meta.warnings[0]?.includes("2 of 90"), JSON.stringify(mapped.meta.warnings));
const limited = mapOutscraperPlace(outscraperPlace, "https://maps.google.com/place/bella", 1);
eq("outscraper limit respected", limited.reviews.length, 1);
check("outscraper limit warning mentions fetch limit", limited.meta.warnings[0]?.includes("fetch limit is 1"), JSON.stringify(limited.meta.warnings));
const cleanedFetched = buildFetchedReviews(
  [
    { key: "k1", rating: 5, text: "  Loved it  ", author: " Ana " },
    { key: "k1", rating: 5, text: "duplicate" },
    { key: "", rating: 2, text: "", author: "RatingOnly" },
    { key: "", rating: null, text: "", author: "Empty" },
  ],
  10,
);
eq("buildFetchedReviews cleans + dedupes + keeps rating-only", cleanedFetched.map((r) => [r.id, r.rating, r.author, r.text]), [["r1", 5, "Ana", "Loved it"], ["r2", 2, "RatingOnly", ""]]);

// ---------------------------------------------------------------------------
// 10. Deployment helpers: access gate, rate-limit rules, Supabase row mapping
// ---------------------------------------------------------------------------
function withEnv(vars: Record<string, string | undefined>, fn: () => void): void {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(prev)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

withEnv({ APP_ACCESS_PASSWORD: "secret-code", APP_SESSION_SECRET: "signing-secret" }, () => {
  check("access gate enabled when password set", isAccessGateEnabled());
  const token = createAccessToken(1_800_000_000_000);
  check("access token verifies", verifyAccessToken(token, 1_800_000_000_000 + 1000));
  const tampered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
  check("access token rejects tampering", !verifyAccessToken(tampered, 1_800_000_000_000 + 1000));
  check(
    "access token expires",
    !verifyAccessToken(createAccessToken(1_800_000_000_000), 1_800_000_000_000 + 31 * 24 * 60 * 60 * 1000),
  );
  check("access code compares safely", isValidAccessCode(" secret-code ") && !isValidAccessCode("wrong"));
});
withEnv({ APP_ACCESS_PASSWORD: undefined, APP_SESSION_SECRET: undefined }, () => {
  check("access gate disabled without password", !isAccessGateEnabled());
});
eq(
  "safeNextPath blocks open redirects",
  [
    safeNextPath("/report/ra-abc"),
    safeNextPath("//evil.com"),
    safeNextPath("https://evil.com"),
    safeNextPath("/api/analyze"),
    safeNextPath("/access?x=1"),
    safeNextPath(null),
  ],
  ["/report/ra-abc", "/", "/", "/", "/", "/"],
);

withEnv({ RATE_LIMIT_ANALYZE_MAX: "3", RATE_LIMIT_ANALYZE_WINDOW_SEC: "60" }, () => {
  eq("rate limit env override", getRateLimitRule("analyze"), { limit: 3, windowSec: 60 });
});
withEnv(
  {
    RATE_LIMIT_ANALYZE_MAX: undefined,
    RATE_LIMIT_ANALYZE_WINDOW_SEC: undefined,
    RATE_LIMIT_FETCH_MAX: undefined,
    RATE_LIMIT_FETCH_WINDOW_SEC: undefined,
    RATE_LIMIT_ACCESS_MAX: undefined,
    RATE_LIMIT_ACCESS_WINDOW_SEC: undefined,
  },
  () => {
    eq(
      "rate limit defaults",
      [getRateLimitRule("analyze"), getRateLimitRule("fetch"), getRateLimitRule("access")],
      [
        { limit: 10, windowSec: 600 },
        { limit: 8, windowSec: 600 },
        { limit: 15, windowSec: 900 },
      ],
    );
  },
);
eq("client ip from x-forwarded-for", getClientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })), "203.0.113.9");
eq("client ip fallback unknown", getClientIp(new Headers()), "unknown");

const testReport = {
  id: "ra-test123456",
  createdAt: "2026-01-01T00:00:00.000Z",
  engine: "demo" as const,
  model: "heuristic-demo",
  business: sampleBusiness,
  stats,
  analysis,
  reviews: sampleReviews,
};
const row = reportToRow(testReport);
eq(
  "reportToRow maps metadata",
  [row.id, row.business_name, row.category, row.score, row.grade, row.engine, row.total, row.avg_rating],
  [testReport.id, sampleBusiness.name, sampleBusiness.category ?? null, analysis.overallScore, analysis.grade, "demo", stats.total, stats.avgRating],
);
eq("rowToMeta round-trip", rowToMeta(row), reportToMeta(testReport));
withEnv({ SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, () => {
  eq("storage backend local by default", storageBackend(), "local");
});
withEnv({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" }, () => {
  eq("storage backend supabase when configured", storageBackend(), "supabase");
  eq("supabase config table default", getSupabaseConfig()?.table, "reports");
});
let partialSupabaseThrew = false;
try {
  withEnv({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: undefined }, () => getSupabaseConfig());
} catch {
  partialSupabaseThrew = true;
}
check("partial supabase config throws", partialSupabaseThrew);

withEnv({ VERCEL: "1" }, () => check("serverless runtime detected on Vercel", isServerlessRuntime()));
withEnv({ VERCEL: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined, NETLIFY: undefined, CF_PAGES: undefined }, () => {
  check("serverless runtime false locally", !isServerlessRuntime());
});
withEnv({ REVIEWS_FETCH_PROVIDER: undefined, OUTSCRAPER_API_KEY: "test-key" }, () => {
  eq("fetch provider uses outscraper when key set", getReviewFetchProvider(), "outscraper");
});
withEnv(
  {
    VERCEL: undefined,
    AWS_LAMBDA_FUNCTION_NAME: undefined,
    NETLIFY: undefined,
    CF_PAGES: undefined,
    OUTSCRAPER_API_KEY: undefined,
    REVIEWS_FETCH_PROVIDER: undefined,
  },
  () => {
    check("link fetch configured locally without an Outscraper key", isReviewFetchConfigured());
  },
);
withEnv({ VERCEL: "1", OUTSCRAPER_API_KEY: undefined, REVIEWS_FETCH_PROVIDER: undefined }, () => {
  check("link fetch unavailable on serverless without an Outscraper key", !isReviewFetchConfigured());
});
withEnv({ VERCEL: "1", OUTSCRAPER_API_KEY: "test-key", REVIEWS_FETCH_PROVIDER: undefined }, () => {
  check("link fetch available on serverless with an Outscraper key", isReviewFetchConfigured());
});

console.log("");
console.log("Heuristic demo summary for the bundled sample:");
console.log(`  Score: ${analysis.overallScore}/100 (${analysis.grade})`);
console.log(`  Headline: ${analysis.headline}`);
console.log(`  Complaints: ${analysis.complaints.map((t) => `${t.title} (${t.mentions}, ${t.sharePct}%, ${t.severity})`).join("; ")}`);
console.log(`  Praise: ${analysis.praise.map((t) => `${t.title} (${t.mentions}, ${t.sharePct}%)`).join("; ")}`);
console.log(`  Replies for: ${analysis.replies.map((r) => r.reviewId).join(", ")}`);
console.log(`  Risks: ${analysis.risks.map((r) => r.title).join("; ")}`);
console.log("");

if (failures.length > 0) {
  console.error(`${failures.length} check(s) failed, ${passed} passed.`);
  process.exit(1);
}
console.log(`All ${passed} self-test checks passed.`);
