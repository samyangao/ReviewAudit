import Link from "next/link";
import AuditForm from "@/components/AuditForm";
import { sampleBusiness, sampleReviews } from "@/lib/sample-data";
import { listReportMetas } from "@/lib/store";

export const dynamic = "force-dynamic";

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default async function HomePage() {
  const recent = await listReportMetas(5);
  const serverHasKey = Boolean(process.env.OPENAI_API_KEY?.trim());

  return (
    <main className="home-page">
      <div className="home-wrap">
        <AuditForm serverHasKey={serverHasKey} sampleBusiness={sampleBusiness} sampleReviews={sampleReviews} />

        {recent.length > 0 ? (
          <section className="recent" aria-label="Recent reports">
            <h2>Recent</h2>
            <ul>
              {recent.map((meta) => (
                <li key={meta.id}>
                  <Link href={`/report/${meta.id}`}>
                    <span className="recent-name">{meta.businessName}</span>
                    <span className="recent-meta">
                      {meta.score}/100 · {meta.grade} · {fmtDate(meta.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <p className="home-foot">Reports are saved on this computer. No account needed.</p>
      </div>
    </main>
  );
}
