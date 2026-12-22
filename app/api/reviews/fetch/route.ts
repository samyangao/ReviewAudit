import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { fetchGoogleMapsReviews, ReviewFetchError } from "@/lib/reviews-fetch";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  const limit = await checkRateLimit("fetch", getClientIp(request.headers));
  if (!limit.allowed) return rateLimitResponse(limit);

  let body: { url?: unknown } = {};
  try {
    body = (await request.json()) as { url?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url) {
    return NextResponse.json({ error: "Paste a Google Maps link first." }, { status: 400 });
  }

  try {
    const result = await fetchGoogleMapsReviews(url);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ReviewFetchError) {
      return NextResponse.json({ error: error.message, code: error.code, hint: error.hint }, { status: error.status });
    }
    console.error("Review fetch error:", error);
    return NextResponse.json(
      { error: "Could not fetch reviews from that link. Try again, or use the Paste reviews / Upload CSV tabs." },
      { status: 500 },
    );
  }
}
