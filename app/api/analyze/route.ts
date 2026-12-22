import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { heuristicAnalysis } from "@/lib/heuristic";
import { analyzeWithLlm, LlmError, resolveLlmConfig } from "@/lib/llm";
import { computeStats, toRating } from "@/lib/stats";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { saveReport } from "@/lib/store";
import type { AnalyzeRequest, BusinessInfo, Engine, Report, Review } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  const limit = await checkRateLimit("analyze", getClientIp(request.headers));
  if (!limit.allowed) return rateLimitResponse(limit);

  let body: AnalyzeRequest;
  try {
    body = (await request.json()) as AnalyzeRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // --- Business ------------------------------------------------------------
  const rawBusiness = (body.business ?? {}) as Partial<BusinessInfo>;
  const name = text(rawBusiness.name, 120);
  if (!name) return NextResponse.json({ error: "Business name is required." }, { status: 400 });

  const mapsUrlRaw = text(rawBusiness.mapsUrl, 500);
  const business: BusinessInfo = {
    name,
    category: text(rawBusiness.category, 80) || undefined,
    location: text(rawBusiness.location, 160) || undefined,
    mapsUrl: /^https?:\/\//i.test(mapsUrlRaw) ? mapsUrlRaw : undefined,
  };

  // --- Reviews -------------------------------------------------------------
  const rawReviews = Array.isArray(body.reviews) ? body.reviews : [];
  if (rawReviews.length === 0) {
    return NextResponse.json({ error: "Add at least one review with text or a star rating." }, { status: 400 });
  }
  if (rawReviews.length > 1000) {
    return NextResponse.json(
      { error: "Too many reviews at once (max 1,000). Split the file or analyze a representative sample." },
      { status: 400 },
    );
  }

  const reviews: Review[] = [];
  for (const item of rawReviews) {
    if (!item || typeof item !== "object") continue;
    const r = item as Partial<Review>;
    const rating = toRating(r.rating);
    const reviewText = typeof r.text === "string" ? r.text.trim().slice(0, 8000) : "";
    if (!reviewText && rating == null) continue;

    // IDs are reassigned server-side so they are always r1..rN.
    const review: Review = { id: `r${reviews.length + 1}`, rating, text: reviewText };
    const author = text(r.author, 80);
    if (author) review.author = author;
    const date = text(r.date, 40);
    if (date) review.date = date;
    if (typeof r.replied === "boolean") review.replied = r.replied;
    const replyText = text(r.replyText, 6000);
    if (replyText) review.replyText = replyText;
    const source = text(r.source, 40);
    if (source) review.source = source;
    reviews.push(review);
  }
  if (reviews.length === 0) {
    return NextResponse.json({ error: "None of the reviews had text or a star rating." }, { status: 400 });
  }

  // --- Analyse -------------------------------------------------------------
  const mode: Engine = body.mode === "ai" ? "ai" : "demo";
  const stats = computeStats(reviews);

  let analysis: Report["analysis"];
  let model: string;
  try {
    if (mode === "demo") {
      analysis = heuristicAnalysis(business, reviews, stats);
      model = "heuristic-demo";
    } else {
      const llm = resolveLlmConfig(body.llm);
      if (!llm) {
        return NextResponse.json(
          { error: "No AI key configured. Add a key in Settings, set OPENAI_API_KEY, or run the offline demo analysis." },
          { status: 400 },
        );
      }
      analysis = await analyzeWithLlm({ business, reviews, stats, llm });
      model = llm.model;
    }
  } catch (error) {
    if (error instanceof LlmError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Analyze error:", error);
    return NextResponse.json(
      { error: "Something went wrong while building the report. Check the terminal for details." },
      { status: 500 },
    );
  }

  const report: Report = {
    id: `ra-${randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
    engine: mode,
    model,
    business,
    stats,
    analysis,
    reviews,
  };

  try {
    await saveReport(report);
  } catch (error) {
    console.error("Failed to save report:", error);
    return NextResponse.json(
      { error: "The report was generated but could not be saved. Check the storage configuration and try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ id: report.id, report }, { status: 201 });
}
