"use client";

import { useState } from "react";

const RECEIPTS_KEY = "reviewaudit.receipts.v1";
const COUNTER_KEY = "reviewaudit.receipt.counter.v1";

const METHODS = ["GCash", "Maya", "Bank transfer", "PayPal", "Cash"] as const;
type PaymentMethod = (typeof METHODS)[number];

type ReceiptForm = {
  receiptNo: string;
  date: string;
  clientName: string;
  businessName: string;
  amount: string;
  method: PaymentMethod;
  reference: string;
  scope: string;
  walkthrough: string;
  receivedBy: string;
  notes: string;
};

type SavedReceipt = ReceiptForm & {
  id: string;
  createdAt: string;
};

const DEFAULT_SCOPE =
  "Reputation Teardown — 1 location, up to 100 reviews, branded PDF report + 20-minute walkthrough.";

function todayLocal(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

function readCounter(): number {
  try {
    const n = Number(window.localStorage.getItem(COUNTER_KEY) || "0");
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function makeReceiptNo(date: string, seq: number): string {
  const compact = date.replace(/-/g, "") || todayLocal().replace(/-/g, "");
  return `RA-${compact}-${String(seq).padStart(3, "0")}`;
}

function formatPeso(value: string | number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "₱0.00";
  return `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function readSavedReceipts(): SavedReceipt[] {
  try {
    const raw = window.localStorage.getItem(RECEIPTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedReceipt =>
        Boolean(item && typeof item === "object" && typeof (item as SavedReceipt).id === "string"),
    );
  } catch {
    return [];
  }
}

function makeInitialForm(): ReceiptForm {
  const date = todayLocal();
  const seq = readCounter() + 1;
  return {
    receiptNo: makeReceiptNo(date, seq),
    date,
    clientName: "",
    businessName: "",
    amount: "3999",
    method: "GCash",
    reference: "",
    scope: DEFAULT_SCOPE,
    walkthrough: "",
    receivedBy: "ReviewAudit",
    notes: "Paid in full",
  };
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function ReceiptGenerator() {
  // This component is loaded client-side only (dynamic ssr:false), so reading
  // localStorage in lazy initialisers is safe and avoids hydration mismatches.
  const [form, setForm] = useState<ReceiptForm>(makeInitialForm);
  const [receipts, setReceipts] = useState<SavedReceipt[]>(readSavedReceipts);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function update<K extends keyof ReceiptForm>(key: K, value: ReceiptForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSavedId(null);
    if (error) setError("");
  }

  const saveReceipt = () => {
    if (!form.receiptNo.trim()) {
      setError("Add a receipt number.");
      return;
    }
    if (!form.clientName.trim()) {
      setError("Add the name of the person who paid.");
      return;
    }
    if (!form.businessName.trim()) {
      setError("Add the client's business name.");
      return;
    }
    const amountNumber = Number(form.amount);
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setError("Enter an amount greater than ₱0.");
      return;
    }

    const record: SavedReceipt = {
      ...form,
      receiptNo: form.receiptNo.trim(),
      clientName: form.clientName.trim(),
      businessName: form.businessName.trim(),
      reference: form.reference.trim(),
      scope: form.scope.trim(),
      walkthrough: form.walkthrough.trim(),
      receivedBy: form.receivedBy.trim() || "ReviewAudit",
      notes: form.notes.trim(),
      id: `rc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    const next = [record, ...receipts];
    setReceipts(next);
    try {
      window.localStorage.setItem(RECEIPTS_KEY, JSON.stringify(next));
      const trailingNumber = Number(record.receiptNo.match(/(\d+)$/)?.[1] || 0);
      const counter = Math.max(readCounter() + 1, Number.isFinite(trailingNumber) ? trailingNumber : 0);
      window.localStorage.setItem(COUNTER_KEY, String(counter));
    } catch {
      // Even if localStorage is unavailable, the receipt stays in memory and can be printed/exported.
    }
    setSavedId(record.id);
    setError("");
  };

  const startNew = () => {
    const date = todayLocal();
    const seq = readCounter() + 1;
    setForm((prev) => ({
      ...prev,
      receiptNo: makeReceiptNo(date, seq),
      date,
      clientName: "",
      businessName: "",
      reference: "",
      walkthrough: "",
    }));
    setSavedId(null);
    setError("");
  };

  const removeReceipt = (id: string) => {
    const next = receipts.filter((r) => r.id !== id);
    setReceipts(next);
    try {
      window.localStorage.setItem(RECEIPTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (savedId === id) setSavedId(null);
  };

  const downloadCsv = () => {
    if (receipts.length === 0) return;
    const header = [
      "Receipt No",
      "Date",
      "Client",
      "Business",
      "Amount (PHP)",
      "Method",
      "Reference",
      "Scope",
      "Walkthrough",
      "Received by",
      "Notes",
      "Recorded at",
    ];
    const rows = receipts.map((r) => [
      r.receiptNo,
      r.date,
      r.clientName,
      r.businessName,
      Number(r.amount).toFixed(2),
      r.method,
      r.reference,
      r.scope,
      r.walkthrough,
      r.receivedBy,
      r.notes,
      r.createdAt,
    ]);
    const csv = [header, ...rows].map((cols) => cols.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "reviewaudit-receipts.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const previewReceiptNo = form.receiptNo.trim() || "RA-…";
  const previewAmount = formatPeso(form.amount);

  return (
    <div className="receipt-generator">
      {/* Form + bookkeeping log (screen only) */}
      <div className="receipt-form no-print">
        <div className="field-grid">
          <label className="field">
            <span>Receipt no.</span>
            <input
              type="text"
              value={form.receiptNo}
              onChange={(e) => update("receiptNo", e.target.value)}
              maxLength={40}
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={form.date} onChange={(e) => update("date", e.target.value)} />
          </label>
          <label className="field">
            <span>
              Received from <em>*</em>
            </span>
            <input
              type="text"
              value={form.clientName}
              onChange={(e) => update("clientName", e.target.value)}
              placeholder="Owner / representative name"
              maxLength={120}
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>
              Business name <em>*</em>
            </span>
            <input
              type="text"
              value={form.businessName}
              onChange={(e) => update("businessName", e.target.value)}
              placeholder="e.g. Northside Dental Studio"
              maxLength={120}
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>
              Amount (PHP) <em>*</em>
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={form.amount}
              onChange={(e) => update("amount", e.target.value)}
            />
          </label>
          <label className="field">
            <span>Payment method</span>
            <select value={form.method} onChange={(e) => update("method", e.target.value as PaymentMethod)}>
              {METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              GCash / bank reference <small>optional</small>
            </span>
            <input
              type="text"
              value={form.reference}
              onChange={(e) => update("reference", e.target.value)}
              placeholder="e.g. 1234567890"
              maxLength={60}
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Received by</span>
            <input
              type="text"
              value={form.receivedBy}
              onChange={(e) => update("receivedBy", e.target.value)}
              placeholder="Your name or business"
              maxLength={80}
              autoComplete="off"
            />
          </label>
          <label className="field span-2">
            <span>In payment of</span>
            <input
              type="text"
              value={form.scope}
              onChange={(e) => update("scope", e.target.value)}
              maxLength={220}
            />
          </label>
          <label className="field span-2">
            <span>
              Walkthrough schedule <small>optional</small>
            </span>
            <input
              type="text"
              value={form.walkthrough}
              onChange={(e) => update("walkthrough", e.target.value)}
              placeholder="e.g. Sat 10:00 AM · Messenger call"
              maxLength={120}
              autoComplete="off"
            />
          </label>
          <label className="field span-2">
            <span>Notes</span>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
              placeholder="Paid in full"
              maxLength={80}
            />
          </label>
        </div>

        {error ? (
          <div className="alert alert-warn" role="alert">
            {error}
          </div>
        ) : null}
        {savedId ? (
          <div className="alert alert-ok" role="status">
            Receipt saved in this browser. Print or save the PDF for the client — download the CSV to keep a permanent
            log.
          </div>
        ) : null}

        <div className="receipt-actions">
          <button type="button" className="btn btn-primary" onClick={saveReceipt} disabled={Boolean(savedId)}>
            {savedId ? "Receipt saved ✓" : "Save receipt"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            Print / Save as PDF
          </button>
          <button type="button" className="btn btn-text" onClick={startNew}>
            + New receipt
          </button>
        </div>

        <p className="hint">
          Receipts are stored only in this browser (localStorage). Download the CSV for your bookkeeping. This is an
          acknowledgment receipt — <strong>not an official BIR receipt or invoice</strong>.
        </p>

        {receipts.length > 0 ? (
          <div className="saved-receipts">
            <div className="saved-head">
              <h3>
                Saved receipts <span className="count-badge">{receipts.length}</span>
              </h3>
              <button type="button" className="btn btn-soft btn-sm" onClick={downloadCsv}>
                Download CSV
              </button>
            </div>
            <ul className="saved-list">
              {receipts.map((r) => (
                <li key={r.id}>
                  <div className="saved-main">
                    <strong>
                      {r.receiptNo} · {formatPeso(r.amount)}
                    </strong>
                    <span>
                      {r.businessName || "—"} · {r.method}
                      {r.reference ? ` · Ref ${r.reference}` : ""} · {r.date}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="saved-delete"
                    onClick={() => removeReceipt(r.id)}
                    aria-label={`Delete receipt ${r.receiptNo}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Printable acknowledgment receipt */}
      <div className="receipt-preview" id="receipt-preview" aria-label="Acknowledgment receipt preview">
        <div className="receipt-top">
          <div className="receipt-brand">
            <strong>ReviewAudit</strong>
            <span>Reputation Teardown</span>
          </div>
          <div className="receipt-meta">
            <span className="receipt-tag">Acknowledgment receipt</span>
            <strong>{previewReceiptNo}</strong>
            <span>{form.date || "Date not set"}</span>
          </div>
        </div>

        <h3 className="receipt-title">Payment received</h3>
        <p className="receipt-amount">{previewAmount}</p>
        <p className="receipt-amount-note">{form.notes.trim() || "Paid in full"}</p>

        <dl className="receipt-rows">
          <div>
            <dt>Received from</dt>
            <dd>{form.clientName.trim() || "—"}</dd>
          </div>
          <div>
            <dt>Business</dt>
            <dd>{form.businessName.trim() || "—"}</dd>
          </div>
          <div>
            <dt>Payment method</dt>
            <dd>
              {form.method}
              {form.reference.trim() ? ` · Ref ${form.reference.trim()}` : ""}
            </dd>
          </div>
          <div>
            <dt>In payment of</dt>
            <dd>{form.scope.trim() || "—"}</dd>
          </div>
          {form.walkthrough.trim() ? (
            <div>
              <dt>Walkthrough</dt>
              <dd>{form.walkthrough.trim()}</dd>
            </div>
          ) : null}
        </dl>

        <div className="receipt-sign">
          <div>
            <strong>{form.receivedBy.trim() || "ReviewAudit"}</strong>
            <span>Received by</span>
          </div>
          <div>
            <strong>&nbsp;</strong>
            <span>Client signature</span>
          </div>
        </div>

        <p className="receipt-fine">
          This acknowledges payment received for professional services. It is not an official BIR receipt or invoice.
          Keep a copy for your records.
        </p>
      </div>
    </div>
  );
}
