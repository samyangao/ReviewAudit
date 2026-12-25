import { createHash } from "crypto";

export type RateLimitName = "analyze" | "fetch" | "access";

type Rule = { limit: number; windowSec: number };

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
};

type Bucket = { count: number; resetAt: number };

const memoryStore = globalThis as unknown as { __raRateLimit?: Map<string, Bucket> };

function intEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

export function getRateLimitRule(name: RateLimitName): Rule {
  if (name === "analyze") {
    return {
      limit: intEnv("RATE_LIMIT_ANALYZE_MAX", 10),
      windowSec: intEnv("RATE_LIMIT_ANALYZE_WINDOW_SEC", 600),
    };
  }
  if (name === "fetch") {
    return {
      limit: intEnv("RATE_LIMIT_FETCH_MAX", 8),
      windowSec: intEnv("RATE_LIMIT_FETCH_WINDOW_SEC", 600),
    };
  }
  return {
    limit: intEnv("RATE_LIMIT_ACCESS_MAX", 15),
    windowSec: intEnv("RATE_LIMIT_ACCESS_WINDOW_SEC", 900),
  };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers.get("x-real-ip") || headers.get("cf-connecting-ip");
  return (realIp || "unknown").trim().slice(0, 64) || "unknown";
}

function upstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL ?? "").trim().replace(/\/+$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN ?? "").trim();
  return url && token ? { url, token } : null;
}

async function upstashCommand(cfg: { url: string; token: string }, command: (string | number)[]): Promise<unknown> {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash REST ${res.status}`);
  const data = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
  if (!data || data.error) throw new Error(data?.error || "Invalid Upstash response");
  return data.result;
}

function memoryLimit(key: string, rule: Rule, now: number): RateLimitResult {
  const map = (memoryStore.__raRateLimit ??= new Map<string, Bucket>());
  if (map.size > 5000) {
    for (const [k, bucket] of map) {
      if (bucket.resetAt <= now) map.delete(k);
    }
  }
  const existing = map.get(key);
  if (!existing || existing.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + rule.windowSec * 1000 });
    return { allowed: true, limit: rule.limit, remaining: rule.limit - 1, retryAfter: 0 };
  }
  existing.count += 1;
  const allowed = existing.count <= rule.limit;
  return {
    allowed,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - existing.count),
    retryAfter: allowed ? 0 : Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

function supabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  return url && key ? { url, key } : null;
}

async function supabaseLimit(
  cfg: { url: string; key: string },
  key: string,
  rule: Rule,
): Promise<RateLimitResult> {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/check_rate_limit`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_key: key, p_limit: rule.limit, p_window_sec: rule.windowSec }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Supabase rate limit ${res.status}`);
  const data = (await res.json().catch(() => null)) as unknown;
  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed?: unknown; remaining?: unknown; retry_after?: unknown }
    | null;
  if (!row || typeof row.allowed !== "boolean") throw new Error("Invalid Supabase rate limit response");
  return {
    allowed: row.allowed,
    limit: rule.limit,
    remaining: Math.max(0, Number(row.remaining) || 0),
    retryAfter: Math.max(0, Number(row.retry_after) || 0),
  };
}

/**
 * Fixed-window rate limit per IP + route. Uses Upstash Redis REST when configured
 * (shared across serverless instances), then a Supabase RPC fallback (also shared),
 * then a per-instance in-memory fallback for local development.
 */
export async function checkRateLimit(name: RateLimitName, ip: string): Promise<RateLimitResult> {
  const rule = getRateLimitRule(name);
  const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 24);
  const key = `ra:rl:${name}:${ipHash}`;
  const upstash = upstashConfig();
  if (upstash) {
    try {
      const count = Number(await upstashCommand(upstash, ["INCR", key]));
      if (!Number.isFinite(count)) throw new Error("Invalid INCR result");
      if (count === 1) await upstashCommand(upstash, ["EXPIRE", key, rule.windowSec]);
      const allowed = count <= rule.limit;
      return {
        allowed,
        limit: rule.limit,
        remaining: Math.max(0, rule.limit - count),
        retryAfter: allowed ? 0 : rule.windowSec,
      };
    } catch (error) {
      console.warn("Upstash rate limit unavailable, trying Supabase fallback:", error);
    }
  }
  const supabase = supabaseConfig();
  if (supabase) {
    try {
      return await supabaseLimit(supabase, key, rule);
    } catch (error) {
      console.warn("Supabase rate limit unavailable, using in-memory fallback:", error);
    }
  }
  return memoryLimit(key, rule, Date.now());
}

export function rateLimitResponse(result: RateLimitResult): Response {
  return Response.json(
    { error: "Too many requests. Please wait a few minutes and try again." },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, result.retryAfter)),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}
