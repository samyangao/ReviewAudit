import { promises as fs } from "fs";
import path from "path";
import type { Report, ReportMeta } from "./types";

const ID_RE = /^[a-z0-9][a-z0-9-]{5,31}$/;

export type StorageBackend = "supabase" | "local";

export type SupabaseConfig = {
  url: string;
  key: string;
  table: string;
};

export type ReportRow = {
  id: string;
  created_at: string;
  business_name: string;
  category: string | null;
  score: number;
  grade: string;
  engine: "ai" | "demo";
  total: number;
  avg_rating: number | null;
  report: Report;
};

type MetaRow = Omit<ReportRow, "report">;

export function isValidReportId(id: string): boolean {
  return ID_RE.test(id);
}

function isReport(value: unknown): value is Report {
  const r = value as Partial<Report> | null;
  return Boolean(r && typeof r === "object" && r.id && r.business && r.analysis && r.stats);
}

function sanitizeTable(raw: string | undefined): string {
  const cleaned = (raw ?? "").trim().replace(/[^a-zA-Z0-9_]/g, "");
  return cleaned || "reports";
}

/** Read Supabase config from env. Returns null only when neither var is set. */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!url && !key) return null;
  if (!url || !key) {
    throw new Error(
      "Supabase storage is partially configured. Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (and never expose the service role key to the browser).",
    );
  }
  return { url, key, table: sanitizeTable(process.env.SUPABASE_REPORTS_TABLE) };
}

export function storageBackend(): StorageBackend {
  const url = (process.env.SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  return url && key ? "supabase" : "local";
}

function isVercelRuntime(): boolean {
  return process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
}

/**
 * Resolve the active backend. Local filesystem is the dev/self-hosted fallback;
 * on Vercel we refuse to silently write ephemeral files — Supabase must be set.
 */
function resolveBackend(): SupabaseConfig | null {
  const cfg = getSupabaseConfig();
  if (cfg) return cfg;
  if (isVercelRuntime()) {
    throw new Error(
      "Report storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to your hosting environment.",
    );
  }
  return null;
}

function supabaseHeaders(cfg: SupabaseConfig, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function supabaseRequest(cfg: SupabaseConfig, pathAndQuery: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${cfg.url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: { ...supabaseHeaders(cfg), ...(init?.headers as Record<string, string> | undefined) },
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Supabase storage error (${res.status}): ${detail.slice(0, 300) || res.statusText}`);
  }
  return res;
}

export function reportToRow(report: Report): ReportRow {
  return {
    id: report.id,
    created_at: report.createdAt,
    business_name: report.business.name,
    category: report.business.category ?? null,
    score: Math.round(report.analysis.overallScore),
    grade: report.analysis.grade,
    engine: report.engine,
    total: report.stats.total,
    avg_rating: report.stats.avgRating,
    report,
  };
}

export function rowToMeta(row: MetaRow): ReportMeta {
  const avg = row.avg_rating == null ? null : Number(row.avg_rating);
  return {
    id: row.id,
    businessName: row.business_name,
    category: row.category ?? undefined,
    score: Number(row.score),
    grade: row.grade,
    engine: row.engine === "ai" ? "ai" : "demo",
    createdAt: row.created_at,
    total: Number(row.total),
    avgRating: avg != null && Number.isFinite(avg) ? avg : null,
  };
}

export function reportToMeta(report: Report): ReportMeta {
  return {
    id: report.id,
    businessName: report.business.name,
    category: report.business.category,
    score: report.analysis.overallScore,
    grade: report.analysis.grade,
    engine: report.engine,
    createdAt: report.createdAt,
    total: report.stats.total,
    avgRating: report.stats.avgRating,
  };
}

// ---------------------------------------------------------------------------
// Local filesystem backend (development / self-hosted fallback)
// ---------------------------------------------------------------------------

function dataDir(): string {
  return process.env.REVIEWAUDIT_DATA_DIR?.trim() || path.join(process.cwd(), "data");
}

function reportsDir(): string {
  return path.join(dataDir(), "reports");
}

function reportPath(id: string): string {
  if (!isValidReportId(id)) throw new Error("Invalid report id");
  return path.join(reportsDir(), `${id}.json`);
}

async function saveReportLocal(report: Report): Promise<void> {
  const dir = reportsDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(reportPath(report.id), JSON.stringify(report, null, 2), "utf8");
}

async function getReportLocal(id: string): Promise<Report | null> {
  try {
    const raw = await fs.readFile(reportPath(id), "utf8");
    const parsed: unknown = JSON.parse(raw);
    return isReport(parsed) ? parsed : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw error;
  }
}

async function listReportMetasLocal(limit: number): Promise<ReportMeta[]> {
  let files: string[];
  try {
    files = await fs.readdir(reportsDir());
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
    throw error;
  }

  const metas: ReportMeta[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const id = file.slice(0, -5);
    if (!isValidReportId(id)) continue;
    try {
      const raw = await fs.readFile(reportPath(id), "utf8");
      const report = JSON.parse(raw) as Report;
      if (report?.business?.name && report?.analysis) metas.push(reportToMeta(report));
    } catch {
      // Skip corrupt or half-written report files.
    }
  }
  metas.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return metas.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Public storage API (Supabase REST when configured, local fallback otherwise)
// ---------------------------------------------------------------------------

export async function saveReport(report: Report): Promise<void> {
  if (!isValidReportId(report.id)) throw new Error("Invalid report id");
  const cfg = resolveBackend();
  if (!cfg) {
    await saveReportLocal(report);
    return;
  }
  await supabaseRequest(cfg, `${cfg.table}?on_conflict=id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(reportToRow(report)),
  });
}

export async function getReport(id: string): Promise<Report | null> {
  if (!isValidReportId(id)) return null;
  try {
    const cfg = resolveBackend();
    if (!cfg) return await getReportLocal(id);
    const res = await supabaseRequest(cfg, `${cfg.table}?id=eq.${encodeURIComponent(id)}&select=report&limit=1`);
    const rows = (await res.json().catch(() => null)) as { report?: unknown }[] | null;
    const report = Array.isArray(rows) ? rows[0]?.report : null;
    return isReport(report) ? report : null;
  } catch (error) {
    console.error(`Failed to read report ${id}:`, error);
    return null;
  }
}

export async function listReportMetas(limit = 12): Promise<ReportMeta[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  try {
    const cfg = resolveBackend();
    if (!cfg) return await listReportMetasLocal(safeLimit);
    const res = await supabaseRequest(
      cfg,
      `${cfg.table}?select=id,created_at,business_name,category,score,grade,engine,total,avg_rating&order=created_at.desc&limit=${safeLimit}`,
    );
    const rows = (await res.json().catch(() => null)) as MetaRow[] | null;
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((row) => row && typeof row.id === "string" && isValidReportId(row.id))
      .map(rowToMeta)
      .slice(0, safeLimit);
  } catch (error) {
    console.error("Failed to list reports:", error);
    return [];
  }
}
