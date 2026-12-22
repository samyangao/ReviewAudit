"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { parseCsvText, parseReviewsText, reviewsToPasteText, type ParseResult } from "@/lib/parse";
import { computeStats } from "@/lib/stats";
import { LLM_CHANGED_EVENT, loadLlmConfig, OPEN_SETTINGS_EVENT, type LlmConfig } from "@/lib/llm-config";
import type { BusinessInfo, Engine, Review } from "@/lib/types";

type InputTab = "link" | "paste" | "upload";

const LOADING_MESSAGES = [
  "Reading the reviews…",
  "Grouping complaint and praise themes…",
  "Checking response gaps and risk signals…",
  "Drafting owner replies…",
];

type LinkFetchMeta = {
  provider: string;
  providerLabel: string;
  sourceUrl: string;
  placeName?: string;
  listedTotal: number | null;
  listedAvg: number | null;
  collected: number;
  partial: boolean;
  warnings: string[];
};

type LinkFetchResponse = {
  business?: Partial<BusinessInfo>;
  reviews?: Review[];
  meta?: LinkFetchMeta;
  error?: string;
  hint?: string;
  code?: string;
};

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
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [editingBiz, setEditingBiz] = useState(false);

  const [tab, setTab] = useState<InputTab>("link");
  const [pasteText, setPasteText] = useState("");
  const [csvResult, setCsvResult] = useState<ParseResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Google Maps link auto-fetch state.
  const [linkUrl, setLinkUrl] = useState("");
  const [linkResult, setLinkResult] = useState<ParseResult | null>(null);
  const [linkMeta, setLinkMeta] = useState<LinkFetchMeta | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkHint, setLinkHint] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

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

  const active =
    tab === "link"
      ? { result: linkResult, error: null as string | null }
      : tab === "paste"
        ? pasteState
        : { result: csvResult, error: csvError };
  const parsed = active.result;
  const stats = useMemo(() => (parsed && parsed.reviews.length > 0 ? computeStats(parsed.reviews) : null), [parsed]);

  const analyzing = loading !== null;
  const busy = analyzing || fetching;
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
    if (!analyzing) return;
    const id = window.setInterval(() => {
      setLoadingMsgIndex((i) => (i + 1) % LOADING_MESSAGES.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [analyzing]);

  useEffect(() => {
    return () => {
      analyzeAbortRef.current?.abort();
      fetchAbortRef.current?.abort();
    };
  }, []);

  const loadSample = () => {
    setTab("paste");
    setCsvError(null);
    setError(null);
    setEditingBiz(false);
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
      setCsvError("Please choose a .csv file. To paste raw text instead, use Paste reviews.");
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
      setEditingBiz(false);
      if (result.business) {
        if (result.business.name) setName(result.business.name);
        if (result.business.category) setCategory(result.business.category);
        if (result.business.location) setLocation(result.business.location);
        if (result.business.mapsUrl) setMapsUrl(result.business.mapsUrl);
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

  const cancelFetch = () => {
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    setFetching(false);
  };

  const fetchFromLink = async () => {
    const raw = linkUrl.trim();
    if (!raw) {
      setLinkError("Paste a Google Maps link first.");
      setLinkHint("Example: https://maps.google.com/… or a share link like https://maps.app.goo.gl/…");
      return;
    }
    if (busy) return;
    setError(null);
    setLinkError(null);
    setLinkHint(null);
    setLinkResult(null);
    setLinkMeta(null);
    setFetching(true);
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    try {
      const res = await fetch("/api/reviews/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as LinkFetchResponse | null;
      if (!res.ok) {
        setLinkError(data?.error || `Could not fetch reviews from that link (${res.status}).`);
        setLinkHint(
          data?.hint ||
            "Try a different Google Maps link, paste the reviews instead, or add an Outscraper API key for complete fetching.",
        );
        return;
      }
      const reviews = Array.isArray(data?.reviews) ? data.reviews : [];
      const meta = data?.meta;
      if (!meta || reviews.length === 0) {
        setLinkError("No reviews were found for that link.");
        setLinkHint("Paste the link to the specific business, or use Paste reviews / Upload CSV.");
        return;
      }
      const business = data?.business ?? {};
      setLinkResult({
        reviews,
        business,
        format: meta.provider === "outscraper" ? "Google Maps link · Outscraper" : "Google Maps link",
        warnings: [],
      });
      setLinkMeta(meta);
      setEditingBiz(false);
      if (business.name) setName(business.name);
      if (business.category) setCategory(business.category);
      if (business.location) setLocation(business.location);
      setMapsUrl(business.mapsUrl || meta.sourceUrl || raw);
    } catch (e) {
      if ((e as DOMException | undefined)?.name === "AbortError") return;
      setLinkError("Could not reach the server. Make sure the app is still running, then try again.");
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setFetching(false);
      }
    }
  };

  const cancelAnalyze = () => {
    analyzeAbortRef.current?.abort();
    analyzeAbortRef.current = null;
    setLoading(null);
  };

  const analyze = async (mode: Engine) => {
    if (busy) return;
    if (!name.trim()) {
      setError("Add the business name before generating a report.");
      setEditingBiz(true);
      return;
    }
    if (!parsed || parsed.reviews.length === 0) {
      setError("Add some reviews first — fetch them from a Google Maps link, paste them, or upload a CSV.");
      return;
    }
    if (parsed.reviews.length > 1000) {
      setError(
        `You loaded ${parsed.reviews.length.toLocaleString()} reviews. The limit is 1,000 per report — trim the file or analyze a sample.`,
      );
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

    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business, reviews: parsed.reviews, mode, llm }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok) {
        setError(data?.error || `The request failed (${res.status}). Check the terminal for details.`);
        setLoading(null);
        return;
      }
      if (data?.id) {
        router.push(`/report/${data.id}`);
        return; // keep the inline progress up while the report page loads
      }
      setError("The server did not return a report. Check the terminal for details.");
      setLoading(null);
    } catch (e) {
      if ((e as DOMException | undefined)?.name === "AbortError") return;
      setError("Could not reach the server. Make sure `npm run dev` (or `npm start`) is still running, then try again.");
      setLoading(null);
    } finally {
      if (analyzeAbortRef.current === controller) analyzeAbortRef.current = null;
    }
  };

  const canSubmit = Boolean(parsed && parsed.reviews.length > 0 && name.trim()) && !busy;
  const stepNumber = (loadingMsgIndex % LOADING_MESSAGES.length) + 1;
  const stepCount = LOADING_MESSAGES.length;

  const coverageText = (() => {
    if (tab === "link" && linkMeta && linkResult) {
      if (linkMeta.listedTotal != null) {
        return `${linkMeta.collected} of ${linkMeta.listedTotal.toLocaleString("en-US")} fetched`;
      }
      return `${linkMeta.collected} fetched`;
    }
    if (tab === "paste") return "Pasted reviews";
    if (tab === "upload") return uploadName ? "CSV upload" : "";
    return "";
  })();

  const notes = [
    ...(tab === "link" && linkMeta && linkResult ? linkMeta.warnings : []),
    ...(parsed?.warnings ?? []),
  ].slice(0, 2);

  const showBizEditor = Boolean(parsed && stats && (editingBiz || !name.trim()));

  return (
    <div className="audit">
      <h1 className="audit-title">New audit</h1>
      <p className="audit-sub">Paste a Google Maps link.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void analyze(aiReady ? "ai" : "demo");
        }}
      >
        {tab === "link" ? (
          <>
            <div className="link-fetch-row">
              <div className="input-wrap">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" />
                  <path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" />
                </svg>
                <input
                  type="url"
                  className="link-input"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    if (linkError) {
                      setLinkError(null);
                      setLinkHint(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void fetchFromLink();
                    }
                  }}
                  placeholder="https://maps.app.goo.gl/…"
                  aria-label="Google Maps link"
                  maxLength={800}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={fetching || analyzing}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void fetchFromLink()}
                disabled={fetching || analyzing || !linkUrl.trim()}
              >
                {fetching ? "Fetching…" : "Fetch"}
              </button>
            </div>

            <div className="alt-links">
              <span>or</span>
              <button type="button" className="text-link" onClick={() => setTab("paste")} disabled={busy}>
                Paste reviews
              </button>
              <button type="button" className="text-link" onClick={() => setTab("upload")} disabled={busy}>
                Upload CSV
              </button>
              <button type="button" className="text-link" onClick={loadSample} disabled={busy}>
                Use sample
              </button>
            </div>

            {fetching ? (
              <div className="progress-line standalone" role="status" aria-live="polite">
                <span className="progress-text">Fetching reviews…</span>
                <span className="progress-bar indeterminate" aria-hidden="true">
                  <i />
                </span>
                <button type="button" className="text-link" onClick={cancelFetch}>
                  Cancel
                </button>
              </div>
            ) : null}

            {linkError ? (
              <div className="alert alert-error" role="alert">
                <strong>{linkError}</strong>
                {linkHint ? <span className="alert-hint">{linkHint}</span> : null}
              </div>
            ) : null}
          </>
        ) : tab === "paste" ? (
          <>
            <div className="panel">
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
              <div className="panel-row">
                <p className="hint">
                  Separate reviews with a blank line. Start each with <code>rating/5 — date — name</code>.
                </p>
                <div className="panel-actions">
                  {pasteText.trim() ? (
                    <button type="button" className="text-link" onClick={clearPaste} disabled={busy}>
                      Clear
                    </button>
                  ) : (
                    <button type="button" className="text-link" onClick={loadSample} disabled={busy}>
                      Load sample
                    </button>
                  )}
                  <button type="button" className="text-link" onClick={() => setTab("link")} disabled={busy}>
                    Back to link
                  </button>
                </div>
              </div>
            </div>
            {pasteState.error && pasteText.trim() ? (
              <div className="alert alert-warn" role="status">
                {pasteState.error}
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="panel">
              <label
                className={`dropzone ${dragOver ? "drag" : ""}`}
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
                  Any CSV with rating, text, date, reviewer and replied columns — Google Maps Scraper exports work too.
                </span>
              </label>
              <div className="panel-row">
                <p className="hint">Up to 1,000 reviews · 20 MB max.</p>
                <div className="panel-actions">
                  <button type="button" className="text-link" onClick={downloadTemplate}>
                    Download template
                  </button>
                  <button type="button" className="text-link" onClick={() => setTab("link")} disabled={busy}>
                    Back to link
                  </button>
                </div>
              </div>
            </div>
            {csvError ? (
              <div className="alert alert-warn" role="status">
                {csvError}
              </div>
            ) : null}
          </>
        )}

        {parsed && parsed.reviews.length > 0 && stats ? (
          <div className="result-card">
            {showBizEditor ? (
              <div className="biz-edit">
                <label className="field">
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
                    autoFocus={!name.trim()}
                  />
                </label>
                <div className="field-grid">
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
                      placeholder="e.g. Quezon City"
                      maxLength={160}
                      autoComplete="off"
                    />
                  </label>
                </div>
                <div className="biz-edit-row">
                  <span className="hint">Used on the report header.</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      if (name.trim()) setEditingBiz(false);
                    }}
                    disabled={!name.trim()}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="result-biz">
                <div>
                  <b>{name.trim() || "Untitled business"}</b>
                  <span>{[category.trim(), location.trim()].filter(Boolean).join(" · ") || "Add a category and location"}</span>
                </div>
                <button type="button" className="text-link" onClick={() => setEditingBiz(true)} disabled={busy}>
                  Edit
                </button>
              </div>
            )}

            <div className="result-stats">
              <div className="result-nums">
                <b>{stats.total}</b> review{stats.total === 1 ? "" : "s"} ·{" "}
                <b>{stats.avgRating != null ? stats.avgRating.toFixed(1) : "—"}</b> average ·{" "}
                <b>{stats.rated > 0 ? `${stats.negativePct}%` : "—"}</b> rated 1–2★
              </div>
              {coverageText ? <div className="result-cov">{coverageText}</div> : null}
            </div>

            {notes.map((note) => (
              <p className="result-note" key={note}>
                {note}
              </p>
            ))}

            <div className="result-actions">
              <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
                Generate report
              </button>
              {aiReady ? (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => void analyze("demo")}
                  disabled={!canSubmit}
                >
                  Use demo mode
                </button>
              ) : (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}
                  disabled={busy}
                >
                  Add AI key
                </button>
              )}
            </div>

            {analyzing ? (
              <div
                className="progress-line"
                role="status"
                aria-live="polite"
                title={LOADING_MESSAGES[loadingMsgIndex]}
              >
                <span className="progress-text">
                  Generating… step {stepNumber} of {stepCount}
                </span>
                <span className="progress-bar" aria-hidden="true">
                  <i style={{ width: `${(stepNumber / stepCount) * 100}%` }} />
                </span>
                <button type="button" className="text-link" onClick={cancelAnalyze}>
                  Cancel
                </button>
              </div>
            ) : null}

            {error ? (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            ) : null}
          </div>
        ) : null}
      </form>
    </div>
  );
}
