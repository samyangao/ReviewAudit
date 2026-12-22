"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import CopyButton from "./CopyButton";

const ReceiptGenerator = dynamic(() => import("./ReceiptGenerator"), {
  ssr: false,
  loading: () => <div className="card kit-loading">Loading receipt generator…</div>,
});

const KitChecklist = dynamic(() => import("./KitChecklist"), {
  ssr: false,
  loading: () => <div className="card kit-loading">Loading delivery checklist…</div>,
});

type Package = {
  badge: string;
  name: string;
  price: string;
  unit: string;
  featured?: boolean;
  points: string[];
};

const PACKAGES: Package[] = [
  {
    badge: "First 3 clients",
    name: "Intro teardown",
    price: "₱2,999",
    unit: "one-time",
    points: [
      "One location",
      "Up to 100 Google reviews",
      "Branded PDF report + fix-this-week plan",
      "3 reply drafts + 20-minute walkthrough",
      "Delivered within 48 hours",
    ],
  },
  {
    badge: "Core offer",
    name: "Standard teardown",
    price: "₱3,999",
    unit: "one-time",
    featured: true,
    points: [
      "One location",
      "Up to 100 Google reviews",
      "Branded PDF report + fix-this-week plan",
      "3 reply drafts + 20-minute walkthrough",
      "Delivered within 48 hours",
    ],
  },
  {
    badge: "After they trust you",
    name: "Monthly check-in",
    price: "₱1,999",
    unit: "per month",
    points: [
      "Monthly re-run for one location",
      "What changed since last month",
      "Fresh reply drafts",
      "Delivered manually while billing is offline",
    ],
  },
];

const STEPS = [
  {
    title: "Quote",
    text: "Use the scripts below. Intro price ₱2,999 for your first 3 clients, then ₱3,999 — one location, up to 100 reviews, PDF + 20-minute walkthrough, 48-hour delivery.",
  },
  {
    title: "Collect",
    text: "GCash number/QR, Maya, bank transfer or PayPal. Ask them to put the business name in the GCash note and send a screenshot or reference number.",
  },
  {
    title: "Log it",
    text: "Fill in the acknowledgment receipt below, save it, and print/email the PDF to the client. Download the CSV now and then for your income record.",
  },
  {
    title: "Deliver",
    text: "Run the audit on their real reviews → Download PDF → send using the delivery message → 20-minute walkthrough within 48 hours.",
  },
];

type Script = {
  id: string;
  title: string;
  tag: string;
  when: string;
  body: string;
};

const SCRIPTS: Script[] = [
  {
    id: "cold-dm",
    title: "Cold DM / Messenger opener",
    tag: "First touch",
    when: "Send after actually reading their Google reviews. Lead with one real observation — never a generic blast.",
    body: `Hi [Business name] team — I was reading your Google reviews and noticed [one specific thing, e.g. "a few customers mention long waits"]. I put together a short reputation teardown for [Business name]: an overall score, the top issues customers mention (with real quotes), what customers love, and 5 fixes for this week.

It's a [N]-page PDF plus a 20-minute walkthrough. My intro price for my first 3 clients is ₱2,999 (regular ₱3,999).

Want me to send a free one-page preview for [Business name]?`,
  },
  {
    id: "walk-in",
    title: "Walk-in / phone opener",
    tag: "Face to face",
    when: "30 seconds. Ask for permission before showing anything, and keep a one-page preview ready on your phone.",
    body: `Hi, I'm [Your name] — I help local businesses around [area] turn their Google reviews into more bookings. I'm not selling ads or software.

I looked at [Business name]'s reviews and made a free one-page preview of what customers keep mentioning. Can I show you? If it's useful, the full teardown is a [N]-page PDF with the top fixes and ready-to-edit reply drafts — ₱2,999 for my first 3 clients (regular ₱3,999).`,
  },
  {
    id: "scope-reply",
    title: "“What's included?” reply",
    tag: "Scope",
    when: "Paste this when someone asks what they get or why it costs that much.",
    body: `Happy to explain what's included. The teardown is ₱3,999 (₱2,999 for my first 3 clients) and covers one location and up to 100 Google reviews:

- A branded PDF report: reputation score, ranked complaint themes with real quotes, and what customers love
- A fix-this-week action plan and up to 3 reply drafts for unanswered negative reviews
- A 20-minute walkthrough call

Delivery is within 48 hours of payment. It doesn't include posting replies for you or removing reviews — those stay in your control. Want me to send a free one-page preview first?`,
  },
  {
    id: "follow-up",
    title: "Follow-up after 3 days",
    tag: "No reply yet",
    when: "One polite nudge with a deadline (your intro slots). Then leave it alone.",
    body: `Hi [Name], just following up on the reputation teardown for [Business name]. I noticed [specific observation] in your recent reviews and the fix looks straightforward. I have one intro slot left at ₱2,999 (regular ₱3,999) — want me to send the free preview so you can see what's inside before deciding?`,
  },
  {
    id: "payment",
    title: "Get paid via GCash",
    tag: "After they say yes",
    when: "Send right after they agree. Clear steps + one reference number = fewer back-and-forths.",
    body: `Great — here's how to confirm your teardown for [Business name]:

1. Send ₱[amount] via GCash to [GCash number] or scan the QR I sent. Please put "[Business name]" in the note.
2. Send me a screenshot of the receipt or the GCash reference number.
3. I'll send your acknowledgment receipt and start right away. Your PDF + 20-minute walkthrough will be delivered within 48 hours.

Prefer Maya or bank transfer? Tell me and I'll send those details.`,
  },
  {
    id: "delivery",
    title: "Delivery email / message",
    tag: "Deliver",
    when: "Attach the PDF and the acknowledgment receipt, then invite them to the 20-minute walkthrough.",
    body: `Hi [Name],

Attached is your reputation teardown for [Business name] — a [N]-page PDF covering:

- Your reputation score and what's driving it
- The top issues customers mention, with quotes from real reviews
- What customers love (and how to use it)
- A fix-this-week action plan
- Up to 3 ready-to-edit reply drafts

I've also attached your acknowledgment receipt for ₱[amount].

Next step: let's do the 20-minute walkthrough at [day/time options]. We'll pick your first two fixes and I'll walk you through posting the reply drafts.

Thanks,
[Your name]
[Phone / Messenger] · ReviewAudit`,
  },
  {
    id: "referral",
    title: "Testimonial & referral ask",
    tag: "After delivery",
    when: "One week after the walkthrough — when they've had a small win.",
    body: `Hi [Name], hope the first fixes are paying off. Two quick things:

1. If the teardown was useful, may I use one sentence from your feedback as a testimonial (first name + business only)?
2. Know one other local owner who'd find this useful? If they book, I'll re-run your report after 30 days at no extra charge.`,
  },
];

export default function SalesKit() {
  return (
    <main className="shell kit-page">
      <div className="no-print">
        {/* Hero */}
        <header className="kit-hero">
          <div>
            <p className="eyebrow">Sales kit · No DTI or PayMongo needed</p>
            <h1>
              Start collecting <em>GCash today.</em>
            </h1>
            <p className="lede">
              Scripts, scope, receipts and a delivery checklist for your first paying teardown clients. Quote
              ₱2,999–₱3,999, collect manually, log an acknowledgment receipt, and deliver within 48 hours.
            </p>
          </div>
          <aside className="kit-hero-card" aria-label="At a glance">
            <p className="eyebrow">At a glance</p>
            <ul>
              <li>₱2,999 intro / ₱3,999 standard per teardown</li>
              <li>Collect via GCash, Maya, bank transfer or PayPal</li>
              <li>48-hour delivery + 20-minute walkthrough</li>
              <li>Receipt log saves in this browser + CSV export</li>
              <li>No DTI, no PayMongo, no hosting required yet</li>
            </ul>
          </aside>
        </header>

        {/* 01 — Pricing */}
        <section className="kit-section" aria-labelledby="kit-pricing">
          <div className="kit-section-head">
            <p className="eyebrow">01 · Offers</p>
            <h2 id="kit-pricing">What to sell</h2>
            <p>
              Suggested Philippine pricing — adjust per client. Each teardown is one location and up to 100 Google
              reviews.
            </p>
          </div>
          <div className="kit-pricing-grid">
            {PACKAGES.map((pkg) => (
              <article key={pkg.name} className={`price-card card ${pkg.featured ? "featured" : ""}`}>
                <div>
                  <span className="price-badge">{pkg.badge}</span>
                </div>
                <h3>{pkg.name}</h3>
                <p className="price-value">
                  {pkg.price} <small>{pkg.unit}</small>
                </p>
                <ul className="price-list">
                  {pkg.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* 02 — Money flow */}
        <section className="kit-section" aria-labelledby="kit-flow">
          <div className="kit-section-head">
            <p className="eyebrow">02 · Money flow</p>
            <h2 id="kit-flow">How payment works today</h2>
            <p>
              No PayMongo account or DTI required — just a GCash/Maya number or QR (or PayPal for overseas clients).
            </p>
          </div>
          <ol className="kit-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="kit-step-n" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="alert alert-info">
            Using a personal GCash/Maya account works for starting out. Keep a simple log, separate business records
            once sales are steady, and register with DTI/BIR when you can. <strong>This kit is not tax or legal advice.</strong>
          </div>
        </section>

        {/* 03 — Scripts */}
        <section className="kit-section" aria-labelledby="kit-scripts">
          <div className="kit-section-head">
            <p className="eyebrow">03 · Messages</p>
            <h2 id="kit-scripts">Copy, replace the brackets, send</h2>
            <p>
              Fill in every [bracket] with real details. One specific observation from their reviews beats a paragraph
              of hype.
            </p>
          </div>
          <div className="script-grid">
            {SCRIPTS.map((script) => (
              <article className="script-card card" key={script.id}>
                <div className="script-head">
                  <div>
                    <span className="script-tag">{script.tag}</span>
                    <h3>{script.title}</h3>
                  </div>
                  <CopyButton text={script.body} label="Copy message" />
                </div>
                <p className="script-when">{script.when}</p>
                <pre className="script-body">{script.body}</pre>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* 04 — Receipt (the only section that prints) */}
      <section className="kit-section kit-receipt-section" aria-labelledby="kit-receipt">
        <div className="kit-section-head no-print">
          <p className="eyebrow">04 · Get paid</p>
          <h2 id="kit-receipt">Acknowledgment receipt</h2>
          <p>
            Fill this in once the GCash payment lands. Print or save it as a PDF for the client, and download the CSV
            for your own records. This is an acknowledgment receipt — <strong>not an official BIR receipt</strong>.
          </p>
        </div>
        <ReceiptGenerator />
      </section>

      <div className="no-print">
        {/* 05 — Deliver */}
        <section className="kit-section" aria-labelledby="kit-deliver">
          <div className="kit-section-head">
            <p className="eyebrow">05 · Deliver</p>
            <h2 id="kit-deliver">Intake, limits & delivery checklist</h2>
            <p>Say the scope out loud before taking payment so there are no surprises later.</p>
          </div>

          <div className="kit-deliver-grid">
            <div className="card kit-scope-card">
              <h3>Say this is included</h3>
              <ul className="kit-bullets good">
                <li>One location and up to 100 Google reviews</li>
                <li>A branded PDF report: reputation score, ranked complaint themes with real quotes, strengths</li>
                <li>A prioritised fix-this-week action plan</li>
                <li>Up to 3 reply drafts for unanswered negative reviews</li>
                <li>A 20-minute walkthrough call, delivered within 48 hours of payment</li>
              </ul>

              <h3>Say this is not included</h3>
              <ul className="kit-bullets bad">
                <li>Posting replies for them or managing their Google account</li>
                <li>Removing reviews or promising a higher rating</li>
                <li>Legal, medical or financial advice</li>
                <li>Extra locations or large batches — quote those separately</li>
              </ul>

              <h3>Collect before you start</h3>
              <ul className="kit-bullets neutral">
                <li>Business name, category, location and Google Maps link</li>
                <li>Their Google reviews: pasted, CSV (e.g. Google Maps Scraper export), or a link they approve you to work from</li>
                <li>Who the report is for and when they want the walkthrough</li>
                <li>Payment reference + the name they want on the receipt</li>
              </ul>
            </div>

            <div className="card kit-checklist-card">
              <KitChecklist />
            </div>
          </div>
        </section>

        {/* When to upgrade */}
        <section className="kit-upgrade">
          <div>
            <p className="eyebrow">When to upgrade</p>
            <h2>From manual GCash to in-app billing</h2>
            <p>
              When you have 3–5 paying clients, or a client asks for GCash/card checkout or monthly monitoring:
              register your DTI/BIR, open PayMongo Business with a live HTTPS website, and we add the in-app ₱1,999
              pay-to-unlock + subscriptions. Until then, this manual flow is all you need.
            </p>
          </div>
          <Link href="/" className="btn btn-primary">
            Run a teardown
          </Link>
        </section>
      </div>
    </main>
  );
}
