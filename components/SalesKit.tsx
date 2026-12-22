"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  DEFAULT_PRICING,
  formatPeso,
  loadPricing,
  PRICING_CHANGED_EVENT,
  resetPricing,
  sanitizePricing,
  savePricing,
  type Pricing,
} from "@/lib/pricing";
import CopyButton from "./CopyButton";

const ReceiptGenerator = dynamic(() => import("./ReceiptGenerator"), {
  ssr: false,
  loading: () => <div className="kit-loading no-print">Loading receipt generator…</div>,
});

const KitChecklist = dynamic(() => import("./KitChecklist"), {
  ssr: false,
  loading: () => <div className="kit-loading no-print">Loading delivery checklist…</div>,
});

const PERSONALIZE_KEY = "reviewaudit.kit.personalize.v1";

type KitTab = "offers" | "scripts" | "receipt" | "checklist";

const KIT_TABS: { id: KitTab; label: string }[] = [
  { id: "offers", label: "Offers" },
  { id: "scripts", label: "Scripts" },
  { id: "receipt", label: "Receipt" },
  { id: "checklist", label: "Checklist" },
];

type Personalize = {
  businessName: string;
  gcash: string;
  area: string;
  customPrice: number | null;
};

const DEFAULT_PERSONALIZE: Personalize = {
  businessName: "Bella's Dental Studio",
  gcash: "0917 123 4567",
  area: "Ortigas",
  customPrice: null,
};

function loadPersonalize(): Personalize {
  if (typeof window === "undefined") return DEFAULT_PERSONALIZE;
  try {
    const raw = window.localStorage.getItem(PERSONALIZE_KEY);
    if (!raw) return DEFAULT_PERSONALIZE;
    const parsed = JSON.parse(raw) as Partial<Personalize> | null;
    if (!parsed || typeof parsed !== "object") return DEFAULT_PERSONALIZE;
    return {
      businessName: typeof parsed.businessName === "string" ? parsed.businessName : DEFAULT_PERSONALIZE.businessName,
      gcash: typeof parsed.gcash === "string" ? parsed.gcash : DEFAULT_PERSONALIZE.gcash,
      area: typeof parsed.area === "string" ? parsed.area : DEFAULT_PERSONALIZE.area,
      customPrice:
        typeof parsed.customPrice === "number" && Number.isFinite(parsed.customPrice) && parsed.customPrice >= 0
          ? Math.round(parsed.customPrice)
          : null,
    };
  } catch {
    return DEFAULT_PERSONALIZE;
  }
}

function savePersonalize(value: Personalize): void {
  try {
    window.localStorage.setItem(PERSONALIZE_KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable — personalization still applies for this visit.
  }
}

type ScriptDef = {
  id: string;
  label: string;
  title: string;
  body: string;
};

const SCRIPTS: ScriptDef[] = [
  {
    id: "first",
    label: "First message",
    title: "Cold DM / Messenger opener",
    body: `Hi {{business}} team — I was reading your Google reviews and noticed a pattern that's probably costing you bookings. I put together a short reputation teardown for {{business}}: an overall score, the top issues customers mention (with real quotes), what customers love, and 5 fixes for this week.

It's a PDF report plus a 20-minute walkthrough. My launch price for my first {{slots}} clients is {{price}} (regular {{regular}}).

Want me to send a free one-page preview for {{business}}?`,
  },
  {
    id: "walkin",
    label: "Walk-in opener",
    title: "Walk-in / phone opener",
    body: `Hi, I'm [Your name] — I help local businesses around {{area}} turn their Google reviews into more bookings. I'm not selling ads or software.

I looked at {{business}}'s reviews and made a free one-page preview of what customers keep mentioning. Can I show you? If it's useful, the full teardown is a PDF report with the top fixes and ready-to-edit reply drafts — {{price}} for my first {{slots}} clients (regular {{regular}}).`,
  },
  {
    id: "followup",
    label: "Follow-up",
    title: "Follow-up after 3 days",
    body: `Hi [Name], just following up on the reputation teardown for {{business}}. I noticed a pattern in your recent reviews and the fix looks straightforward. I still have a launch slot at {{price}} (regular {{regular}}) — want me to send the free preview so you can see what's inside before deciding?`,
  },
  {
    id: "included",
    label: "What's included",
    title: "“What's included?” reply",
    body: `Happy to explain what's included. The teardown is {{regular}} ({{price}} for my first {{slots}} clients) and covers one location and up to 100 Google reviews:

- A branded PDF report: reputation score, ranked complaint themes with real quotes, and what customers love
- A fix-this-week action plan and up to 3 reply drafts for unanswered negative reviews
- A 20-minute walkthrough call

Delivery is within 48 hours of payment. It doesn't include posting replies for you or removing reviews — those stay in your control. Want me to send a free one-page preview first?`,
  },
  {
    id: "payment",
    label: "GCash payment",
    title: "GCash payment message",
    body: `Great — here's how to confirm your teardown for {{business}}:

1. Send {{price}} via GCash to {{gcash}}. Please put "{{business}}" in the note.
2. Send me a screenshot of the receipt or the GCash reference number.
3. I'll send your acknowledgment receipt and start right away. Your PDF + 20-minute walkthrough will be delivered within 48 hours.

Prefer Maya or bank transfer? Tell me and I'll send those details.`,
  },
  {
    id: "delivery",
    label: "Delivery",
    title: "Delivery email / message",
    body: `Hi [Name],

Attached is your reputation teardown for {{business}} — a PDF report covering:

- Your reputation score and what's driving it
- The top issues customers mention, with quotes from real reviews
- What customers love (and how to use it)
- A fix-this-week action plan
- Up to 3 ready-to-edit reply drafts

I've also attached your acknowledgment receipt for {{price}}.

Next step: let's do the 20-minute walkthrough at [day/time options]. We'll pick your first two fixes and I'll walk you through posting the reply drafts.

Thanks,
[Your name]
[Phone / Messenger] · ReviewAudit`,
  },
  {
    id: "referral",
    label: "Referral ask",
    title: "Testimonial & referral ask",
    body: `Hi [Name], hope the first fixes are paying off. Two quick things:

1. If the teardown was useful, may I use one sentence from your feedback as a testimonial (first name + business only)?
2. Know one other local owner around {{area}} who'd find this useful? If they book, I'll re-run your report after 30 days at no extra charge.`,
  },
];

function fillScript(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => vars[key] ?? match);
}

type Segment = { text: string; filled: boolean };

function scriptSegments(template: string, vars: Record<string, string>): Segment[] {
  const segments: Segment[] = [];
  const re = /\{\{(\w+)\}\}/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(template))) {
    if (match.index > last) segments.push({ text: template.slice(last, match.index), filled: false });
    segments.push({ text: vars[match[1]] ?? match[0], filled: true });
    last = match.index + match[0].length;
  }
  if (last < template.length) segments.push({ text: template.slice(last), filled: false });
  return segments;
}

function renderScriptBody(template: string, vars: Record<string, string>) {
  return template.split("\n\n").map((paragraph, i) => (
    <p key={i}>
      {scriptSegments(paragraph, vars).map((seg, j) =>
        seg.filled ? (
          <span className="fill" key={j}>
            {seg.text}
          </span>
        ) : (
          <span key={j}>{seg.text}</span>
        ),
      )}
    </p>
  ));
}

const PRICE_FIELDS: { key: keyof Pricing; label: string }[] = [
  { key: "reportOnly", label: "Report only (₱)" },
  { key: "walkthrough", label: "Teardown + walkthrough (₱)" },
  { key: "launchPromo", label: "Launch promo (₱)" },
  { key: "launchSlots", label: "Launch slots" },
  { key: "monthly", label: "Monthly check-in (₱)" },
  { key: "agency", label: "Agency monthly (₱)" },
  { key: "agencyAudits", label: "Agency audits / month" },
];

function pricingToDraft(pricing: Pricing): Record<keyof Pricing, string> {
  return {
    reportOnly: String(pricing.reportOnly),
    walkthrough: String(pricing.walkthrough),
    launchPromo: String(pricing.launchPromo),
    launchSlots: String(pricing.launchSlots),
    monthly: String(pricing.monthly),
    agency: String(pricing.agency),
    agencyAudits: String(pricing.agencyAudits),
  };
}

export default function SalesKit() {
  const [tab, setTab] = useState<KitTab>("scripts");
  const [pricing, setPricing] = useState<Pricing>(DEFAULT_PRICING);
  const [personalize, setPersonalize] = useState<Personalize>(DEFAULT_PERSONALIZE);
  const [editingPrices, setEditingPrices] = useState(false);
  const [draft, setDraft] = useState<Record<keyof Pricing, string>>(() => pricingToDraft(DEFAULT_PRICING));
  const [activeScriptId, setActiveScriptId] = useState(SCRIPTS[0].id);

  useEffect(() => {
    const syncPricing = () => setPricing(loadPricing());
    const timer = window.setTimeout(() => {
      setPricing(loadPricing());
      setPersonalize(loadPersonalize());
    }, 0);
    window.addEventListener(PRICING_CHANGED_EVENT, syncPricing);
    window.addEventListener("storage", syncPricing);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PRICING_CHANGED_EVENT, syncPricing);
      window.removeEventListener("storage", syncPricing);
    };
  }, []);

  const updatePersonalize = (patch: Partial<Personalize>) => {
    setPersonalize((prev) => {
      const next = { ...prev, ...patch };
      savePersonalize(next);
      return next;
    });
  };

  const openPriceEditor = () => {
    setDraft(pricingToDraft(pricing));
    setEditingPrices(true);
  };

  const updateDraft = (key: keyof Pricing, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value.replace(/[^\d]/g, "") }));
  };

  const applyPrices = () => {
    const pick = (key: keyof Pricing): number => {
      const raw = draft[key].trim();
      const n = Number(raw);
      return raw === "" || !Number.isFinite(n) ? pricing[key] : n;
    };
    const next = sanitizePricing({
      reportOnly: pick("reportOnly"),
      walkthrough: pick("walkthrough"),
      launchPromo: pick("launchPromo"),
      launchSlots: pick("launchSlots"),
      monthly: pick("monthly"),
      agency: pick("agency"),
      agencyAudits: pick("agencyAudits"),
    });
    setPricing(savePricing(next));
    setEditingPrices(false);
  };

  const restoreDefaultPrices = () => {
    setPricing(resetPricing());
    setEditingPrices(false);
  };

  const reportOnly = formatPeso(pricing.reportOnly);
  const walkthrough = formatPeso(pricing.walkthrough);
  const promo = formatPeso(pricing.launchPromo);
  const monthly = formatPeso(pricing.monthly);
  const agency = formatPeso(pricing.agency);
  const priceValue = personalize.customPrice ?? pricing.launchPromo;

  const vars: Record<string, string> = {
    business: personalize.businessName.trim() || "your business",
    price: formatPeso(priceValue),
    regular: walkthrough,
    slots: String(pricing.launchSlots),
    gcash: personalize.gcash.trim() || "[GCash number]",
    area: personalize.area.trim() || "your area",
  };

  const activeScript = SCRIPTS.find((s) => s.id === activeScriptId) ?? SCRIPTS[0];
  const activeText = fillScript(activeScript.body, vars);

  return (
    <main className="kit-page">
      <div className="no-print">
        <h1 className="kit-title">Sales kit</h1>
        <div className="kit-tabs" role="tablist" aria-label="Sales kit sections">
          {KIT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`kit-tab ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "offers" ? (
        <section aria-label="Offers">
          <div className="price-grid">
            <article className="price-card">
              <span className="price-tag">Report only</span>
              <h3>Reputation teardown</h3>
              <p className="price-value">
                {reportOnly} <small>one-time</small>
              </p>
              <span className="price-unit">PDF report + reply drafts</span>
              <ul className="price-list">
                <li>One location, up to 100 Google reviews</li>
                <li>Score, issues, strengths, action plan and reply drafts</li>
                <li>Branded PDF delivered within 48 hours</li>
                <li>No walkthrough call</li>
              </ul>
            </article>

            <article className="price-card featured">
              <span className="price-tag">Teardown + walkthrough</span>
              <h3>Full teardown</h3>
              <p className="price-value">
                {walkthrough} <small>one-time</small>
              </p>
              <span className="price-unit">Everything in Report only, plus a 20-minute walkthrough</span>
              <ul className="price-list">
                <li>Everything in Report only</li>
                <li>20-minute walkthrough call</li>
                <li>Walk through the top fixes and reply drafts</li>
                <li>Delivered within 48 hours</li>
              </ul>
              <p className="price-note">
                Launch offer: first {pricing.launchSlots} client{pricing.launchSlots === 1 ? "" : "s"} pay {promo} —
                walkthrough included.
              </p>
            </article>

            <article className="price-card">
              <span className="price-tag">Monthly check-in</span>
              <h3>Ongoing monitoring</h3>
              <p className="price-value">
                {monthly} <small>/ month</small>
              </p>
              <span className="price-unit">For clients you have already delivered to</span>
              <ul className="price-list">
                <li>Monthly re-run for one location</li>
                <li>What changed since last month</li>
                <li>Fresh reply drafts</li>
                <li>Cancel anytime</li>
              </ul>
            </article>
          </div>

          <p className="agency-line">
            <b>Agency / multi-branch:</b> {agency}/month for up to {pricing.agencyAudits} audits per month.
          </p>
          <p className="flow-line">
            How payment works: send a quote → collect via GCash → log an acknowledgment receipt → deliver the PDF and
            receipt. Billing stays manual until DTI + PayMongo are set up.
          </p>
          <p className="flow-line">
            Scope: one location and up to 100 Google reviews. Not included: posting replies for them, removing reviews,
            or promising a higher rating. Extra locations or batches over 100 reviews — quote separately.
          </p>

          <div className="price-actions">
            <button
              type="button"
              className="text-link"
              onClick={() => (editingPrices ? setEditingPrices(false) : openPriceEditor())}
            >
              {editingPrices ? "Close price editor" : "Edit prices"}
            </button>
          </div>

          {editingPrices ? (
            <div className="price-editor">
              <h2>Edit prices</h2>
              <p className="hint">Saved in this browser. Offers and scripts update automatically.</p>
              <div className="pe-grid">
                {PRICE_FIELDS.map((field) => (
                  <label className="pe-field" key={field.key}>
                    <span>{field.label}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={draft[field.key]}
                      onChange={(e) => updateDraft(field.key, e.target.value)}
                      maxLength={9}
                    />
                  </label>
                ))}
              </div>
              <div className="pe-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={applyPrices}>
                  Save prices
                </button>
                <button type="button" className="text-link" onClick={restoreDefaultPrices}>
                  Reset to defaults
                </button>
                <button type="button" className="text-link" onClick={() => setEditingPrices(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "scripts" ? (
        <section aria-label="Scripts">
          <div className="k-personalize">
            <div className="who">
              <b>Personalize</b>
              <span>Applies to all scripts</span>
            </div>
            <div className="k-fields">
              <label className="k-field">
                <span>Business name</span>
                <input
                  className="k-input"
                  type="text"
                  value={personalize.businessName}
                  onChange={(e) => updatePersonalize({ businessName: e.target.value })}
                  placeholder="e.g. Bella's Dental Studio"
                  maxLength={80}
                  autoComplete="off"
                />
              </label>
              <label className="k-field">
                <span>Price</span>
                <input
                  className="k-input"
                  type="text"
                  inputMode="numeric"
                  value={formatPeso(priceValue)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, "");
                    if (!digits) updatePersonalize({ customPrice: null });
                    else updatePersonalize({ customPrice: Math.min(1_000_000, Number(digits)) });
                  }}
                  aria-label="Price in pesos"
                />
              </label>
              <label className="k-field">
                <span>GCash number</span>
                <input
                  className="k-input"
                  type="text"
                  value={personalize.gcash}
                  onChange={(e) => updatePersonalize({ gcash: e.target.value })}
                  placeholder="0917 123 4567"
                  maxLength={40}
                  autoComplete="off"
                />
              </label>
              <label className="k-field">
                <span>Area</span>
                <input
                  className="k-input"
                  type="text"
                  value={personalize.area}
                  onChange={(e) => updatePersonalize({ area: e.target.value })}
                  placeholder="e.g. Ortigas"
                  maxLength={60}
                  autoComplete="off"
                />
              </label>
            </div>
          </div>

          <div className="k-workspace">
            <div className="k-list" role="tablist" aria-label="Scripts" aria-orientation="vertical">
              {SCRIPTS.map((script) => (
                <button
                  key={script.id}
                  type="button"
                  role="tab"
                  aria-selected={activeScript.id === script.id}
                  className={`k-item ${activeScript.id === script.id ? "active" : ""}`}
                  onClick={() => setActiveScriptId(script.id)}
                >
                  {script.label}
                </button>
              ))}
            </div>
            <div className="k-script">
              <div className="k-script-top">
                <h2>{activeScript.title}</h2>
                <CopyButton text={activeText} label="Copy" />
              </div>
              <div className="k-script-body">{renderScriptBody(activeScript.body, vars)}</div>
            </div>
          </div>
        </section>
      ) : null}

      {tab === "receipt" ? (
        <section aria-label="Receipt">
          <ReceiptGenerator defaultAmount={pricing.walkthrough} />
        </section>
      ) : null}

      {tab === "checklist" ? (
        <section aria-label="Checklist">
          <KitChecklist />
        </section>
      ) : null}
    </main>
  );
}
