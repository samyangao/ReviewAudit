import { promises as fs } from "fs";
import path from "path";
import type { Report, ReportMeta } from "./types";

const ID_RE = /^[a-z0-9][a-z0-9-]{5,31}$/;

export function isValidReportId(id: string): boolean {
  return ID_RE.test(id);
}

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

export async function saveReport(report: Report): Promise<void> {
  const dir = reportsDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(reportPath(report.id), JSON.stringify(report, null, 2), "utf8");
}

export async function getReport(id: string): Promise<Report | null> {
  if (!isValidReportId(id)) return null;
  try {
    const raw = await fs.readFile(reportPath(id), "utf8");
    const parsed = JSON.parse(raw) as Report;
    if (!parsed || typeof parsed !== "object" || !parsed.analysis || !parsed.business || !parsed.stats) return null;
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    console.error(`Failed to read report ${id}:`, error);
    return null;
  }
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

export async function listReportMetas(limit = 12): Promise<ReportMeta[]> {
  let files: string[];
  try {
    files = await fs.readdir(reportsDir());
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
    console.error("Failed to list reports:", error);
    return [];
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
