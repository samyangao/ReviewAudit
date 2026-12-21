"use client";

import Link from "next/link";
import { useState } from "react";
import type { Review, Severity, Theme, Report } from "@/lib/types";
import Stars from "./Stars";

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function scoreTone(score: number): "good" | "mid" | "low" {
  if (score >= 75) return "good";
  if (score >= 55) return "mid";
  return "low";
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function severityLabel(sev: Severity | undefined): string {
  return `${sev ?? "medium"} priority`;
}

function timeframeLabel(t: string): string {
  if (t === "today") return "Today";
  if (t === "this-week") return "This week";
  return "This month";
}

function effortLabel(e: string): string {
  if (e === "quick") return "Quick win";
  if (e === "medium") return "Medium lift";
  return "Project";
}

function pickEvidence(
  theme: Theme,
  byId: Map<string, Review>,
  kind: "praise" | "complaint",
  limit: number,
): Review[] {
  const seen = new Set<string>();
  const items: Review[] = [];
  for (const ev of theme.evidence) {
    if (seen.has(ev.reviewId)) continue;
    const rev = byId.get(ev.reviewId);
    if (!rev || !rev.text.trim()) continue;
    seen.add(rev.id);
    items.push(rev);
  }
  if (kind === "complaint") {
    items.sort((a, b) => (a.rating ?? 3) - (b.rating ?? 3) || b.text.length - a.text.length);
  }
  return items.slice(0, limit);
}

function SectionHead({
  num,
  kicker,
  title,
  intro,
}: {
  num: string;
  kicker: string;
  title: string;
  intro?: string;
}) {
  return (
    <div className="section-head">
      <div className="section-num" aria-hidden="true">
        {num}
      </div>
      <div>
        <p className="section-kicker">{kicker}</p>
        <h2>{title}</h2>
        {intro ? <p className="section-intro">{intro}</p> : null}
      </div>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state card">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}

function Quote({
  review,
  showReplied = true,
}: {
  review: Review;
  showReplied?: boolean;
}) {
  return (
    <figure className="quote">
      <blockquote>“{truncate(review.text, 520)}”</blockquote>
      <figcaption>
        <Stars rating={review.rating} />
        <span>{review.author ?? "Anonymous"}</span>
        {review.date ? <span>· {review.date}</span> : null}
        {showReplied && typeof review.replied === "boolean" ? (
          <span className={`mini-pill ${review.replied ? "ok" : "warn"}`}>{review.replied ? "Owner replied" : "No owner reply"}</span>
        ) : null}
      </figcaption>
    </figure>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button type="button" className={`copy-btn ${copied ? "copied" : ""}`} onClick={() => void copy()}>
      {copied ? "Copied ✓" : "Copy reply"}
    </button>
  );
}

function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const radius = 57;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dash = (clamped / 100) * circumference;
  return (
    <div className={`score-ring tone-${scoreTone(score)}`}>
      <svg viewBox="0 0 140 140" role="img" aria-label={`Reputation score ${score} out of 100, grade ${grade}`}>
        <circle cx="70" cy="70" r={radius} className="ring-track" />
        <circle
          cx="70"
          cy="70"
          r={radius}
          className="ring-fill"
          strokeDasharray={`${dash} ${circumference}`}
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div className="ring-center">
        <span className="ring-score">{score}</span>
        <span className="ring-max">/100</span>
      </div>
    </div>
  );
}

export default function ReportView({ report }: { report: Report }) {
  const { business, stats, analysis } = report;
  const byId = new Map(report.reviews.map((r) => [r.id, r]));
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [shared, setShared] = useState(false);
  const generated = fmtDate(report.createdAt);

  const shareReport = async () => {
    const url = window.location.href;
    const shareData = {
      title: `${business.name} — Reputation Teardown`,
      text: `${analysis.headline} · Reputation score ${analysis.overallScore}/100 (${analysis.grade})`,
      url,
    };
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if ((error as DOMException | undefined)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShared(true);
      window.setTimeout(() => setShared(false), 2000);
    } catch {
      // Clipboard API unavailable (non-secure context or permissions) — legacy fallback.
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        if (document.execCommand("copy")) {
          setShared(true);
          window.setTimeout(() => setShared(false), 2000);
        }
        ta.remove();
      } catch {
        // Nothing else we can do silently.
      }
    }
  };
  const metaBits = [business.category, business.location].filter(Boolean).join(" · ");
  const engineLabel = report.engine === "ai" ? `AI analysis · ${report.model}` : "Offline demo analysis · heuristic";

  const kpis: { label: string; value: string; sub: string; stars?: number | null }[] = [
    {
      label: "Average rating",
      value: stats.avgRating != null ? stats.avgRating.toFixed(1) : "—",
      sub: stats.avgRating != null ? `out of 5 · ${stats.rated} rated` : "no star ratings in batch",
      stars: stats.avgRating,
    },
    {
      label: "Reviews analyzed",
      value: String(stats.total),
      sub: stats.dateFrom ? `${stats.dateFrom} → ${stats.dateTo ?? "?"}` : "date range not provided",
    },
    {
      label: "1–2★ share",
      value: stats.rated > 0 ? `${stats.negativePct}%` : "—",
      sub: stats.rated > 0 ? `${stats.negative} of ${stats.rated} rated are negative` : "no star ratings in batch",
    },
    {
      label: "Owner reply rate",
      value: stats.responseRate != null ? `${stats.responseRate}%` : "—",
      sub:
        stats.responseRate != null
          ? `${stats.repliedCount ?? 0} of ${stats.total} reviews answered`
          : "reply data not in this import",
    },
    {
      label: "Unanswered 1–2★",
      value: stats.unrepliedNegative != null ? String(stats.unrepliedNegative) : "—",
      sub:
        stats.unrepliedNegative != null
          ? `of ${stats.negative} negative review${stats.negative === 1 ? "" : "s"}`
          : "reply data not in this import",
    },
  ];

  return (
    <main className="report-page">
      <article className="report">
        {/* Cover */}
        <header className="report-cover">
          <div className="cover-top">
            <span className="cover-eyebrow">Reputation teardown · {generated}</span>
            <span className={`engine-pill ${report.engine}`}>
              {report.engine === "ai" ? `AI · ${report.model}` : "Demo heuristic"}
            </span>
          </div>
          <div className="cover-grid">
            <div className="cover-copy">
              <h1>{business.name}</h1>
              {metaBits || business.mapsUrl ? (
                <p className="cover-meta">
                  {metaBits}
                  {metaBits && business.mapsUrl ? " · " : ""}
                  {business.mapsUrl ? (
                    <a href={business.mapsUrl} target="_blank" rel="noopener noreferrer">
                      View on Google Maps ↗
                    </a>
                  ) : null}
                </p>
              ) : null}
              <p className="cover-headline">{analysis.headline}</p>
            </div>
            <div className="cover-score">
              <ScoreRing score={analysis.overallScore} grade={analysis.grade} />
              <div className="cover-grade">
                <span className="grade-caption">Grade</span>
                <span className="grade-value">{analysis.grade}</span>
                <span className="grade-caption">Reputation score</span>
              </div>
            </div>
          </div>
          <div className="cover-summary">
            <span className="mini-label light">Executive summary</span>
            <p>{analysis.executiveSummary}</p>
          </div>
        </header>

        {/* Toolbar */}
        <div className="report-toolbar no-print">
          <div className="toolbar-meta">
            <span className="report-id">Report {report.id}</span>
            <span className="toolbar-engine">{engineLabel}</span>
          </div>
          <div className="toolbar-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void shareReport()}>
              {shared ? "Link copied" : "Share"}
            </button>
            <a className="btn btn-primary btn-sm" href={`/api/reports/${report.id}/pdf`} download>
              Download PDF
            </a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>
              Print / Save as PDF
            </button>
            <Link className="btn btn-text btn-sm" href="/">
              + New audit
            </Link>
          </div>
        </div>

        {report.engine === "demo" ? (
          <div className="demo-banner no-print">
            <strong>Offline demo analysis.</strong> Counts and quotes are real, but themes and reply drafts come from
            transparent keyword rules. Add an AI key in Settings and re-run for nuanced, grounded analysis.
          </div>
        ) : null}

        {/* 01 — Numbers */}
        <section className="report-section">
          <SectionHead
            num="01"
            kicker="The numbers"
            title="Reputation at a glance"
            intro="Computed directly from the imported reviews — no AI involved in these figures."
          />
          <div className="kpi-grid">
            {kpis.map((k) => (
              <div className="kpi-card card" key={k.label}>
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-value">{k.value}</span>
                {k.stars != null ? (
                  <Stars rating={k.stars} size="sm" />
                ) : null}
                <span className="kpi-sub">{k.sub}</span>
              </div>
            ))}
          </div>

          {analysis.risks.length > 0 ? (
            <div className="risk-block">
              <h3 className="subhead">Watch-outs</h3>
              <div className="risk-grid">
                {analysis.risks.map((risk) => (
                  <div className={`risk-card sev-${risk.severity}`} key={risk.title}>
                    <span className="risk-flag" aria-hidden="true">
                      !
                    </span>
                    <div>
                      <strong>{risk.title}</strong>
                      <p>{risk.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="charts-grid">
            <div className="chart-card card">
              <div className="chart-head">
                <h3>Rating distribution</h3>
                <span>
                  {stats.rated} of {stats.total} rated
                </span>
              </div>
              <div className="rating-bars">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = stats.distribution[String(star) as "1" | "2" | "3" | "4" | "5"];
                  const pct = stats.rated > 0 ? Math.round((count / stats.rated) * 100) : 0;
                  return (
                    <div className="rating-row" key={star}>
                      <span className="rating-label">
                        {star} <span className="star-char">★</span>
                      </span>
                      <div className="bar-track">
                        <div className={`bar-fill star-${star}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="rating-count">{count}</span>
                      <span className="rating-pct">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="chart-card card">
              <div className="chart-head">
                <h3>Sentiment split</h3>
                <span>by star rating</span>
              </div>
              {stats.rated > 0 ? (
                <>
                  <div
                    className="sentiment-bar"
                    role="img"
                    aria-label={`${stats.positivePct}% positive, ${stats.neutralPct}% neutral, ${stats.negativePct}% negative`}
                  >
                    {stats.positive > 0 ? (
                      <span className="seg pos" style={{ width: `${(stats.positive / stats.rated) * 100}%` }} />
                    ) : null}
                    {stats.neutral > 0 ? (
                      <span className="seg neu" style={{ width: `${(stats.neutral / stats.rated) * 100}%` }} />
                    ) : null}
                    {stats.negative > 0 ? (
                      <span className="seg neg" style={{ width: `${(stats.negative / stats.rated) * 100}%` }} />
                    ) : null}
                  </div>
                  <ul className="legend">
                    <li>
                      <span className="dot pos" /> Positive (4–5★) <strong>{stats.positivePct}%</strong>
                      <em>{stats.positive}</em>
                    </li>
                    <li>
                      <span className="dot neu" /> Neutral (3★) <strong>{stats.neutralPct}%</strong>
                      <em>{stats.neutral}</em>
                    </li>
                    <li>
                      <span className="dot neg" /> Negative (1–2★) <strong>{stats.negativePct}%</strong>
                      <em>{stats.negative}</em>
                    </li>
                  </ul>
                </>
              ) : (
                <p className="muted">No star ratings were included in this batch, so sentiment could not be split by rating.</p>
              )}
              <div className="chart-foot">
                {stats.dateFrom || stats.dateTo ? (
                  <p>
                    Date range: {stats.dateFrom ?? "?"} → {stats.dateTo ?? "?"}
                  </p>
                ) : null}
                {stats.responseRate == null ? <p>Owner replies: not tracked in this import.</p> : null}
              </div>
            </div>
          </div>
        </section>

        {/* 02 — Complaints */}
        <section className="report-section">
          <SectionHead
            num="02"
            kicker="The leaks"
            title="What is costing you customers"
            intro="Ranked by how many reviews mention each issue. Every quote below comes from the imported reviews."
          />
          {analysis.complaints.length === 0 ? (
            <EmptyState
              title="No consistent complaint pattern found"
              body="That is rare. Check that the batch includes negative feedback, or read the 3★ reviews for early warning signs before they become public complaints."
            />
          ) : (
            <div className="theme-list">
              {analysis.complaints.map((theme, i) => {
                const quotes = pickEvidence(theme, byId, "complaint", 3);
                const remaining = theme.mentions - quotes.length;
                return (
                  <article className={`theme-card complaint sev-${theme.severity ?? "medium"}`} key={theme.title}>
                    <div className="theme-rank" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <div className="theme-content">
                      <div className="theme-head">
                        <h3>{theme.title}</h3>
                        <div className="chips">
                          <span className={`chip sev ${theme.severity ?? "medium"}`}>{severityLabel(theme.severity)}</span>
                          <span className="chip">
                            {theme.mentions} mention{theme.mentions === 1 ? "" : "s"}
                          </span>
                          <span className="chip">{theme.sharePct}% of at-risk reviews</span>
                        </div>
                      </div>
                      <p className="theme-summary">{theme.summary}</p>
                      {theme.impact ? (
                        <div className="impact-box">
                          <span className="mini-label">Why it costs you</span>
                          <p>{theme.impact}</p>
                        </div>
                      ) : null}
                      {theme.fix ? (
                        <div className="fix-box">
                          <span className="fix-label">The fix</span>
                          <p>{theme.fix}</p>
                        </div>
                      ) : null}
                      {quotes.length > 0 ? (
                        <div className="quotes">
                          <span className="mini-label">In their words</span>
                          {quotes.map((rev) => (
                            <Quote key={rev.id} review={rev} />
                          ))}
                          {remaining > 0 ? (
                            <p className="more-mentions">
                              + {remaining} more review{remaining === 1 ? "" : "s"} mention this theme
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="more-mentions">Rating-only mentions: {theme.mentions}</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 03 — Praise */}
        <section className="report-section">
          <SectionHead
            num="03"
            kicker="The assets"
            title="What customers love"
            intro="Protect these strengths — and put them to work in your marketing and review requests."
          />
          {analysis.praise.length === 0 ? (
            <EmptyState
              title="No clear praise theme found"
              body="Either this batch has little positive feedback, or the reviews are mostly rating-only. Add more written reviews and try again."
            />
          ) : (
            <div className="praise-grid">
              {analysis.praise.map((theme) => {
                const quotes = pickEvidence(theme, byId, "praise", 1);
                const remaining = theme.mentions - quotes.length;
                return (
                  <article className="praise-card card" key={theme.title}>
                    <div className="praise-head">
                      <h3>{theme.title}</h3>
                    </div>
                    <div className="chips">
                      <span className="chip pos">
                        {theme.mentions} mention{theme.mentions === 1 ? "" : "s"}
                      </span>
                      <span className="chip">{theme.sharePct}% of 4–5★ reviews</span>
                    </div>
                    <p className="theme-summary">{theme.summary}</p>
                    {theme.fix ? (
                      <div className="fix-box praise">
                        <span className="fix-label">Leverage it</span>
                        <p>{theme.fix}</p>
                      </div>
                    ) : null}
                    {quotes.map((rev) => (
                      <Quote key={rev.id} review={rev} showReplied={false} />
                    ))}
                    {remaining > 0 ? (
                      <p className="more-mentions">
                        + {remaining} more review{remaining === 1 ? "" : "s"} mention this
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 04 — Action plan */}
        <section className="report-section">
          <SectionHead
            num="04"
            kicker="The plan"
            title="Fix this week"
            intro="Prioritised and sized. Tap an item to tick it off during your meeting or walkthrough."
          />
          {analysis.actions.length === 0 ? (
            <EmptyState title="No actions in this batch" body="Generate a new report with more written reviews to get a tailored action plan." />
          ) : (
            <ol className="action-list">
              {analysis.actions.map((action, i) => {
                const isDone = Boolean(done[i]);
                return (
                  <li className={`action-item ${isDone ? "done" : ""}`} key={action.title}>
                    <button
                      type="button"
                      className="action-check"
                      aria-pressed={isDone}
                      aria-label={isDone ? `Mark "${action.title}" as not done` : `Mark "${action.title}" as done`}
                      onClick={() => setDone((d) => ({ ...d, [i]: !d[i] }))}
                    >
                      {isDone ? "✓" : ""}
                    </button>
                    <div className="action-body">
                      <div className="action-top">
                        <h3>{action.title}</h3>
                        <div className="chips">
                          <span className={`chip time ${action.timeframe}`}>{timeframeLabel(action.timeframe)}</span>
                          <span className="chip ghost">{effortLabel(action.effort)}</span>
                        </div>
                      </div>
                      <p>{action.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* 05 — Reply playbook */}
        <section className="report-section">
          <SectionHead
            num="05"
            kicker="The playbook"
            title="Reply drafts"
            intro="Edit before posting — add your contact details, keep it human, and never include private or medical details."
          />
          {analysis.replies.length === 0 ? (
            <EmptyState
              title="No reply drafts in this batch"
              body="Reply drafts are written for negative reviews. If every negative review was already answered, or there were no written negatives, there is nothing to draft here."
            />
          ) : (
            <div className="reply-list">
              {analysis.replies.map((reply) => {
                const rev = byId.get(reply.reviewId);
                if (!rev) return null;
                return (
                  <article className="reply-card card" key={reply.reviewId}>
                    <div className="reply-review">
                      <div className="reply-meta">
                        <Stars rating={rev.rating} />
                        <strong>{rev.author ?? "Anonymous"}</strong>
                        {rev.date ? <span>· {rev.date}</span> : null}
                        {typeof rev.replied === "boolean" ? (
                          <span className={`mini-pill ${rev.replied ? "ok" : "warn"}`}>
                            {rev.replied ? "Owner already replied" : "No owner reply"}
                          </span>
                        ) : null}
                      </div>
                      <blockquote className="quote plain">“{rev.text}”</blockquote>
                    </div>
                    <div className="reply-draft">
                      <div className="reply-draft-head">
                        <span className="mini-label">Your reply draft</span>
                        <CopyButton text={reply.reply} />
                      </div>
                      <p className="reply-text">{reply.reply}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="report-footer">
          <p>
            Generated with ReviewAudit on {generated} · {engineLabel} · Based on {stats.total} customer review
            {stats.total === 1 ? "" : "s"} supplied for this audit.
          </p>
          <p>
            AI-assisted summaries can make mistakes — verify quotes, figures and claims before sharing. Counts reflect only
            the imported reviews and may not include every review on Google. This report is not legal, medical or financial
            advice.
          </p>
        </footer>
      </article>
    </main>
  );
}
