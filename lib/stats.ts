import type { ComputedStats, RatingDistribution, Review } from "./types";

export function toRating(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value >= 1 && value <= 5 ? Math.round(value) : null;
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    const m = s.match(/^([1-5])(?:\.\d+)?(?:\s*(?:\/\s*5|out of 5|stars?|★|⭐))?$/i);
    if (m) return Number(m[1]);
    const n = Number(s);
    if (Number.isFinite(n) && n >= 1 && n <= 5) return Math.round(n);
  }
  return null;
}

/** Normalises anything date-like to YYYY-MM-DD when it parses, otherwise returns the raw label. */
export function normalizeDate(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Heuristic: treat as unix micros, millis or seconds.
    let ms = value;
    if (value > 1e14) ms = value / 1000; // microseconds
    else if (value < 1e11) ms = value * 1000; // seconds
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(s)) return s.length === 7 ? `${s}-01` : s;
  // Avoid Date.parse turning plain numbers or short junk into dates.
  if (/^\d+$/.test(s)) return s;
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const year = d.getUTCFullYear();
    if (year >= 2000 && year <= 2035) return d.toISOString().slice(0, 10);
  }
  return s; // e.g. "2 months ago"
}

function isoOnly(date?: string): string | null {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

export function computeStats(reviews: Review[]): ComputedStats {
  const distribution: RatingDistribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let rated = 0;
  let sum = 0;

  let hasReplyInfo = false;
  let replied = 0;
  let unrepliedNegative = 0;

  const dates: string[] = [];

  for (const r of reviews) {
    const rating = toRating(r.rating);
    if (rating != null) {
      rated += 1;
      sum += rating;
      distribution[String(rating) as keyof RatingDistribution] += 1;
    }
    if (typeof r.replied === "boolean") {
      hasReplyInfo = true;
      if (r.replied) replied += 1;
      if (!r.replied && rating != null && rating <= 2) unrepliedNegative += 1;
    }
    const iso = isoOnly(r.date);
    if (iso) dates.push(iso);
  }

  const total = reviews.length;
  const positive = distribution["4"] + distribution["5"];
  const neutral = distribution["3"];
  const negative = distribution["1"] + distribution["2"];
  const pct = (n: number) => (rated > 0 ? Math.round((n / rated) * 100) : 0);
  dates.sort();

  return {
    total,
    rated,
    avgRating: rated > 0 ? Math.round((sum / rated) * 10) / 10 : null,
    distribution,
    positive,
    neutral,
    negative,
    positivePct: pct(positive),
    neutralPct: pct(neutral),
    negativePct: pct(negative),
    repliedCount: hasReplyInfo ? replied : null,
    responseRate: hasReplyInfo && total > 0 ? Math.round((replied / total) * 100) : null,
    unrepliedNegative: hasReplyInfo ? unrepliedNegative : null,
    dateFrom: dates[0] ?? null,
    dateTo: dates[dates.length - 1] ?? null,
  };
}

export function gradeFromScore(score: number): string {
  if (score >= 90) return "A+";
  if (score >= 85) return "A";
  if (score >= 80) return "A-";
  if (score >= 75) return "B+";
  if (score >= 70) return "B";
  if (score >= 65) return "B-";
  if (score >= 60) return "C+";
  if (score >= 55) return "C";
  if (score >= 50) return "C-";
  if (score >= 40) return "D";
  return "F";
}

/** Base used when turning a theme's evidence count into a "share of reviews" percentage. */
export function shareBase(stats: ComputedStats, kind: "praise" | "complaint"): number {
  if (kind === "complaint") {
    const atRisk = stats.negative + stats.neutral + (stats.total - stats.rated);
    return atRisk > 0 ? atRisk : stats.total;
  }
  const happy = stats.positive > 0 ? stats.positive : stats.rated === 0 ? stats.total : 0;
  return happy > 0 ? happy : stats.total;
}
