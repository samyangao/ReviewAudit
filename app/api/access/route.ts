import { NextResponse } from "next/server";
import {
  ACCESS_COOKIE,
  createAccessToken,
  getSessionMaxAge,
  isAccessGateEnabled,
  isValidAccessCode,
  safeNextPath,
} from "@/lib/access";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAccessGateEnabled()) {
    return NextResponse.redirect(new URL("/", request.url), 303);
  }

  const limit = await checkRateLimit("access", getClientIp(request.headers));
  if (!limit.allowed) {
    const url = new URL("/access", request.url);
    url.searchParams.set("error", "rate");
    return NextResponse.redirect(url, 303);
  }

  const form = await request.formData().catch(() => null);
  const rawCode = form?.get("code");
  const rawNext = form?.get("next");
  const code = typeof rawCode === "string" ? rawCode : "";
  const next = safeNextPath(typeof rawNext === "string" ? rawNext : null);

  if (!isValidAccessCode(code)) {
    const url = new URL("/access", request.url);
    url.searchParams.set("error", "1");
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }

  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(ACCESS_COOKIE, createAccessToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
    path: "/",
    maxAge: getSessionMaxAge(),
  });
  return response;
}
