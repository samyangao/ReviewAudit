import { createHash, createHmac, timingSafeEqual } from "crypto";

export const ACCESS_COOKIE = "ra_access";
export const ACCESS_SESSION_DAYS = 30;

const TOKEN_CONTEXT = "reviewaudit-access-v1";

/** The gate is active only when APP_ACCESS_PASSWORD is set (so local dev works without config). */
export function isAccessGateEnabled(): boolean {
  return Boolean((process.env.APP_ACCESS_PASSWORD ?? "").trim());
}

function sessionSecret(): string {
  return (process.env.APP_SESSION_SECRET ?? "").trim() || (process.env.APP_ACCESS_PASSWORD ?? "").trim();
}

export function getSessionMaxAge(): number {
  return ACCESS_SESSION_DAYS * 24 * 60 * 60;
}

function sign(secret: string, exp: number): string {
  return createHmac("sha256", secret).update(`${TOKEN_CONTEXT}:${exp}`).digest("base64url");
}

export function createAccessToken(nowMs = Date.now()): string {
  const secret = sessionSecret();
  if (!secret) throw new Error("Access gate is not configured.");
  const exp = Math.floor(nowMs / 1000) + getSessionMaxAge();
  return `${exp}.${sign(secret, exp)}`;
}

export function verifyAccessToken(token: string | undefined | null, nowMs = Date.now()): boolean {
  if (!token) return false;
  const secret = sessionSecret();
  if (!secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!Number.isInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const expected = sign(secret, exp);
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isValidAccessCode(input: string): boolean {
  const expected = (process.env.APP_ACCESS_PASSWORD ?? "").trim();
  if (!expected) return false;
  const a = createHash("sha256").update(input.trim()).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Only allow same-origin relative redirects after login. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || typeof next !== "string") return "/";
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "/";
  if (trimmed === "/access" || trimmed.startsWith("/access?") || trimmed.startsWith("/api/")) return "/";
  return trimmed.slice(0, 500);
}
