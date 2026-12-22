# ReviewAudit Sales Kit (Philippines · manual GCash flow)

Use this kit to sell your first teardowns **before** you have a DTI registration or a PayMongo account. The same content is also available in the app at **`/kit`** with copy buttons, a printable receipt generator, and a delivery checklist.

> Not tax or legal advice. Using a personal GCash/Maya account works while starting out — keep a simple log and register with DTI/BIR once sales are steady.

---

## 1. Offers & launch pricing (PHP)

These are the locked launch prices. Review them after your first 10 paying clients. Extra locations or batches over 100 reviews should be quoted separately.

| Offer | Price | What's included |
| --- | --- | --- |
| **Report only** | **₱1,999** one-time | One location, up to 100 Google reviews, branded PDF report, fix-this-week action plan, up to 3 reply drafts, delivered within 48 hours. No walkthrough call. |
| **Teardown + walkthrough** | **₱2,999** one-time | Everything in Report only, plus a 20-minute walkthrough call. |
| **Launch promo** (first **5** clients) | **₱1,999** | Teardown + walkthrough at the Report-only price — walkthrough included. |
| **Monthly check-in** | **₱999 / month** | Monthly re-run for one location, what changed since last month, fresh reply drafts. Cancel anytime. |
| **Agency / multi-branch** | **₱4,999 / month** | Up to **5** audits per month. |

If you change prices later, update the offer cards and scripts in `components/SalesKit.tsx`, the receipt default amount in `components/ReceiptGenerator.tsx`, and this doc.

---

## 2. How payment works today (no DTI / no PayMongo)

1. **Quote** — use the scripts below. Launch promo: first 5 clients pay ₱1,999 with the walkthrough included. After that: ₱2,999 with walkthrough, or ₱1,999 report only.
2. **Collect** — GCash/Maya, bank transfer, or PayPal (for overseas clients). Ask the client to put the **business name in the GCash note** and send a **screenshot or reference number**.
3. **Log it** — fill in the acknowledgment receipt at `/kit`, save it, send the printed PDF to the client, and download the CSV for your records.
4. **Deliver** — run the audit on their real reviews in ReviewAudit → **Download PDF** → send with the delivery message → 20-minute walkthrough (when included) within 48 hours.

**Why not PayMongo Payment Links yet?** A PayMongo Individual account only supports QR Ph. GCash checkout, e-wallets and cards on a website require a Sole Proprietor (DTI) account with a live website, subject to approval. Billing stays manual until the app is deployed and you have DTI + a PayMongo Business account.

---

## 3. Copy-paste scripts

Replace every `[bracket]` with real details. One real observation from their reviews beats a paragraph of hype.

### Cold DM / Messenger opener

```text
Hi [Business name] team — I was reading your Google reviews and noticed [one specific thing, e.g. "a few customers mention long waits"]. I put together a short reputation teardown for [Business name]: an overall score, the top issues customers mention (with real quotes), what customers love, and 5 fixes for this week.

It's a PDF report plus a 20-minute walkthrough. My launch price for my first 5 clients is ₱1,999 with the walkthrough included (regular ₱2,999).

Want me to send a free one-page preview for [Business name]?
```

### Walk-in / phone opener

```text
Hi, I'm [Your name] — I help local businesses around [area] turn their Google reviews into more bookings. I'm not selling ads or software.

I looked at [Business name]'s reviews and made a free one-page preview of what customers keep mentioning. Can I show you? If it's useful, the full teardown is a PDF report with the top fixes and ready-to-edit reply drafts — ₱1,999 for my first 5 clients with the walkthrough included (regular ₱2,999).
```

### "What's included?" reply

```text
Happy to explain what's included. There are two options:

- Report only: ₱1,999 — branded PDF report, fix-this-week action plan and up to 3 reply drafts
- Teardown + walkthrough: ₱2,999 — everything in Report only plus a 20-minute walkthrough call

My launch promo for the first 5 clients is ₱1,999 with the walkthrough included. Each option covers one location and up to 100 Google reviews.

Delivery is within 48 hours of payment. It doesn't include posting replies for you or removing reviews — those stay in your control. Want me to send a free one-page preview first?
```

### Follow-up after 3 days

```text
Hi [Name], just following up on the reputation teardown for [Business name]. I noticed [specific observation] in your recent reviews and the fix looks straightforward. I still have a launch slot at ₱1,999 with the walkthrough included (regular ₱2,999) — want me to send the free preview so you can see what's inside before deciding?
```

### Get paid via GCash

```text
Great — here's how to confirm your teardown for [Business name]:

1. Send ₱[amount] via GCash to [GCash number] or scan the QR I sent. Please put "[Business name]" in the note.
2. Send me a screenshot of the receipt or the GCash reference number.
3. I'll send your acknowledgment receipt and start right away. Your PDF (and walkthrough, if included) will be delivered within 48 hours.

Prefer Maya or bank transfer? Tell me and I'll send those details.
```

### Delivery email / message

```text
Hi [Name],

Attached is your reputation teardown for [Business name] — a PDF report covering:

- Your reputation score and what's driving it
- The top issues customers mention, with quotes from real reviews
- What customers love (and how to use it)
- A fix-this-week action plan
- Up to 3 ready-to-edit reply drafts

I've also attached your acknowledgment receipt for ₱[amount].

Next step: if your package includes the 20-minute walkthrough, let's book it at [day/time options]. We'll pick your first two fixes and I'll walk you through posting the reply drafts.

Thanks,
[Your name]
[Phone / Messenger] · ReviewAudit
```

### Testimonial & referral ask (one week after delivery)

```text
Hi [Name], hope the first fixes are paying off. Two quick things:

1. If the teardown was useful, may I use one sentence from your feedback as a testimonial (first name + business only)?
2. Know one other local owner who'd find this useful? If they book, I'll re-run your report after 30 days at no extra charge.
```

---

## 4. Acknowledgment receipt

Generate, print/save as PDF, and log receipts at **`/kit` → Acknowledgment receipt**. The amount defaults to **₱2,999** (Teardown + walkthrough); change it to ₱1,999 for Report only or the launch promo. Everything is stored in your browser only, and you can download a CSV for bookkeeping.

Fields captured:

- Receipt no. (auto `RA-YYYYMMDD-001`, editable) · Date
- Received from (client name) · Business name
- Amount (PHP) · Payment method (GCash / Maya / Bank transfer / PayPal / Cash) · GCash/bank reference
- In payment of (scope) · Walkthrough schedule (optional) · Notes ("Paid in full")
- Received by (your name/business)

The printed receipt includes the line:

> This acknowledges payment received for professional services. It is not an official BIR receipt or invoice. Keep a copy for your records.

CSV export columns: `Receipt No, Date, Client, Business, Amount (PHP), Method, Reference, Scope, Walkthrough, Received by, Notes, Recorded at`.

---

## 5. Scope: say it out loud before taking payment

**Included**

- One location and up to 100 Google reviews
- A branded PDF report: reputation score, ranked complaint themes with real quotes, strengths
- A fix-this-week action plan
- Up to 3 reply drafts for unanswered negative reviews
- A 20-minute walkthrough call on the Teardown + walkthrough offer and launch promo (Report only has no call)
- Delivered within 48 hours of payment

**Not included**

- Posting replies for them or managing their Google account
- Removing reviews or promising a higher rating
- Legal, medical or financial advice
- Extra locations or large batches — quote separately

**Collect before you start**

- Business name, category, location and Google Maps link
- Their Google reviews: pasted, CSV (e.g. Google Maps Scraper export), or a link they approve you to work from
- Who the report is for and when they want the walkthrough
- Payment reference + the name they want on the receipt

---

## 6. Delivery checklist

- [ ] Payment confirmed & acknowledgment receipt saved
- [ ] Reviews collected for the real business (not the sample)
- [ ] Business details double-checked (name, category, location, Maps link)
- [ ] Analysis run & sanity-checked (real quotes, counts match, watch-outs make sense)
- [ ] Reply drafts edited with real contact details
- [ ] PDF downloaded & opened once
- [ ] Delivery message sent with PDF + walkthrough invite
- [ ] Testimonial & referral asked
- [ ] 7-day follow-up scheduled

In the app, this checklist is interactive on `/kit` and saves your progress in the browser.

---

## 7. When to upgrade to in-app billing

Billing stays manual for now. Once the app is deployed and you have **DTI + a PayMongo Business account** (and have reviewed pricing after your first 10 paying clients):

1. Register with **DTI** (sole proprietor) and **BIR**.
2. Open **PayMongo Business** with a live HTTPS website and activate GCash/cards (subject to approval).
3. Host ReviewAudit (e.g. Vercel) with a database (e.g. Supabase), then add the **PayMongo Checkout + webhook + gated PDF** flow (₱1,999 unlock) and subscriptions.

Until then, the manual flow above is all you need.
