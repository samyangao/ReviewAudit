import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAccessGateEnabled, safeNextPath } from "@/lib/access";

export const metadata: Metadata = {
  title: "Enter access code",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  if (!isAccessGateEnabled()) redirect("/");
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const error = params.error;

  return (
    <main className="shell access-page">
      <section className="card access-card">
        <p className="eyebrow">Private preview</p>
        <h1>Enter access code</h1>
        <p className="access-lede">ReviewAudit is limited to invited users right now.</p>

        <form className="access-form" action="/api/access" method="post">
          <input type="hidden" name="next" value={next} />
          <label className="field">
            <span>Access code</span>
            <input
              type="password"
              name="code"
              placeholder="Access code"
              autoComplete="current-password"
              autoFocus
              required
              maxLength={200}
            />
          </label>

          {error === "rate" ? (
            <div className="alert alert-error" role="alert">
              Too many attempts. Wait a few minutes and try again.
            </div>
          ) : error ? (
            <div className="alert alert-error" role="alert">
              That access code isn&apos;t right. Try again.
            </div>
          ) : null}

          <button type="submit" className="btn btn-primary btn-lg">
            Unlock
          </button>
        </form>
      </section>
    </main>
  );
}
