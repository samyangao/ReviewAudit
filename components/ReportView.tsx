"use client";

import { useEffect, useState } from "react";
import type { Review, Severity, Theme, Report } from "@/lib/types";
import CopyButton from "./CopyButton";
import Stars from "./Stars";

type ReportTab = "summary" | "issues" | "strengths" | "actions" | "replies";

const TABS: { id: ReportTab; label: string }[] = [
  { id: "summary", label: "Summary" },
  { id: "issues", label: "Issues" },
  { id: "strengths", label: "Strengths" },
  { id: "actions", label: "Actions" },
  { id: "replies", label: "Replies" },
];

const STARS = [5, 4, 3, 2, 1] as const;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function severityLabel(sev: Severity | undefined): string {
  const s = sev ?? "medium";
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} priority`;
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

function pickEvidence(theme: Theme, byId: Map<string, Review>, kind: "praise" | "complaint", limit: number): Review[] {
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

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}

function QuoteMeta({ review }: { review: Review }) {
  return (
    <em>
      <Stars rating={review.rating} /> {review.author ?? "Anonymous"}
      {review.rating != null ? ` · ${review.rating}★` : ""}
      {review.date ? ` · ${review.date}` : ""}
    </em>
  );
}

export default function ReportView({ report }: { report: Report }) {
  const { business, stats, analysis } = report;
  const byId = new Map(report.reviews.map((r) => [r.id, r]));
  const actionsKey = `reviewaudit.report.actions.v1.${report.id}`;
  const repliesKey = `reviewaudit.report.replies.v1.${report.id}`;

  const [tab, setTab] = useState<ReportTab>("issues");
  const [openIssue, setOpenIssue] = useState(0);
  const [openQuotes, setOpenQuotes] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [replyEdits, setReplyEdits] = useState<Record<string, string>>({});
  const [shared, setShared] = useState(false);

  // Load persisted checklist + edited replies after mount (keeps SSR markup deterministic).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(actionsKey);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            const clean: Record<number, boolean> = {};
            for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
              const idx = Number(key);
              if (Number.isInteger(idx) && idx >= 0 && typeof value === "boolean") clean[idx] = value;
            }
            setDone(clean);
          }
        }
      } catch {
        // Storage unavailable — checklist still works for this visit.
      }
      try {
        const raw = window.localStorage.getItem(repliesKey);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            const clean: Record<string, string> = {};
            for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
              if (typeof value === "string") clean[key] = value;
            }
            setReplyEdits(clean);
          }
        }
      } catch {
        // Storage unavailable — replies still editable for this visit.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [actionsKey, repliesKey]);

  const toggleAction = (index: number) => {
    setDone((prev) => {
      const next = { ...prev, [index]: !prev[index] };
      try {
        window.localStorage.setItem(actionsKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetActions = () => {
    setDone({});
    try {
      window.localStorage.removeItem(actionsKey);
    } catch {
      // ignore
    }
  };

  const updateReply = (reviewId: string, value: string, original: string) => {
    setReplyEdits((prev) => {
      const next = { ...prev };
      if (value === original) delete next[reviewId];
      else next[reviewId] = value;
      try {
        if (Object.keys(next).length === 0) window.localStorage.removeItem(repliesKey);
        else window.localStorage.setItem(repliesKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetReply = (reviewId: string) => {
    setReplyEdits((prev) => {
      const next = { ...prev };
      delete next[reviewId];
      try {
        if (Object.keys(next).length === 0) window.localStorage.removeItem(repliesKey);
        else window.localStorage.setItem(repliesKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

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

  const generated = fmtDate(report.createdAt);
  const metaBits = [business.category, business.location].filter(Boolean).join(" · ");
  const engineLabel = report.engine === "ai" ? `AI analysis · ${report.model}` : "Offline demo analysis · heuristic";
  const isSample = business.name === "Northside Dental Studio" && stats.total === 38;
  const toplineLabel = isSample ? "Sample report" : report.engine === "demo" ? "Offline demo analysis" : "Reputation teardown";
  const topPriority = analysis.actions[0];
  const doneCount = analysis.actions.filter((_, i) => done[i]).length;
  const openIndex = openIssue < analysis.complaints.length ? openIssue : 0;
  const openTheme = analysis.complaints[openIndex];
  const scorePct = Math.max(0, Math.min(100, analysis.overallScore));

  return (
    <main className="report-page">
      <article className="report">
        <div className="r-topline">
          <span>
            {toplineLabel} · {generated}
          </span>
          {business.mapsUrl ? (
            <>
              <span aria-hidden="true">·</span>
              <a href={business.mapsUrl} target="_blank" rel="noopener noreferrer">
                Google Maps ↗
              </a>
            </>
          ) : null}
        </div>

        <header className="r-header">
          <div>
            <h1>{business.name}</h1>
            {metaBits ? <p className="r-meta">{metaBits}</p> : null}
            <p className="r-thesis">{analysis.headline}</p>
          </div>
          <div
            className="r-score"
            role="img"
            aria-label={`Reputation score ${analysis.overallScore} out of 100, grade ${analysis.grade}`}
          >
            <div className="r-score-num">
              <b>{analysis.overallScore}</b>
              <span>/100</span>
            </div>
            <div className="r-grade">Grade {analysis.grade}</div>
            <div className="r-bar">
              <i style={{ width: `${scorePct}%` }} />
            </div>
          </div>
        </header>

        <nav className="r-nav no-print" aria-label="Report sections">
          <div className="r-tabs" role="tablist" aria-label="Report views">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`r-tab ${tab === t.id ? "active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="r-actions">
            <button type="button" className="text-link" onClick={() => void shareReport()}>
              {shared ? "Link copied" : "Share"}
            </button>
            <a className="btn btn-primary" href={`/api/reports/${report.id}/pdf`} download>
              Download PDF
            </a>
          </div>
        </nav>

        <div className="r-content">
          {tab === "summary" ? (
            <section role="tabpanel" aria-label="Summary">
              <p className="lead">{analysis.executiveSummary}</p>

              <div className="summary-stats">
                <div className="sstat">
                  <span>Average rating</span>
                  <b>{stats.avgRating != null ? stats.avgRating.toFixed(1) : "—"}</b>
                  <small>{stats.avgRating != null ? `out of 5 · ${stats.rated} rated` : "no star ratings"}</small>
                </div>
                <div className="sstat">
                  <span>Reviews analyzed</span>
                  <b>{stats.total}</b>
                  <small>{stats.dateFrom ? `${stats.dateFrom} → ${stats.dateTo ?? "?"}` : "date range not given"}</small>
                </div>
                <div className="sstat">
                  <span>1–2★ share</span>
                  <b>{stats.rated > 0 ? `${stats.negativePct}%` : "—"}</b>
                  <small>{stats.rated > 0 ? `${stats.negative} of ${stats.rated} rated` : "no star ratings"}</small>
                </div>
                <div className="sstat">
                  <span>Owner reply rate</span>
                  <b>{stats.responseRate != null ? `${stats.responseRate}%` : "—"}</b>
                  <small>
                    {stats.responseRate != null ? `${stats.repliedCount ?? 0} of ${stats.total} answered` : "reply data not included"}
                  </small>
                </div>
                <div className="sstat">
                  <span>Unanswered 1–2★</span>
                  <b>{stats.unrepliedNegative != null ? String(stats.unrepliedNegative) : "—"}</b>
                  <small>{stats.unrepliedNegative != null ? `of ${stats.negative} negative` : "reply data not included"}</small>
                </div>
              </div>

              <div className="summary-grid">
                <div className="chart-block">
                  <div className="chart-head">
                    <h3>Rating distribution</h3>
                    <span>
                      {stats.rated} of {stats.total} rated
                    </span>
                  </div>
                  <div className="dist">
                    {STARS.map((star) => {
                      const count = stats.distribution[String(star) as "1" | "2" | "3" | "4" | "5"];
                      const pct = stats.rated > 0 ? Math.round((count / stats.rated) * 100) : 0;
                      return (
                        <div className="dist-row" key={star}>
                          <span className="dist-label">{star} ★</span>
                          <span className="dist-track">
                            <span className={`dist-fill s${star}`} style={{ width: `${pct}%` }} />
                          </span>
                          <span className="dist-count">{count}</span>
                          <span className="dist-pct">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="chart-block">
                  <div className="chart-head">
                    <h3>Sentiment split</h3>
                    <span>by star rating</span>
                  </div>
                  {stats.rated > 0 ? (
                    <>
                      <div
                        className="sent-bar"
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
                    <p className="hint">No star ratings were included in this batch.</p>
                  )}
                  {stats.dateFrom || stats.dateTo || stats.responseRate == null ? (
                    <div className="chart-foot">
                      {stats.dateFrom || stats.dateTo ? (
                        <p>
                          Date range: {stats.dateFrom ?? "?"} → {stats.dateTo ?? "?"}
                        </p>
                      ) : null}
                      {stats.responseRate == null ? <p>Owner replies: not tracked in this import.</p> : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {analysis.risks.length > 0 ? (
                <div className="watchouts">
                  <h3>Watch-outs</h3>
                  {analysis.risks.map((risk) => (
                    <div className="watchout" key={risk.title}>
                      <span className={`risk-dot ${risk.severity}`} aria-hidden="true" />
                      <div>
                        <strong>{risk.title}</strong>
                        <p>{risk.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {tab === "issues" ? (
            <section role="tabpanel" aria-label="Issues">
              {topPriority ? (
                <div className="priority">
                  <span className="label">Top priority</span>
                  <b>{topPriority.title}</b>
                  <span className="when">{timeframeLabel(topPriority.timeframe)}</span>
                </div>
              ) : null}

              <div className="r-sec">
                <h2>Issues</h2>
                <span>{analysis.complaints.length} found</span>
              </div>

              {analysis.complaints.length === 0 ? (
                <EmptyState
                  title="No consistent complaint pattern found"
                  body="That is rare. Check that the batch includes negative feedback, or read the 3★ reviews for early warning signs before they become public complaints."
                />
              ) : (
                <>
                  {openTheme
                    ? (() => {
                        const quotes = pickEvidence(openTheme, byId, "complaint", 3);
                        const quoteKey = `issue-${openIndex}`;
                        const quotesOpen = Boolean(openQuotes[quoteKey]);
                        const visible = quotesOpen ? quotes : quotes.slice(0, 1);
                        return (
                          <article className="issue">
                            <div className="issue-head">
                              <h3>{openTheme.title}</h3>
                              <span className="issue-meta">
                                {openTheme.severity === "low" ? (
                                  severityLabel(openTheme.severity)
                                ) : (
                                  <b>{severityLabel(openTheme.severity)}</b>
                                )}{" "}
                                · {openTheme.mentions} mention{openTheme.mentions === 1 ? "" : "s"}
                              </span>
                            </div>
                            <p className="issue-sum">{openTheme.summary}</p>
                            {openTheme.fix ? (
                              <div className="fix">
                                <span className="label">Fix</span>
                                <p>{openTheme.fix}</p>
                              </div>
                            ) : null}
                            {quotes.length > 0 ? (
                              <div className="quotes">
                                {visible.map((rev) => (
                                  <div className="quote-row" key={rev.id}>
                                    <div>
                                      <p>“{truncate(rev.text, 520)}”</p>
                                      <QuoteMeta review={rev} />
                                    </div>
                                    {rev.id === quotes[0].id && quotes.length > 1 ? (
                                      <button
                                        type="button"
                                        className="text-link"
                                        onClick={() =>
                                          setOpenQuotes((q) => ({ ...q, [quoteKey]: !q[quoteKey] }))
                                        }
                                      >
                                        {quotesOpen ? "Show fewer" : `+ ${quotes.length - 1} more`}
                                      </button>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="hint issue-note">Rating-only mentions: {openTheme.mentions}</p>
                            )}
                          </article>
                        );
                      })()
                    : null}

                  {analysis.complaints.map((theme, i) =>
                    i === openIndex ? null : (
                      <button
                        type="button"
                        className="issue-row"
                        key={theme.title}
                        onClick={() => setOpenIssue(i)}
                        aria-expanded={false}
                      >
                        <div>
                          <b>{theme.title}</b> &nbsp;{" "}
                          <span>
                            {severityLabel(theme.severity)} · {theme.mentions} mention
                            {theme.mentions === 1 ? "" : "s"}
                          </span>
                        </div>
                        <span className="plus" aria-hidden="true">
                          +
                        </span>
                      </button>
                    ),
                  )}
                </>
              )}
            </section>
          ) : null}

          {tab === "strengths" ? (
            <section role="tabpanel" aria-label="Strengths">
              <div className="r-sec">
                <h2>Strengths</h2>
                <span>{analysis.praise.length} found</span>
              </div>
              {analysis.praise.length === 0 ? (
                <EmptyState
                  title="No clear praise theme found"
                  body="Either this batch has little positive feedback, or the reviews are mostly rating-only. Add more written reviews and try again."
                />
              ) : (
                analysis.praise.map((theme, i) => {
                  const quotes = pickEvidence(theme, byId, "praise", 3);
                  const quoteKey = `praise-${i}`;
                  const quotesOpen = Boolean(openQuotes[quoteKey]);
                  const visible = quotesOpen ? quotes : quotes.slice(0, 1);
                  return (
                    <article className="strength" key={theme.title}>
                      <div className="strength-head">
                        <h3>{theme.title}</h3>
                        <span>
                          {theme.mentions} mention{theme.mentions === 1 ? "" : "s"} · {theme.sharePct}% of 4–5★
                        </span>
                      </div>
                      <p className="strength-sum">{theme.summary}</p>
                      {theme.fix ? (
                        <div className="fix">
                          <span className="label">Use it</span>
                          <p>{theme.fix}</p>
                        </div>
                      ) : null}
                      {quotes.length > 0 ? (
                        <div className="quotes">
                          {visible.map((rev) => (
                            <div className="quote-row" key={rev.id}>
                              <div>
                                <p>“{truncate(rev.text, 520)}”</p>
                                <QuoteMeta review={rev} />
                              </div>
                              {rev.id === quotes[0].id && quotes.length > 1 ? (
                                <button
                                  type="button"
                                  className="text-link"
                                  onClick={() => setOpenQuotes((q) => ({ ...q, [quoteKey]: !q[quoteKey] }))}
                                >
                                  {quotesOpen ? "Show fewer" : `+ ${quotes.length - 1} more`}
                                </button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </section>
          ) : null}

          {tab === "actions" ? (
            <section role="tabpanel" aria-label="Actions">
              <div className="action-top">
                <h2>Actions</h2>
                <div className="action-progress">
                  {doneCount} of {analysis.actions.length} done
                  {doneCount > 0 ? (
                    <button type="button" className="text-link" onClick={resetActions}>
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>
              {analysis.actions.length === 0 ? (
                <EmptyState
                  title="No actions in this batch"
                  body="Generate a new report with more written reviews to get a tailored action plan."
                />
              ) : (
                <ul className="action-list">
                  {analysis.actions.map((action, i) => {
                    const inputId = `report-action-${i}`;
                    const isDone = Boolean(done[i]);
                    return (
                      <li className={`action-row ${isDone ? "done" : ""}`} key={action.title}>
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={isDone}
                          onChange={() => toggleAction(i)}
                        />
                        <label className="action-body" htmlFor={inputId}>
                          <b>{action.title}</b>
                          <p>{action.detail}</p>
                          <span className="action-meta">
                            {timeframeLabel(action.timeframe)} · {effortLabel(action.effort)}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}

          {tab === "replies" ? (
            <section role="tabpanel" aria-label="Replies">
              <div className="r-sec">
                <h2>Replies</h2>
                <span>
                  {analysis.replies.length} draft{analysis.replies.length === 1 ? "" : "s"} · edits saved in this browser
                </span>
              </div>
              {analysis.replies.length === 0 ? (
                <EmptyState
                  title="No reply drafts in this batch"
                  body="Reply drafts are written for negative reviews. If every negative review was already answered, or there were no written negatives, there is nothing to draft here."
                />
              ) : (
                analysis.replies.map((reply) => {
                  const rev = byId.get(reply.reviewId);
                  if (!rev) return null;
                  const current = replyEdits[reply.reviewId] ?? reply.reply;
                  const edited = current !== reply.reply;
                  const words = current.trim() ? current.trim().split(/\s+/).length : 0;
                  return (
                    <article className="reply-card" key={reply.reviewId}>
                      <div className="reply-meta">
                        <Stars rating={rev.rating} />
                        <strong>{rev.author ?? "Anonymous"}</strong>
                        {rev.rating != null ? <span>· {rev.rating}★</span> : null}
                        {rev.date ? <span>· {rev.date}</span> : null}
                        {typeof rev.replied === "boolean" ? (
                          <span className={`mini-pill ${rev.replied ? "ok" : "warn"}`}>
                            {rev.replied ? "Owner already replied" : "No owner reply"}
                          </span>
                        ) : null}
                      </div>
                      <blockquote className="reply-quote">“{rev.text}”</blockquote>
                      <div className="reply-draft-head">
                        <span className="mini-label">Reply draft</span>
                      </div>
                      <textarea
                        className="reply-textarea"
                        value={current}
                        onChange={(e) => updateReply(reply.reviewId, e.target.value, reply.reply)}
                        aria-label={`Reply draft for ${rev.author ?? "reviewer"}`}
                      />
                      <div className="reply-foot">
                        <span>
                          <span className="saved">Saved</span> · {words} word{words === 1 ? "" : "s"}
                        </span>
                        <span className="right">
                          {edited ? (
                            <button
                              type="button"
                              className="text-link"
                              onClick={() => resetReply(reply.reviewId)}
                            >
                              Reset
                            </button>
                          ) : null}
                          <CopyButton text={current} label="Copy reply" />
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          ) : null}
        </div>

        <footer className="r-foot">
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
