import Papa from "papaparse";
import type { BusinessInfo, Review } from "./types";
import { normalizeDate, toRating } from "./stats";

export type ParseResult = {
  reviews: Review[];
  business?: Partial<BusinessInfo>;
  format: string;
  warnings: string[];
};

type RawReview = Omit<Review, "id">;

const MAX_TEXT = 8000;

function cleanText(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);
}

function cleanLine(value: unknown, max = 160): string | undefined {
  if (value == null) return undefined;
  const s = String(value).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : undefined;
}

function assignIds(raw: RawReview[]): Review[] {
  return raw.map((r, i) => {
    const review: Review = { id: `r${i + 1}`, rating: toRating(r.rating), text: cleanText(r.text) };
    if (r.author) review.author = cleanLine(r.author, 80);
    if (r.date) review.date = cleanLine(r.date, 40);
    if (typeof r.replied === "boolean") review.replied = r.replied;
    if (r.replyText) review.replyText = cleanText(r.replyText);
    if (r.source) review.source = cleanLine(r.source, 40);
    return review;
  });
}

function pickKey(source: Record<string, unknown>, candidates: string[]): string | undefined {
  const map = new Map<string, string>();
  for (const k of Object.keys(source)) map.set(k.toLowerCase().trim(), k);
  for (const c of candidates) {
    const k = map.get(c);
    if (k !== undefined) return k;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Google Maps Scraper (gosom/google-maps-scraper) CSV support
// ---------------------------------------------------------------------------

function parseJsonArrayCell(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  const s = value.trim();
  if (!s || s === "[]" || s === "null") return [];
  try {
    const parsed = JSON.parse(s);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function gosomDate(o: Record<string, unknown>): string | undefined {
  const published = o.published_at ?? o.publishedAt;
  if (published) {
    const d = normalizeDate(published);
    if (d) return d;
  }
  const micros = o.posted_at_unix_micros ?? o.postedAtUnixMicros ?? o.updated_at_unix_micros;
  if (typeof micros === "number" && micros > 0) {
    return new Date(micros / 1000).toISOString().slice(0, 10);
  }
  if (typeof micros === "string" && /^\d{10,}$/.test(micros)) {
    const n = Number(micros);
    if (Number.isFinite(n) && n > 0) return new Date(n / 1000).toISOString().slice(0, 10);
  }
  const when = o.When ?? o.when;
  if (when) return normalizeDate(when);
  return undefined;
}

function gosomReviewToRaw(o: unknown): RawReview | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const text = cleanText(
    r.Description ?? r.description ?? r.text_translated ?? r.textTranslated ?? r.text_original ?? r.textOriginal ?? r.text ?? r.review_text ?? "",
  );
  const rawRating = r.Rating ?? r.rating ?? r.rating_float ?? r.ratingFloat;
  const rating = toRating(rawRating);
  if (!text && rating == null) return null;

  const author = cleanLine(r.Name ?? r.name ?? r.author ?? r.reviewer ?? r.author_name, 80);
  const replyText = cleanText(r.reply_text ?? r.replyText ?? r.response ?? r.owner_reply ?? r.reply ?? "");
  const replied = typeof r.replied === "boolean" ? r.replied : Boolean(replyText);

  return {
    rating,
    text,
    author,
    date: gosomDate(r),
    replied,
    replyText: replyText || undefined,
    source: cleanLine(r.source, 40) ?? "Google",
  };
}

function parseGosomCsv(rows: Record<string, unknown>[]): ParseResult {
  const warnings: string[] = [];
  const seen = new Map<string, RawReview>();
  let chosen: Record<string, unknown> | null = null;
  let businessesWithReviews = 0;

  for (const row of rows) {
    const direct = parseJsonArrayCell(row["user_reviews"]);
    const extended = parseJsonArrayCell(row["user_reviews_extended"]);
    const all = [...direct, ...extended];
    const mapped: { raw: RawReview; src: Record<string, unknown> }[] = [];
    for (const item of all) {
      const raw = gosomReviewToRaw(item);
      if (raw && item && typeof item === "object") mapped.push({ raw, src: item as Record<string, unknown> });
    }
    if (mapped.length === 0) continue;
    businessesWithReviews += 1;
    if (chosen) continue;
    chosen = row;
    mapped.forEach(({ raw: rev, src }, i) => {
      const key = String(src.review_id ?? src.reviewId ?? `${rev.author ?? ""}|${rev.date ?? ""}|${rev.text.slice(0, 60)}|${i}`);
      if (!seen.has(key)) seen.set(key, rev);
    });
  }

  if (!chosen) {
    throw new Error(
      "This looks like a Google Maps Scraper CSV, but no reviews were found in user_reviews. " +
        "Re-run the scraper with -extra-reviews (detailed mode) or use the paste tab instead.",
    );
  }

  const business: Partial<BusinessInfo> = {};
  const title = cleanLine(chosen["title"] ?? chosen["Title"], 120);
  if (title) business.name = title;
  const category = cleanLine(chosen["category"] ?? chosen["Category"], 80);
  if (category) business.category = category;
  const address = cleanLine(chosen["address"] ?? chosen["Address"], 140);
  if (address) business.location = address;
  const link = cleanLine(chosen["link"] ?? chosen["Link"], 400);
  if (link && /^https?:\/\//i.test(link)) business.mapsUrl = link;

  if (businessesWithReviews > 1) {
    warnings.push(
      `This CSV contains ${businessesWithReviews} businesses with reviews. We imported the first one (${business.name ?? "unnamed"}). ` +
        "Export one business per CSV to audit the others, or paste their reviews in the Paste tab.",
    );
  }
  const collection = chosen["review_collection"];
  if (typeof collection === "string" && /limited|partial/i.test(collection)) {
    warnings.push(
      "The scraper reports that Google only served a partial sample of reviews for this business. Treat the report as a sample, not the full review history.",
    );
  }

  const reviews = assignIds([...seen.values()]);
  return { reviews, business, format: "Google Maps Scraper CSV", warnings };
}

// ---------------------------------------------------------------------------
// Generic CSV support
// ---------------------------------------------------------------------------

function parseBooleanCell(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value == null) return undefined;
  const s = String(value).trim().toLowerCase();
  if (!s) return undefined;
  if (["yes", "y", "true", "1", "replied"].includes(s)) return true;
  if (["no", "n", "false", "0", "none"].includes(s)) return false;
  return undefined;
}

function parseGenericCsv(rows: Record<string, unknown>[]): ParseResult {
  const headers = Object.keys(rows[0] ?? {});
  const ratingKey = pickKey(rows[0] ?? {}, ["rating", "review_rating", "stars", "star_rating", "star", "score", "rating_float", "rate"]);
  const textKey = pickKey(rows[0] ?? {}, ["text", "review", "review_text", "reviewtext", "comment", "comments", "content", "body", "description", "review_body", "review_content", "quote"]);
  const authorKey = pickKey(rows[0] ?? {}, ["author", "reviewer", "name", "user", "customer", "author_name", "reviewer_name", "username", "by"]);
  const dateKey = pickKey(rows[0] ?? {}, ["date", "review_date", "when", "published_at", "published", "time", "created_at", "posted_at", "timestamp", "datetime"]);
  const replyKey = pickKey(rows[0] ?? {}, ["reply_text", "owner_reply", "reply", "response", "owner_response", "response_text"]);
  const repliedKey = pickKey(rows[0] ?? {}, ["replied", "owner_replied", "has_reply", "is_replied"]);
  const sourceKey = pickKey(rows[0] ?? {}, ["source", "platform", "origin"]);

  if (!ratingKey && !textKey) {
    throw new Error(
      "We couldn't find review columns in this CSV. Include at least a text column (text, review, comment, content) " +
        "and ideally rating, date, author/reviewer and replied columns — or upload a Google Maps Scraper CSV with user_reviews.",
    );
  }

  const warnings: string[] = [];
  if (headers.length === 1) warnings.push("Only one column was detected — check that the CSV is comma-separated.");

  const raw: RawReview[] = [];
  for (const row of rows) {
    const text = cleanText(textKey ? row[textKey] : "");
    const rating = ratingKey ? toRating(row[ratingKey]) : null;
    if (!text && rating == null) continue;

    let replied: boolean | undefined;
    let replyText: string | undefined;
    if (replyKey) {
      const reply = cleanText(row[replyKey]);
      replied = Boolean(reply);
      if (reply) replyText = reply;
    } else if (repliedKey) {
      replied = parseBooleanCell(row[repliedKey]);
    }

    raw.push({
      rating,
      text,
      author: authorKey ? cleanLine(row[authorKey], 80) : undefined,
      date: dateKey ? normalizeDate(row[dateKey]) : undefined,
      replied,
      replyText,
      source: sourceKey ? cleanLine(row[sourceKey], 40) : undefined,
    });
  }

  if (raw.length === 0) throw new Error("No usable reviews were found in that CSV.");
  return { reviews: assignIds(raw), format: "CSV upload", warnings };
}

/** Parse a CSV containing either Google Maps Scraper output or generic review rows. */
export function parseCsvText(csv: string): ParseResult {
  const input = csv.replace(/^\uFEFF/, "").trim();
  if (!input) throw new Error("The CSV file is empty.");

  const parsed = Papa.parse<Record<string, unknown>>(input, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const rows = (parsed.data ?? []).filter((r) => r && Object.values(r).some((v) => String(v ?? "").trim() !== ""));
  if (rows.length === 0) {
    throw new Error(parsed.errors[0]?.message ? `Could not read CSV: ${parsed.errors[0].message}` : "The CSV has a header but no rows.");
  }

  const headers = Object.keys(rows[0]).map((h) => h.toLowerCase().trim());
  const isGosom = headers.includes("user_reviews") || headers.includes("user_reviews_extended") || (headers.includes("input_id") && headers.includes("title"));
  if (isGosom) return parseGosomCsv(rows);
  return parseGenericCsv(rows);
}

// ---------------------------------------------------------------------------
// Pasted text / JSON support
// ---------------------------------------------------------------------------

const MONTH_WORD =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const DATE_HINT = new RegExp(
  `(?:\\b(?:19|20)\\d{2}\\b|\\b${MONTH_WORD}\\b|\\b\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}\\b|\\b\\d+\\s+(?:day|week|month|year)s?\\s+ago\\b|\\byesterday\\b|\\btoday\\b)`,
  "i",
);

const REPLY_HINT = /^(?:owner\s+)?replied\s*[:=]?\s*(yes|no|true|false|y|n)$/i;

function stripLeadSeparators(s: string): string {
  return s.replace(/^[\s|·•—–,:;/\-]+/, "").trim();
}

/** A plausible author/name token ("Megan R.", "Dana P.", "Jamie"). Rejects prose and dates. */
function looksLikeAuthorToken(token: string): boolean {
  const t = token.trim();
  if (!t || t.length > 60) return false;
  if (t.split(/\s+/).length > 5) return false;
  if (/[!?]$/.test(t) || /\.\.\.$/.test(t) || /\.\s/.test(t)) return false;
  // Allow trailing initials like "Megan R." but not a sentence ending in a word + period.
  if (/\.$/.test(t) && !/(?:^|\s)[A-Za-z]\.$/.test(t)) return false;
  if (/^\d/.test(t) || DATE_HINT.test(t)) return false;
  if (/[|]/.test(t)) return false;
  return true;
}

function extractRating(line: string): { rating: number | null; rest: string; matched: boolean } {
  // Star glyph clusters, e.g. ★★★☆☆ or ★⭐⭐⭐⭐
  const stars = line.match(/([★⭐]{1,5})([☆]{0,5})/);
  if (stars) {
    const filled = stars[1].length;
    const hollow = stars[2]?.length ?? 0;
    const total = filled + hollow;
    if (total >= 1 && total <= 5 && (total === 5 || hollow === 0 || filled + hollow <= 5)) {
      // Require either a full 5-star scale or only filled stars (e.g. "★★★★☆" / "★★★")
      if (hollow === 0 || total === 5) {
        return {
          rating: Math.min(5, filled),
          rest: stripLeadSeparators(line.replace(stars[0], " ")),
          matched: true,
        };
      }
    }
  }
  const slash = line.match(/\b([1-5])\s*(?:\/\s*5|out of 5|stars?|star)\b/i);
  if (slash) {
    return {
      rating: Number(slash[1]),
      rest: stripLeadSeparators(line.replace(slash[0], " ")),
      matched: true,
    };
  }
  const labelled = line.match(/\b(?:rating|stars?)\s*[:=#-]?\s*([1-5])\b/i);
  if (labelled) {
    return {
      rating: Number(labelled[1]),
      rest: stripLeadSeparators(line.replace(labelled[0], " ")),
      matched: true,
    };
  }
  const bare = line.match(/^([1-5])(?:\s*(?:[|·•—–,]|\/\s*5)\s*|\s*$)(.*)$/);
  if (bare) {
    return { rating: Number(bare[1]), rest: stripLeadSeparators(bare[2]), matched: true };
  }
  return { rating: null, rest: line, matched: false };
}

function parseHeaderMeta(rest: string): { author?: string; date?: string; replied?: boolean; leftover: string } {
  const tokens = rest
    .split(/\s*[|·•]\s*|\s+[—–]\s+|\s+-\s+|\s*,\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  let author: string | undefined;
  let date: string | undefined;
  let replied: boolean | undefined;
  const leftoverParts: string[] = [];

  for (const token of tokens) {
    const rep = token.match(REPLY_HINT);
    if (rep) {
      replied = /^(?:yes|true|y)$/i.test(rep[1]);
      continue;
    }
    if (!date && DATE_HINT.test(token) && token.length <= 40) {
      date = normalizeDate(token);
      continue;
    }
    if (!author && looksLikeAuthorToken(token)) {
      author = token;
      continue;
    }
    leftoverParts.push(token);
  }
  return { author, date, replied, leftover: leftoverParts.join(" | ") };
}

function parseBlock(block: string): RawReview | null {
  const lines = block
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l, i, arr) => !(l.trim() === "" && (i === 0 || i === arr.length - 1)));
  const joined = lines.join("\n").trim();
  if (!joined) return null;
  if (/^#{1,6}\s/.test(joined) && lines.length === 1) return null; // markdown heading

  // Single line with pipes: rating | date | author | text
  if (lines.length === 1 && joined.includes("|")) {
    const parts = joined.split("|").map((p) => p.trim());
    const rating = toRating(parts[0]);
    if (rating != null) {
      let author: string | undefined;
      let date: string | undefined;
      let replied: boolean | undefined;
      let i = 1;
      const textParts: string[] = [];
      let inText = false;
      while (i < parts.length) {
        const part = parts[i];
        const rep = part.match(REPLY_HINT);
        if (!inText && rep) {
          replied = /^(?:yes|true|y)$/i.test(rep[1]);
        } else if (!inText && !date && DATE_HINT.test(part) && part.length <= 40 && i < parts.length - 1) {
          date = normalizeDate(part);
        } else if (!inText && !author && looksLikeAuthorToken(part) && i < parts.length - 1) {
          author = part;
        } else {
          inText = true;
          textParts.push(part);
        }
        i += 1;
      }
      const text = cleanText(textParts.join(" | "));
      if (text || rating != null) return { rating, text, author, date, replied };
    }
    // Header-looking row such as "rating | date | reviewer | text"
    if (/^rating\b/i.test(joined) && /(review|text|comment)/i.test(joined)) return null;
  }

  // Multi-line block with a rating header on the first line
  if (lines.length > 1) {
    const first = lines[0].trim();
    const extracted = extractRating(first);
    const rest = extracted.rest;
    if (extracted.matched && rest.length <= 110) {
      const meta = parseHeaderMeta(rest);
      const body = cleanText([meta.leftover, ...lines.slice(1)].filter(Boolean).join("\n"));
      if (body || extracted.rating != null) {
        return { rating: extracted.rating, text: body, author: meta.author, date: meta.date, replied: meta.replied };
      }
    }
  }

  // Fallback: scan the whole block for a rating and keep everything as text.
  const extracted = extractRating(joined);
  const text = cleanText(extracted.matched && extracted.rest ? extracted.rest : joined);
  return { rating: extracted.rating, text };
}

function genericObjectToRaw(o: unknown): RawReview | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const ratingKey = pickKey(r, ["rating", "stars", "star_rating", "review_rating", "score", "rating_float", "Rating"]);
  const textKey = pickKey(r, ["text", "review", "review_text", "reviewText", "comment", "content", "body", "description", "Description", "text_translated", "text_original", "quote"]);
  const authorKey = pickKey(r, ["author", "reviewer", "name", "Name", "user", "customer", "author_name", "reviewer_name"]);
  const dateKey = pickKey(r, ["date", "when", "When", "published_at", "publishedAt", "created_at", "time", "posted_at_unix_micros"]);
  const replyKey = pickKey(r, ["reply_text", "replyText", "reply", "response", "owner_reply", "owner_response"]);
  const repliedKey = pickKey(r, ["replied", "owner_replied", "has_reply"]);

  const text = cleanText(textKey ? r[textKey] : "");
  const rating = ratingKey ? toRating(r[ratingKey]) : null;
  if (!text && rating == null) return null;

  const reply = replyKey ? cleanText(r[replyKey]) : "";
  let replied: boolean | undefined = replyKey ? Boolean(reply) : undefined;
  if (repliedKey && typeof r[repliedKey] === "boolean") replied = r[repliedKey] as boolean;

  let date: string | undefined;
  if (dateKey) {
    const rawDate = r[dateKey];
    if (dateKey.toLowerCase().includes("micros") && typeof rawDate === "number" && rawDate > 1e14) {
      date = new Date(rawDate / 1000).toISOString().slice(0, 10);
    } else {
      date = normalizeDate(rawDate);
    }
  }

  return {
    rating,
    text,
    author: authorKey ? cleanLine(r[authorKey], 80) : undefined,
    date,
    replied,
    replyText: reply || undefined,
    source: cleanLine(r["source"] ?? r["platform"], 40),
  };
}

/** Parse pasted reviews: blocks, pipe rows, JSON, star headers or natural text. */
export function parseReviewsText(input: string): ParseResult {
  const text = input.replace(/^\uFEFF/, "").trim();
  if (!text) throw new Error("Paste some reviews first — or load the sample reviews.");

  const warnings: string[] = [];

  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const json = JSON.parse(text) as unknown;
      const arr = Array.isArray(json)
        ? json
        : (json as Record<string, unknown>)?.reviews ?? (json as Record<string, unknown>)?.user_reviews ?? (json as Record<string, unknown>)?.data;
      if (!Array.isArray(arr)) throw new Error("JSON must be an array of review objects (or { reviews: [...] }).");
      const raw = arr.map(genericObjectToRaw).filter((x): x is RawReview => x !== null);
      if (raw.length === 0) throw new Error("No reviews with a rating or text were found in that JSON.");
      const businessObj = !Array.isArray(json) ? ((json as Record<string, unknown>).business as Record<string, unknown> | undefined) : undefined;
      const business: Partial<BusinessInfo> | undefined = businessObj
        ? {
            name: cleanLine(businessObj.name, 120),
            category: cleanLine(businessObj.category, 80),
            location: cleanLine(businessObj.location ?? businessObj.address, 140),
          }
        : undefined;
      return { reviews: assignIds(raw), business, format: "JSON", warnings };
    } catch (err) {
      if (err instanceof Error && (err.message.includes("JSON must") || err.message.includes("No reviews"))) throw err;
      warnings.push("Input started with '{' or '[' but was not valid JSON — treating it as plain text.");
    }
  }

  const chunks = /\n\s*(?:-{3,}|\*{3,}|={3,})\s*\n/.test(text)
    ? text.split(/\n\s*(?:-{3,}|\*{3,}|={3,})\s*\n/)
    : text.split(/\n\s*\n/);

  const raw: RawReview[] = [];
  for (const chunk of chunks) {
    const parsed = parseBlock(chunk.trim());
    if (parsed) raw.push(parsed);
  }
  if (raw.length === 0) throw new Error("No reviews could be read from that text.");
  return { reviews: assignIds(raw), format: "Pasted reviews", warnings };
}

/** Formats reviews as paste-ready blocks. Used for the sample loader and for round-trip tests. */
export function reviewsToPasteText(reviews: Review[]): string {
  return reviews
    .map((r) => {
      const parts: string[] = [];
      if (r.rating != null) parts.push(`${r.rating}/5`);
      if (r.date) parts.push(r.date);
      if (r.author) parts.push(r.author);
      if (typeof r.replied === "boolean") parts.push(`replied: ${r.replied ? "yes" : "no"}`);
      const header = parts.join(" — ");
      return r.text ? `${header}\n${r.text}` : header;
    })
    .join("\n\n");
}
