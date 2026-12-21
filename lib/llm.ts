import OpenAI from "openai";
import { z } from "zod";
import { gradeFromScore, shareBase } from "./stats";
import type {
  ActionItem,
  Analysis,
  BusinessInfo,
  ComputedStats,
  EvidenceRef,
  ReplyDraft,
  Review,
  RiskFlag,
  Severity,
  Theme,
} from "./types";

export type LlmRuntimeConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

export class LlmError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "LlmError";
    this.status = status;
  }
}

/**
 * Resolve runtime config: browser-supplied settings win, otherwise fall back to
 * server env vars (OPENAI_API_KEY / OPENAI_BASE_URL / OPENAI_MODEL).
 */
export function resolveLlmConfig(override?: { apiKey?: string; baseUrl?: string; model?: string }): LlmRuntimeConfig | null {
  const apiKey = (override?.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim() || "").trim();
  if (!apiKey) return null;
  const baseUrl = (override?.baseUrl?.trim() || process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1")
    .trim()
    .replace(/\/+$/, "");
  const model = (override?.model?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini").trim();
  return { apiKey, baseUrl, model };
}

// ---------------------------------------------------------------------------
// Zod schemas — forgiving on shape, strict on grounding (validated afterwards)
// ---------------------------------------------------------------------------

type RawTheme = {
  title: string;
  summary: string;
  severity?: Severity;
  impact: string;
  fix: string;
  evidence: { reviewId: string; highlight: string }[];
};

type RawAnalysis = {
  headline: string;
  overallScore: number;
  executiveSummary: string;
  praise: RawTheme[];
  complaints: RawTheme[];
  risks: RiskFlag[];
  actions: ActionItem[];
  replies: { reviewId: string; reply: string }[];
};

function rawString(v: unknown, fallback = ""): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return fallback;
}

const text = (fallback = "") =>
  z
    .any()
    .optional()
    .transform((v) => rawString(v, fallback).trim());

const listOf = <T extends z.ZodTypeAny>(item: T) =>
  z
    .any()
    .optional()
    .transform((v) => (Array.isArray(v) ? v : []))
    .pipe(z.array(item));

const EvidenceList = z
  .any()
  .optional()
  .transform((v): { reviewId: string; highlight: string }[] => {
  if (!Array.isArray(v)) return [];
  const out: { reviewId: string; highlight: string }[] = [];
  for (const item of v) {
    if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const id = rawString(o.reviewId ?? o.review_id ?? o.id ?? o.review ?? "").trim();
      if (id) out.push({ reviewId: id, highlight: rawString(o.highlight ?? o.quote ?? "").trim() });
    } else {
      const id = rawString(item).trim();
      if (id) out.push({ reviewId: id, highlight: "" });
    }
  }
  return out;
});

const RawThemeSchema: z.ZodType<RawTheme> = z.object({
  title: text("Untitled theme"),
  summary: text(""),
  severity: z.enum(["high", "medium", "low"]).optional().catch(undefined),
  impact: text(""),
  fix: text(""),
  evidence: EvidenceList,
});

const RawRiskSchema: z.ZodType<RiskFlag> = z.object({
  title: text("Risk").transform((s) => s || "Risk"),
  detail: text(""),
  severity: z.enum(["high", "medium", "low"]).catch("medium"),
});

const RawActionSchema: z.ZodType<ActionItem> = z.object({
  title: text("Action").transform((s) => s || "Action"),
  detail: text(""),
  effort: z.enum(["quick", "medium", "project"]).catch("quick"),
  timeframe: z.enum(["today", "this-week", "this-month"]).catch("this-week"),
});

const RawReplySchema = z.object({
  reviewId: text(""),
  reply: text(""),
});

const RawAnalysisSchema: z.ZodType<RawAnalysis> = z.object({
  headline: text(""),
  overallScore: z
    .any()
    .optional()
    .transform((v) => {
      const n = Number(v);
      return Number.isFinite(n) && v !== null && v !== "" ? n : 60;
    }),
  executiveSummary: text(""),
  praise: listOf(RawThemeSchema),
  complaints: listOf(RawThemeSchema),
  risks: listOf(RawRiskSchema),
  actions: listOf(RawActionSchema),
  replies: listOf(RawReplySchema),
});

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are a senior local-reputation strategist and former general manager of multi-location service businesses. You turn raw customer reviews into a sharp, evidence-grounded teardown that a busy owner can act on this week.

NON-NEGOTIABLE RULES
- Ground every claim in the supplied reviews. NEVER invent quotes, numbers, people, policies or events.
- Review list entries look like "[r12] rating=2/5 | date=... | author=... | owner_replied=no". Use ONLY review IDs that appear in that list. Any evidence item with an unknown ID is discarded.
- For each theme's "evidence" array, include EVERY review that clearly mentions that theme (not just your favourite quote) — mention counts and percentages are computed from that array. Do not pad: only genuine mentions. The same review may appear in more than one theme when it genuinely mentions both.
- A review with rating 4-5 and a small gripe may appear in a complaint theme only if the gripe is clearly a real complaint.
- If no complaint is supported by at least one review, return an empty complaints array rather than forcing one.
- Never output numerical averages, counts or percentages as facts — the system computes them. Refer to themes qualitatively or cite review IDs.
- Reply drafts: 60-110 words, warm and human, specific to that review's issue, no excuses, never mention AI, never admit legal liability, never include private or medical details. End with a concrete offline step such as "please call or reply to us at [your phone or email]". Prioritise unanswered negative reviews (owner_replied=no) with rating 1-2, then the most damaging or recent negative review.
- Ignore rating-only reviews when identifying themes.

SCORING RUBRIC for overallScore (0-100): 85-100 excellent with minor gaps; 70-84 solid with real, fixable leaks; 55-69 mixed with material recurring problems; 40-54 serious recurring problems and unanswered negatives; below 40 crisis.

OUTPUT
Return ONLY a single valid JSON object (no markdown, no code fences, no commentary) with exactly this shape:
{
  "headline": "punchy 6-12 word cover headline, e.g. 'Friendly team — undermined by surprise billing'",
  "overallScore": 0-100,
  "executiveSummary": "3-5 sentences: overall position, what customers love, the biggest leaks with evidence, and the first thing to fix",
  "praise": [
    { "title": "short strength label", "summary": "1-2 sentences", "fix": "how to leverage or amplify this in marketing/reviews", "evidence": [{ "reviewId": "r1", "highlight": "optional 3-10 word phrase from that review" }] }
  ],
  "complaints": [
    { "title": "short complaint label", "summary": "1-2 sentences", "severity": "high|medium|low", "impact": "why this costs the business money or trust", "fix": "concrete practical fix the owner can start this week", "evidence": [{ "reviewId": "r2", "highlight": "optional phrase" }] }
  ],
  "risks": [{ "title": "short flag", "detail": "why it matters and what to do", "severity": "high|medium|low" }],
  "actions": [{ "title": "imperative action title", "detail": "how to do it in 1-2 sentences", "effort": "quick|medium|project", "timeframe": "today|this-week|this-month" }],
  "replies": [{ "reviewId": "r3", "reply": "full reply text" }]
}

Deliver 3-4 praise themes, 3-5 complaint themes, 0-4 risks, 4-6 actions ordered by urgency ("today" is reserved for immediate wins such as replying to unanswered negative reviews), and up to 3 replies.`;

function formatReviewForPrompt(r: Review): string {
  const rating = r.rating != null ? `${r.rating}/5` : "unrated";
  const replied = r.replied === true ? "yes" : r.replied === false ? "no" : "unknown";
  const author = r.author ?? "anonymous";
  const date = r.date ?? "date unknown";
  const flat = r.text.replace(/\s+/g, " ").trim();
  const clipped = flat.length > 700 ? `${flat.slice(0, 700)} …` : flat;
  return `[${r.id}] rating=${rating} | date=${date} | author=${author} | owner_replied=${replied}\n${clipped || "(no text — rating only)"}`;
}

/** Keep prompt size bounded while prioritising negative, neutral and unrated reviews. */
function selectReviewsForPrompt(reviews: Review[], budgetChars = 60000): Review[] {
  const priority = (r: Review) => {
    if (r.rating != null && r.rating <= 3) return 0;
    if (r.rating == null) return 1;
    return 2;
  };
  const indexed = reviews.map((r, i) => ({ r, i }));
  indexed.sort((a, b) => priority(a.r) - priority(b.r) || a.i - b.i);
  const picked = new Map<number, Review>();
  let used = 0;
  for (const { r, i } of indexed) {
    const line = formatReviewForPrompt(r);
    if (used + line.length > budgetChars && picked.size >= 5) break;
    picked.set(i, r);
    used += line.length + 2;
  }
  return [...picked.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

export function buildAnalysisPrompt(
  business: BusinessInfo,
  reviews: Review[],
  stats: ComputedStats,
): { system: string; user: string } {
  const subset = selectReviewsForPrompt(reviews);
  const hasReplyInfo = reviews.some((r) => typeof r.replied === "boolean");

  const user = [
    "BUSINESS",
    `- Name: ${business.name}`,
    `- Category: ${business.category || "not provided"}`,
    `- Location: ${business.location || "not provided"}`,
    "",
    "COMPUTED REVIEW STATS (trust these numbers; do not recompute)",
    JSON.stringify(stats),
    "",
    hasReplyInfo
      ? "Owner reply status (owner_replied yes/no) is known for these reviews — use it to spot unanswered negative reviews."
      : "Owner reply status is unknown for these reviews — do not speculate about response rates.",
    "",
    `REVIEWS (${subset.length} shown of ${reviews.length} in this batch — only these IDs are valid):`,
    subset.map(formatReviewForPrompt).join("\n\n"),
    "",
    "Produce the JSON teardown now.",
  ].join("\n");

  return { system: SYSTEM_PROMPT, user };
}

// ---------------------------------------------------------------------------
// Call + grounding
// ---------------------------------------------------------------------------

function extractMessageContent(completion: OpenAI.Chat.Completions.ChatCompletion): string {
  const content: unknown = completion.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: unknown) =>
        part && typeof part === "object" && "text" in part ? String((part as { text?: unknown }).text ?? "") : "",
      )
      .join("");
  }
  return "";
}

export function parseRawJson(content: string): RawAnalysis {
  let cleaned = content.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();

  let obj: unknown;
  const tryParse = (s: string): unknown => JSON.parse(s);
  try {
    obj = tryParse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new LlmError("The AI response did not contain valid JSON. Try again, or switch to a stronger model in Settings.");
    }
    try {
      obj = tryParse(cleaned.slice(start, end + 1));
    } catch {
      throw new LlmError("The AI response was not valid JSON. Try again, or switch to a stronger model in Settings.");
    }
  }

  if (obj && typeof obj === "object" && !Array.isArray(obj) && "analysis" in obj) {
    obj = (obj as { analysis?: unknown }).analysis;
  }

  const parsed = RawAnalysisSchema.safeParse(obj);
  if (!parsed.success) {
    console.error("[ReviewAudit] AI response failed schema validation:", JSON.stringify(parsed.error.issues));
    throw new LlmError("The AI returned an unexpected format. Try again, or switch to a stronger model in Settings.");
  }
  return parsed.data;
}

function normalizeReviewId(raw: string, ids: Set<string>): string | null {
  const original = raw.trim().replace(/^[\[(#]+|[\]).,;]+$/g, "");
  if (!original) return null;
  if (ids.has(original)) return original;
  const lower = original.toLowerCase();
  if (ids.has(lower)) return lower;
  const match = lower.match(/(\d+)/);
  if (match) {
    for (const candidate of [`r${match[1]}`, `s${match[1]}`, match[1]]) {
      if (ids.has(candidate)) return candidate;
    }
  }
  return null;
}

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

function groundThemes(
  rawThemes: RawTheme[],
  kind: "praise" | "complaint",
  ids: Set<string>,
  base: number,
): Theme[] {
  const out: Theme[] = [];
  const seenTitles = new Set<string>();

  for (const raw of rawThemes) {
    const title = raw.title.trim();
    if (!title) continue;
    const titleKey = title.toLowerCase();
    if (seenTitles.has(titleKey)) continue;

    const seenIds = new Set<string>();
    const evidence: EvidenceRef[] = [];
    for (const ev of raw.evidence) {
      const id = normalizeReviewId(ev.reviewId, ids);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const item: EvidenceRef = { reviewId: id };
      const highlight = ev.highlight.trim();
      if (highlight) item.highlight = highlight.slice(0, 220);
      evidence.push(item);
    }
    // Drop ungrounded themes — everything must trace back to real reviews.
    if (evidence.length === 0) continue;

    const mentions = evidence.length;
    const sharePct = Math.min(100, Math.round((mentions / Math.max(1, base)) * 100));
    const summary =
      raw.summary.trim() ||
      (kind === "complaint" ? "Customers raised this issue repeatedly." : "Customers highlighted this repeatedly.");

    if (kind === "complaint") {
      const theme: Theme = {
        title,
        summary,
        mentions,
        sharePct,
        severity: raw.severity ?? "medium",
        impact: raw.impact.trim() || "This theme shows up in public reviews and can deter prospective customers.",
        fix: raw.fix.trim() || "Assign an owner and a deadline for this fix.",
        evidence,
      };
      out.push(theme);
    } else {
      out.push({
        title,
        summary,
        mentions,
        sharePct,
        fix: raw.fix.trim() || "Ask happy customers to mention this in reviews and feature it on your profile.",
        evidence,
      });
    }
    seenTitles.add(titleKey);
  }

  out.sort((a, b) => {
    if (b.mentions !== a.mentions) return b.mentions - a.mentions;
    if (kind === "complaint") return SEVERITY_RANK[a.severity ?? "medium"] - SEVERITY_RANK[b.severity ?? "medium"];
    return 0;
  });
  return out.slice(0, kind === "complaint" ? 5 : 4);
}

function buildFallbackSummary(business: BusinessInfo, stats: ComputedStats, praise: Theme[], complaints: Theme[]): string {
  const parts: string[] = [];
  if (stats.avgRating != null) {
    parts.push(
      `${business.name} averages ${stats.avgRating.toFixed(1)}★ across ${stats.rated} rated review${stats.rated === 1 ? "" : "s"} in this batch, with ${stats.positivePct}% at 4–5★ and ${stats.negativePct}% at 1–2★.`,
    );
  } else {
    parts.push(`${business.name} has ${stats.total} review${stats.total === 1 ? "" : "s"} in this batch without star ratings.`);
  }
  if (praise.length > 0) parts.push(`Customers repeatedly praise ${praise[0].title.toLowerCase()}.`);
  if (complaints.length > 0) {
    parts.push(`The biggest leak is ${complaints[0].title.toLowerCase()} (${complaints[0].mentions} mention${complaints[0].mentions === 1 ? "" : "s"}), and fixing it first is the fastest route to winning back hesitant customers.`);
  }
  return parts.join(" ");
}

function buildFallbackHeadline(business: BusinessInfo, praise: Theme[], complaints: Theme[]): string {
  if (praise.length > 0 && complaints.length > 0) {
    return `${praise[0].title} — undermined by ${complaints[0].title.toLowerCase()}`;
  }
  if (praise.length > 0) return `${praise[0].title} is your reputation engine`;
  if (complaints.length > 0) return "Customers are telling you exactly what to fix";
  return `Reputation teardown for ${business.name}`;
}

function groundAnalysis(raw: RawAnalysis, business: BusinessInfo, reviews: Review[], stats: ComputedStats): Analysis {
  const ids = new Set(reviews.map((r) => r.id));
  const reviewMap = new Map(reviews.map((r) => [r.id, r]));

  const praise = groundThemes(raw.praise, "praise", ids, shareBase(stats, "praise"));
  const complaints = groundThemes(raw.complaints, "complaint", ids, shareBase(stats, "complaint"));

  const risks: RiskFlag[] = [];
  const seenRisks = new Set<string>();
  for (const risk of raw.risks) {
    const title = risk.title.trim();
    const detail = risk.detail.trim();
    if (!title || !detail || seenRisks.has(title.toLowerCase())) continue;
    seenRisks.add(title.toLowerCase());
    risks.push({ title: title.slice(0, 140), detail: detail.slice(0, 600), severity: risk.severity });
    if (risks.length >= 4) break;
  }

  const actions: ActionItem[] = [];
  const seenActions = new Set<string>();
  for (const action of raw.actions) {
    const title = action.title.trim();
    const detail = action.detail.trim();
    if (!title || seenActions.has(title.toLowerCase())) continue;
    seenActions.add(title.toLowerCase());
    actions.push({
      title: title.slice(0, 140),
      detail: (detail || "Assign an owner and a deadline, then check back next week.").slice(0, 600),
      effort: action.effort,
      timeframe: action.timeframe,
    });
    if (actions.length >= 7) break;
  }

  const replies: ReplyDraft[] = [];
  const seenReplies = new Set<string>();
  for (const rawReply of raw.replies) {
    const id = normalizeReviewId(rawReply.reviewId, ids);
    const reply = rawReply.reply.trim();
    if (!id || !reply || seenReplies.has(id)) continue;
    const review = reviewMap.get(id);
    if (!review) continue;
    // Replies are for negative or unrated-negative reviews only.
    if (review.rating != null && review.rating >= 4) continue;
    seenReplies.add(id);
    replies.push({ reviewId: id, reply: reply.slice(0, 3000) });
    if (replies.length >= 3) break;
  }

  const score = Math.round(Math.min(99, Math.max(15, raw.overallScore)));
  const headline = raw.headline.trim() || buildFallbackHeadline(business, praise, complaints);
  const executiveSummary = raw.executiveSummary.trim() || buildFallbackSummary(business, stats, praise, complaints);

  return {
    headline: headline.slice(0, 140),
    overallScore: score,
    grade: gradeFromScore(score),
    executiveSummary: executiveSummary.slice(0, 1800),
    praise,
    complaints,
    risks,
    actions,
    replies,
  };
}

function toFriendlyError(error: unknown, cfg: LlmRuntimeConfig): LlmError {
  if (error instanceof LlmError) return error;
  const status = Number((error as { status?: unknown })?.status ?? 0) || undefined;
  const rawMsg = error instanceof Error ? error.message : String(error);
  let message: string;

  if (status === 401) {
    message = "The AI provider rejected the API key (401). Check the key in Settings.";
  } else if (status === 403) {
    message = "The AI provider denied access (403). Check that your key is allowed to use this model.";
  } else if (status === 404) {
    message = `The model "${cfg.model}" or base URL was not found (404). Check both in Settings.`;
  } else if (status === 429) {
    message = "The AI provider rate-limited the request or your quota is used up (429). Wait a moment or check your billing.";
  } else if (status === 400) {
    message = `The AI provider rejected the request (400): ${rawMsg.slice(0, 200)}`;
  } else if (status && status >= 500) {
    message = "The AI provider had a server error. Try again in a moment.";
  } else if (/fetch failed|ECONNREFUSED|ENOTFOUND|connection error|Connection error|EAI_AGAIN/i.test(rawMsg)) {
    message = `Could not reach the AI provider at ${cfg.baseUrl}. Check your internet connection or base URL — and if you are using Ollama, make sure it is running.`;
  } else if (/timeout|timed out|aborted/i.test(rawMsg)) {
    message = "The AI provider took too long to respond. Try again or pick a faster model.";
  } else {
    message = `AI analysis failed: ${rawMsg.slice(0, 240)}`;
  }
  return new LlmError(message, 502);
}

/**
 * Call an OpenAI-compatible chat completion endpoint and return a grounded,
 * validated analysis. Provider-agnostic: OpenAI, OpenRouter, Groq, Ollama, etc.
 */
export async function analyzeWithLlm(args: {
  business: BusinessInfo;
  reviews: Review[];
  stats: ComputedStats;
  llm: LlmRuntimeConfig;
}): Promise<Analysis> {
  const { business, reviews, stats, llm } = args;
  const client = new OpenAI({
    apiKey: llm.apiKey,
    baseURL: llm.baseUrl,
    timeout: 120000,
    maxRetries: 1,
  });

  const { system, user } = buildAnalysisPrompt(business, reviews, stats);
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let completion: OpenAI.Chat.Completions.ChatCompletion;
  try {
    try {
      completion = await client.chat.completions.create({
        model: llm.model,
        messages,
        response_format: { type: "json_object" },
      });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const msg = error instanceof Error ? error.message : "";
      // Some OpenAI-compatible providers reject response_format — retry without it.
      if (status === 400 && /response_format|json_object|json mode|unsupported/i.test(msg)) {
        completion = await client.chat.completions.create({ model: llm.model, messages });
      } else {
        throw error;
      }
    }
  } catch (error) {
    throw toFriendlyError(error, llm);
  }

  const content = extractMessageContent(completion);
  if (!content.trim()) {
    throw new LlmError("The AI provider returned an empty response. Try again or pick a different model.", 502);
  }

  let raw: RawAnalysis;
  try {
    raw = parseRawJson(content);
  } catch (error) {
    throw toFriendlyError(error, llm);
  }

  return groundAnalysis(raw, business, reviews, stats);
}
