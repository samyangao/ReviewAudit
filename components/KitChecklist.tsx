"use client";

import { useState } from "react";

const STORAGE_KEY = "reviewaudit.kit.checklist.v1";
const CLIENT_KEY = "reviewaudit.kit.checklist.client.v1";

const ITEMS = [
  { id: "paid", label: "Payment confirmed & acknowledgment receipt saved" },
  { id: "collected", label: "Reviews collected for the real business" },
  { id: "details", label: "Business details double-checked" },
  { id: "analysis", label: "Analysis run & sanity-checked" },
  { id: "replies", label: "Reply drafts edited with real contact details" },
  { id: "pdf", label: "PDF downloaded & opened once" },
  { id: "delivered", label: "Delivery message sent with PDF + walkthrough invite" },
  { id: "asked", label: "Testimonial & referral asked" },
  { id: "followup", label: "7-day follow-up scheduled" },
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

function loadClient(): string {
  try {
    return window.localStorage.getItem(CLIENT_KEY) || "";
  } catch {
    return "";
  }
}

function saveClient(client: string): void {
  try {
    window.localStorage.setItem(CLIENT_KEY, client);
  } catch {
    // ignore
  }
}

export default function KitChecklist() {
  const [checks, setChecks] = useState<Checks>(loadChecks);
  const [client, setClient] = useState<string>(loadClient);
  const doneCount = ITEMS.filter((item) => checks[item.id]).length;

  const toggle = (id: string) => {
    setChecks((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      saveChecks(next);
      return next;
    });
  };

  const updateClient = (value: string) => {
    setClient(value);
    saveClient(value);
  };

  const reset = () => {
    setChecks({});
    saveChecks({});
    setClient("");
    saveClient("");
  };

  return (
    <div className="checklist">
      <div className="checklist-head">
        <h2>Delivery checklist</h2>
        <span aria-label={`${doneCount} of ${ITEMS.length} steps done`}>
          {doneCount} of {ITEMS.length} done
        </span>
      </div>

      <label className="client-line">
        <span>Client</span>
        <input
          type="text"
          value={client}
          onChange={(e) => updateClient(e.target.value)}
          placeholder="Client or business name"
          maxLength={100}
          autoComplete="off"
        />
      </label>

      <ul className="checks">
        {ITEMS.map((item) => {
          const inputId = `kit-check-${item.id}`;
          const checked = Boolean(checks[item.id]);
          return (
            <li key={item.id} className={`check-item ${checked ? "is-done" : ""}`}>
              <input id={inputId} type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
              <label htmlFor={inputId}>{item.label}</label>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        className="text-link foot-link"
        onClick={reset}
        disabled={doneCount === 0 && !client.trim()}
      >
        Start fresh for next client
      </button>
    </div>
  );
}
