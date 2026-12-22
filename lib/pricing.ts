export type Pricing = {
  reportOnly: number;
  walkthrough: number;
  launchPromo: number;
  launchSlots: number;
  monthly: number;
  agency: number;
  agencyAudits: number;
};

/** Locked launch pricing (PHP). Editable in the Sales kit → Offers tab. */
export const DEFAULT_PRICING: Pricing = {
  reportOnly: 1999,
  walkthrough: 2999,
  launchPromo: 1999,
  launchSlots: 5,
  monthly: 999,
  agency: 4999,
  agencyAudits: 5,
};

export const PRICING_STORAGE_KEY = "reviewaudit.pricing.v1";
export const PRICING_CHANGED_EVENT = "reviewaudit:pricing-changed";

export function formatPeso(amount: number): string {
  const n = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₱${n.toLocaleString("en-US")}`;
}

const LIMITS: Record<keyof Pricing, [number, number]> = {
  reportOnly: [1, 1_000_000],
  walkthrough: [1, 1_000_000],
  launchPromo: [0, 1_000_000],
  launchSlots: [1, 1000],
  monthly: [1, 1_000_000],
  agency: [1, 1_000_000],
  agencyAudits: [1, 100],
};

export function sanitizePricing(input: unknown): Pricing {
  const out: Pricing = { ...DEFAULT_PRICING };
  if (!input || typeof input !== "object") return out;
  const source = input as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_PRICING) as (keyof Pricing)[]) {
    const n = Number(source[key]);
    if (Number.isFinite(n)) {
      const [min, max] = LIMITS[key];
      out[key] = Math.min(max, Math.max(min, Math.round(n)));
    }
  }
  return out;
}

export function loadPricing(): Pricing {
  if (typeof window === "undefined") return DEFAULT_PRICING;
  try {
    const raw = window.localStorage.getItem(PRICING_STORAGE_KEY);
    if (!raw) return DEFAULT_PRICING;
    return sanitizePricing(JSON.parse(raw));
  } catch {
    return DEFAULT_PRICING;
  }
}

export function savePricing(pricing: Pricing): Pricing {
  const clean = sanitizePricing(pricing);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PRICING_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new Event(PRICING_CHANGED_EVENT));
    } catch {
      // Storage unavailable (private mode) — keep values in memory only.
    }
  }
  return clean;
}

export function resetPricing(): Pricing {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(PRICING_STORAGE_KEY);
      window.dispatchEvent(new Event(PRICING_CHANGED_EVENT));
    } catch {
      // ignore
    }
  }
  return DEFAULT_PRICING;
}
