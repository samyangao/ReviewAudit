import Link from "next/link";
import AuditForm from "@/components/AuditForm";
import { isReviewFetchConfigured } from "@/lib/reviews-fetch";
import { sampleBusiness, sampleReviews } from "@/lib/sample-data";
import { listReportMetas } from "@/lib/store";

export const dynamic = "force-dynamic";

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function scoreTone(score: number): string {
  if (score >= 75) return "good";
  if (score >= 55) return "mid";
  return "low";
}

const BENEFITS = [
  ["Reputation score & executive summary", "A 0–100 score, letter grade and plain-English verdict."],
  ["Complaint themes ranked by evidence", "What's leaking trust, how often, and why it costs you money."],
  ["Quotes from real reviews", "Every theme is backed by the customer's own words."],
  ["A fix-this-week action plan", "Practical fixes sized as quick wins, medium lifts or projects."],
  ["3 ready-to-edit owner replies", "Empathetic drafts for the most damaging unanswered negative reviews."],
  ["Branded PDF report", "A polished PDF to present on a call or leave with the owner."],
];

export default async function HomePage() {
  const recent = await listReportMetas(6);
  const serverHasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const linkFetchAvailable = isReviewFetchConfigured();

  return (
    <main className="shell">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">AI reputation teardown for local businesses</p>
          <h1>
            Turn 200 reviews into your next <em>5 fixes.</em>
          </h1>
          <p className="lede">
            Turn reviews into a clear teardown: what customers love, what&apos;s costing you bookings, and the fixes to
            make this week — backed by real quotes.
          </p>
          <div className="hero-pills" aria-label="Report highlights">
            <span>Score &amp; exec summary</span>
            <span>Ranked complaint themes</span>
            <span>Fix-this-week plan</span>
            <span>Reply drafts</span>
            <span>Branded PDF</span>
          </div>
        </div>

        <aside className="hero-preview" aria-hidden="true">
          <div className="hp-head">
            <span className="hp-kicker">Sample teardown</span>
            <span className="hp-score">
              50<small>/100</small>
            </span>
          </div>
          <p className="hp-biz">Northside Dental Studio</p>
          <p className="hp-headline">Friendly, caring staff — undermined by billing &amp; cost surprises</p>
          <ul className="hp-list">
            <li>
              <span className="hp-dot red" />
              <div>
                <strong>Billing &amp; cost surprises</strong>
                <em>High priority · most-mentioned leak</em>
              </div>
            </li>
            <li>
              <span className="hp-dot amber" />
              <div>
                <strong>Phone &amp; follow-up gaps</strong>
                <em>High priority · unanswered calls &amp; emails</em>
              </div>
            </li>
            <li>
              <span className="hp-dot green" />
              <div>
                <strong>Friendly, caring staff</strong>
                <em>Top strength · most-praised theme</em>
              </div>
            </li>
          </ul>
          <p className="hp-foot">Bundled 38-review sample — load it below to see the full report.</p>
        </aside>
      </section>

      <div className="layout-grid">
        <AuditForm
          serverHasKey={serverHasKey}
          linkFetchAvailable={linkFetchAvailable}
          sampleBusiness={sampleBusiness}
          sampleReviews={sampleReviews}
        />

        <aside className="sidebar">
          <section className="card side-card">
            <p className="eyebrow">What you get</p>
            <h2>A teardown you can present in 10 minutes</h2>
            <ul className="benefit-list">
              {BENEFITS.map(([title, body]) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <span>{body}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card side-card">
            <div className="side-head">
              <p className="eyebrow">Recent reports</p>
              <span className="count-badge">{recent.length}</span>
            </div>
            {recent.length === 0 ? (
              <p className="empty-note">No reports yet. Run your first teardown and it will show up here.</p>
            ) : (
              <ul className="recent-list">
                {recent.map((meta) => (
                  <li key={meta.id}>
                    <Link href={`/report/${meta.id}`} className="recent-item">
                      <span className={`recent-score tone-${scoreTone(meta.score)}`}>{meta.score}</span>
                      <span className="recent-main">
                        <strong>{meta.businessName}</strong>
                        <small>
                          {fmtDate(meta.createdAt)} · {meta.total} review{meta.total === 1 ? "" : "s"} ·{" "}
                          {meta.engine === "ai" ? "AI" : "Demo"}
                        </small>
                      </span>
                      <span className="recent-arrow" aria-hidden="true">
                        →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card side-card privacy-card">
            <p className="eyebrow">Private by default</p>
            <p>
              Reports stay on this machine in <code>data/reports/</code>. Reviews leave only in AI mode, to the provider
              set in Settings.
            </p>
          </section>
        </aside>
      </div>

      <section id="how-it-works" className="how-strip card">
        <div className="how-step">
          <span className="how-num">1</span>
          <div>
            <h3>Collect</h3>
            <p>
              Paste reviews, upload a CSV (Google Maps Scraper exports work), or load the sample.
            </p>
          </div>
        </div>
        <div className="how-step">
          <span className="how-num">2</span>
          <div>
            <h3>Teardown</h3>
            <p>
              Stats are computed from the reviews. AI finds themes, fixes and replies — grounded in real review IDs.
            </p>
          </div>
        </div>
        <div className="how-step">
          <span className="how-num">3</span>
          <div>
            <h3>Present</h3>
            <p>
              Walk the owner through the score, leaks, plan and replies — then hand over the branded PDF.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
