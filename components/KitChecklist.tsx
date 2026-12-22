"use client";

import { useState } from "react";

const STORAGE_KEY = "reviewaudit.kit.checklist.v1";

const ITEMS = [
  {
    id: "paid",
    label: "Payment confirmed & acknowledgment receipt saved",
    hint: "GCash / Maya / bank reference logged in the receipt generator above.",
  },
  {
    id: "collected",
    label: "Reviews collected for the real business",
    hint: "Paste, CSV upload, or a Google Maps Scraper export — use their actual reviews, not the sample.",
  },
  {
    id: "details",
    label: "Business details double-checked",
    hint: "Name, category, location and Google Maps link — typos end up on the cover of the PDF.",
  },
  {
    id: "analysis",
    label: "Analysis run & sanity-checked",
    hint: "Quotes are real, counts match, and the watch-outs make sense for this business.",
  },
  {
    id: "replies",
    label: "Reply drafts edited with real contact details",
    hint: "Replace [your phone or email] before the client posts any reply.",
  },
  {
    id: "pdf",
    label: "PDF downloaded & opened once",
    hint: "Check every page renders and the score/grade look right before sending it.",
  },
  {
    id: "delivered",
    label: "Delivery message sent with PDF + walkthrough invite",
    hint: "Use the delivery email template above with the client's real name and page count.",
  },
  {
    id: "asked",
    label: "Testimonial & referral asked",
    hint: "One sentence of feedback and one referral from a happy client is enough.",
  },
  {
    id: "followup",
    label: "7-day follow-up scheduled",
    hint: "Ask which fix they shipped and offer the monthly check-in.",
  },
];

type Checks = Record<string, boolean>;

function loadChecks(): Checks {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Checks = {};
    for (const item of ITEMS) {
      const value = (parsed as Record<string, unknown>)[item.id];
      if (typeof value === "boolean") out[item.id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function saveChecks(checks: Checks): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(checks));
  } catch {
    // Storage may be unavailable in private mode; the checklist still works for this visit.
  }
}

export default function KitChecklist() {
  const [checks, setChecks] = useState<Checks>(loadChecks);
  const doneCount = ITEMS.filter((item) => checks[item.id]).length;
  const pct = Math.round((doneCount / ITEMS.length) * 100);

  const toggle = (id: string) => {
    setChecks((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      saveChecks(next);
      return next;
    });
  };

  const reset = () => {
    setChecks({});
    saveChecks({});
  };

  return (
    <div className="kit-checklist">
      <div className="checklist-head">
        <div>
          <p className="eyebrow">Delivery checklist</p>
          <h3 className="kit-subtitle">Tick these before you hit send</h3>
        </div>
        <span className="checklist-progress" aria-label={`${doneCount} of ${ITEMS.length} steps done`}>
          {doneCount} / {ITEMS.length}
        </span>
      </div>

      <div
        className="progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={ITEMS.length}
        aria-valuenow={doneCount}
        aria-label="Delivery checklist progress"
      >
        <span style={{ width: `${pct}%` }} />
      </div>

      <ul className="kit-checks">
        {ITEMS.map((item) => {
          const inputId = `kit-check-${item.id}`;
          const checked = Boolean(checks[item.id]);
          return (
            <li key={item.id} className={checked ? "is-done" : ""}>
              <input id={inputId} type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
              <label htmlFor={inputId}>
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <button type="button" className="btn btn-text btn-sm" onClick={reset} disabled={doneCount === 0}>
        Reset checklist
      </button>
    </div>
  );
}
