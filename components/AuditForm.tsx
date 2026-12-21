"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { parseCsvText, parseReviewsText, reviewsToPasteText, type ParseResult } from "@/lib/parse";
import { computeStats } from "@/lib/stats";
import { LLM_CHANGED_EVENT, loadLlmConfig, OPEN_SETTINGS_EVENT, type LlmConfig } from "@/lib/llm-config";
import type { BusinessInfo, Engine, Review } from "@/lib/types";
import Stars from "./Stars";

type InputTab = "paste" | "upload";

const LOADING_MESSAGES = [
  "Reading the reviews…",
  "Grouping complaint and praise themes…",
  "Checking response gaps and risk signals…",
  "Drafting owner replies…",
  "Assembling your report…",
];

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export default function AuditForm({
  serverHasKey,
  sampleBusiness,
  sampleReviews,
}: {
  serverHasKey: boolean;
  sampleBusiness: BusinessInfo;
  sampleReviews: Review[];
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");

  const [tab, setTab] = useState<InputTab>("paste");
  const [pasteText, setPasteText] = useState("");
  const [csvResult, setCsvResult] = useState<ParseResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const [llmConfig, setLlmConfig] = useState<LlmConfig | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<Engine | null>(null);
  const [loadingMsgIndex, setLoadingMsgIndex] = useState(0);

  // Live-parse pasted reviews.
  const pasteState = useMemo((): { result: ParseResult | null; error: string | null } => {
    if (!pasteText.trim()) return { result: null, error: null };
    try {
      return { result: parseReviewsText(pasteText), error: null };
    } catch (e) {
      return { result: null, error: e instanceof Error ? e.message : "Could not read those reviews." };
    }
  }, [pasteText]);

  const active = tab === "paste" ? pasteState : { result: csvResult, error: csvError };
  const parsed = active.result;
  const stats = useMemo(() => (parsed && parsed.reviews.length > 0 ? computeStats(parsed.reviews) : null), [parsed]);

  const busy = loading !== null;
  const aiReady = configLoaded && (Boolean(llmConfig?.apiKey) || serverHasKey);

  useEffect(() => {
    const refresh = () => {
      setLlmConfig(loadLlmConfig());
      setConfigLoaded(true);
    };
    refresh();
    window.addEventListener(LLM_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(LLM_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  useEffect(() => {
    if (!busy) return;
    const id = window.setInterval(() => {
      setLoadingMsgIndex((i) => (i + 1) % LOADING_MESSAGES.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [busy]);

  const loadSample = () => {
    setTab("paste");
    setCsvError(null);
    setError(null);
    setName(sampleBusiness.name);
    setCategory(sampleBusiness.category ?? "");
    setLocation(sampleBusiness.location ?? "");
    setMapsUrl(sampleBusiness.mapsUrl ?? "");
    setPasteText(reviewsToPasteText(sampleReviews));
  };

  const clearPaste = () => {
    setPasteText("");
    setError(null);
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setCsvError(null);
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
      setCsvResult(null);
      setUploadName("");
      setCsvError("Please choose a .csv file. To paste raw text instead, use the Paste reviews tab.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setCsvResult(null);
      setUploadName("");
      setCsvError("That file is larger than 20 MB. Export one business at a time.");
      return;
    }
    try {
      const text = await file.text();
      const result = parseCsvText(text);
      setCsvResult(result);
      setUploadName(file.name);
      if (result.business) {
        if (!name.trim() && result.business.name) setName(result.business.name);
        if (!category.trim() && result.business.category) setCategory(result.business.category);
        if (!location.trim() && result.business.location) setLocation(result.business.location);
        if (!mapsUrl.trim() && result.business.mapsUrl) setMapsUrl(result.business.mapsUrl);
      }
    } catch (e) {
      setCsvResult(null);
      setUploadName("");
      setCsvError(e instanceof Error ? e.message : "Could not read that CSV file.");
    }
  };

  const downloadTemplate = () => {
    const csv = [
      "rating,date,reviewer,text,replied",
      '5,2026-10-02,Jamie R.,"Friendly staff and quick service.",yes',
      '2,2026-10-14,Marcus T.,"Waited 40 minutes past my appointment and nobody explained why.",no',
      '5,2026-10-20,Priya S.,"Easy to book and the team explained everything clearly.",no',
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "reviewaudit-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const analyze = async (mode: Engine) => {
    if (busy) return;
    if (!name.trim()) {
      setError("Add the business name before generating a report.");
      return;
    }
    if (!parsed || parsed.reviews.length === 0) {
      setError("Add some reviews first — paste them, upload a CSV, or load the sample audit.");
      return;
    }
    if (parsed.reviews.length > 1000) {
      setError(`You loaded ${parsed.reviews.length.toLocaleString()} reviews. The limit is 1,000 per report — trim the file or analyze a sample.`);
      return;
    }
    if (mode === "ai" && !aiReady) {
      setError("Add an AI key in Settings first, or run the offline demo analysis.");
      return;
    }

    setError(null);
    setLoadingMsgIndex(0);
    setLoading(mode);

    const business: BusinessInfo = {
      name: name.trim(),
      category: category.trim() || undefined,
      location: location.trim() || undefined,
      mapsUrl: mapsUrl.trim() || undefined,
    };
    const llm =
      mode === "ai" && llmConfig?.apiKey
        ? { apiKey: llmConfig.apiKey, baseUrl: llmConfig.baseUrl, model: llmConfig.model }
        : undefined;

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business, reviews: parsed.reviews, mode, llm }),
      });
      const data = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok) {
        setError(data?.error || `The request failed (${res.status}). Check the terminal for details.`);
        setLoading(null);
        return;
      }
      if (data?.id) {
        router.push(`/report/${data.id}`);
        return; // keep the loading overlay up while the report page loads
      }
      setError("The server did not return a report. Check the terminal for details.");
      setLoading(null);
    } catch {
      setError("Could not reach the server. Make sure `npm run dev` (or `npm start`) is still running, then try again.");
      setLoading(null);
    }
  };

  const canSubmit = Boolean(parsed && parsed.reviews.length > 0) && !busy;

  return (
    <div className="audit-form card">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void analyze(aiReady ? "ai" : "demo");
        }}
      >
        {/* Step 01 */}
        <section className="form-section">
          <div className="section-heading">
            <span className="step-badge">01</span>
            <div>
              <h2>The business</h2>
              <p>Who is this teardown for?</p>
            </div>
          </div>
          <div className="field-grid">
            <label className="field span-2">
              <span>
                Business name <em>*</em>
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Northside Dental Studio"
                maxLength={120}
                autoComplete="off"
              />
            </label>
            <label className="field">
              <span>Category</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Dental clinic"
                maxLength={80}
                autoComplete="off"
              />
            </label>
            <label className="field">
              <span>Location</span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Portland, OR"
                maxLength={160}
                autoComplete="off"
              />
            </label>
            <label className="field span-2">
              <span>
                Google Maps link <small>optional</small>
              </span>
              <input
                type="url"
                value={mapsUrl}
                onChange={(e) => setMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/…"
                maxLength={500}
                autoComplete="off"
              />
            </label>
          </div>
        </section>

        {/* Step 02 */}
        <section className="form-section">
          <div className="section-heading">
            <span className="step-badge">02</span>
            <div>
              <h2>The reviews</h2>
              <p>Paste them, upload a CSV, or try the sample.</p>
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label="Review input method">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "paste"}
              className={`tab ${tab === "paste" ? "active" : ""}`}
              onClick={() => setTab("paste")}
            >
              Paste reviews
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "upload"}
              className={`tab ${tab === "upload" ? "active" : ""}`}
              onClick={() => setTab("upload")}
            >
              Upload CSV
            </button>
          </div>

          {tab === "paste" ? (
            <div className="tab-panel">
              <textarea
                className="review-textarea"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                spellCheck={false}
                aria-label="Pasted reviews"
                placeholder={
                  "2/5 — 2026-09-14 — Marcus T. — replied: no\nWaited 40 minutes past my appointment and nobody explained why.\n\n5/5 — 2026-08-03 — Dana P.\nFriendly team and painless cleaning. Easy to book online."
                }
              />
              <div className="helper-row">
                <p className="hint">
                  Separate reviews with a blank line (or <code>---</code>). Start each with{" "}
                  <code>rating/5 — date — name</code> and add <code>replied: yes/no</code> if you know. Pipe rows like{" "}
                  <code>5 | 2026-08-02 | Jamie | Great visit</code> also work.
                </p>
                <div className="helper-actions">
                  <button type="button" className="btn btn-soft btn-sm" onClick={loadSample} disabled={busy}>
                    Load sample audit
                  </button>
                  {pasteText ? (
                    <button type="button" className="btn btn-text btn-sm" onClick={clearPaste} disabled={busy}>
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="tab-panel">
              <label
                className={`dropzone ${dragOver ? "drag" : ""} ${uploadName ? "has-file" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleFile(e.dataTransfer.files?.[0] ?? null);
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    void handleFile(file);
                  }}
                />
                <span className="dropzone-icon" aria-hidden="true">
                  ↑
                </span>
                <span className="dropzone-title">
                  {uploadName ? `Loaded: ${uploadName}` : "Drop a CSV here or click to browse"}
                </span>
                <span className="dropzone-sub">
                  Google Maps Scraper export (<code>user_reviews</code>) or any CSV with rating, text, date, reviewer and
                  replied columns
                </span>
              </label>
              <div className="helper-row">
                <p className="hint">
                  Exporting from Google Maps? Use the open-source <strong>gosom/google-maps-scraper</strong> with{" "}
                  <code>-extra-reviews</code> and upload its <code>results.csv</code> — we detect it automatically.
                </p>
                <div className="helper-actions">
                  <button type="button" className="btn btn-text btn-sm" onClick={downloadTemplate}>
                    Download CSV template
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Live preview / errors */}
          {active.error && tab === "paste" && pasteText.trim() ? (
            <div className="alert alert-warn" role="status">
              {active.error}
            </div>
          ) : null}
          {tab === "upload" && csvError ? (
            <div className="alert alert-warn" role="status">
              {csvError}
            </div>
          ) : null}

          {parsed && parsed.reviews.length > 0 && stats ? (
            <div className="parse-preview">
              <div className="parse-head">
                <div className="parse-title">
                  <strong>
                    {parsed.reviews.length} review{parsed.reviews.length === 1 ? "" : "s"} ready
                  </strong>
                  <span className="parse-format">{parsed.format}</span>
                </div>
                <div className="parse-chips">
                  {stats.avgRating != null ? <span className="chip solid">Avg {stats.avgRating.toFixed(1)}★</span> : null}
                  {stats.rated > 0 ? (
                    <>
                      <span className="chip pos">{stats.positivePct}% 4–5★</span>
                      <span className="chip neg">{stats.negativePct}% 1–2★</span>
                    </>
                  ) : (
                    <span className="chip">No star ratings</span>
                  )}
                </div>
              </div>

              {parsed.warnings.map((w) => (
                <div className="alert alert-warn" key={w}>
                  {w}
                </div>
              ))}

              <ul className="preview-list">
                {parsed.reviews.slice(0, 4).map((r) => (
                  <li key={r.id} className="preview-item">
                    <div className="preview-meta">
                      <Stars rating={r.rating} />
                      <span className="preview-author">{r.author ?? "Anonymous"}</span>
                      {r.date ? <span className="preview-date">· {r.date}</span> : null}
                      {typeof r.replied === "boolean" ? (
                        <span className={`mini-pill ${r.replied ? "ok" : "warn"}`}>
                          {r.replied ? "Replied" : "No reply"}
                        </span>
                      ) : null}
                    </div>
                    <p>{r.text ? truncate(r.text, 180) : "(rating only — counted in the numbers, skipped for themes)"}</p>
                  </li>
                ))}
              </ul>
              {parsed.reviews.length > 4 ? (
                <p className="preview-more">
                  + {parsed.reviews.length - 4} more review{parsed.reviews.length - 4 === 1 ? "" : "s"} will be analyzed
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        {error ? (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="submit-row">
          {aiReady ? (
            <>
              <div className="submit-main">
                <button type="submit" className="btn btn-primary btn-lg" disabled={!canSubmit}>
                  {busy ? "Building report…" : "Generate AI reputation report"}
                </button>
                <button
                  type="button"
                  className="btn btn-text"
                  onClick={() => void analyze("demo")}
                  disabled={!canSubmit}
                >
                  Run offline demo instead
                </button>
              </div>
              <p className="submit-note">
                Uses <strong>{llmConfig?.apiKey ? llmConfig.model : "your server AI key"}</strong> · usually 20–60 seconds ·
                reviews are sent only to the provider you configured.
              </p>
            </>
          ) : (
            <>
              <div className="submit-main">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  disabled={!canSubmit}
                  onClick={() => void analyze("demo")}
                >
                  {busy ? "Building report…" : "Run demo analysis — no key needed"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}
                  disabled={busy}
                >
                  Add AI key for full analysis
                </button>
              </div>
              <p className="submit-note">
                Demo mode uses a transparent keyword heuristic running on this machine. Add an AI key — or set{" "}
                <code>OPENAI_API_KEY</code> — for nuanced, grounded AI analysis.
              </p>
            </>
          )}
        </div>
      </form>

      {busy ? (
        <div className="loading-overlay" role="status" aria-live="polite">
          <div className="loading-card">
            <div className="spinner" aria-hidden="true" />
            <p className="loading-eyebrow">
              {loading === "ai"
                ? `AI analysis · ${llmConfig?.apiKey ? llmConfig.model : "server key"}`
                : "Offline demo analysis"}
            </p>
            <p className="loading-msg">{LOADING_MESSAGES[loadingMsgIndex]}</p>
            <div className="loading-bar" aria-hidden="true">
              <span />
            </div>
            <p className="loading-sub">
              {parsed
                ? `${parsed.reviews.length} review${parsed.reviews.length === 1 ? "" : "s"} · your report will open automatically`
                : "Working…"}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
