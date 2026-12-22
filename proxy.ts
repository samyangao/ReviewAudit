import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, isAccessGateEnabled, verifyAccessToken } from "@/lib/access";

/**
 * Access gate (Next 16 Proxy). Active only when APP_ACCESS_PASSWORD is set.
 * Unauthenticated page requests redirect to /access; API requests get a 401 JSON.
 */
export function proxy(request: NextRequest) {
  if (!isAccessGateEnabled()) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname === "/access" || pathname === "/api/access") return NextResponse.next();

  if (verifyAccessToken(request.cookies.get(ACCESS_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Access code required. Unlock the app first." }, { status: 401 });
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/access";
  loginUrl.search = "";
  if (pathname !== "/") loginUrl.searchParams.set("next", pathname + search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Skip Next static assets and public PWA files so the login page and offline shell can load.
  matcher: [
    "/((?!_next/static|_next/image|icons/|icon\\.svg|manifest\\.webmanifest|sw\\.js|offline\\.html|favicon\\.ico).*)",
  ],
};
