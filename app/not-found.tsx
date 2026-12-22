import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <section className="not-found">
        <p className="eyebrow">404 · Report not found</p>
        <h1>That teardown doesn&apos;t exist on this machine.</h1>
        <p>
          Reports are saved in <code>data/reports/</code>. If you moved the project or deleted that folder, the link will
          stop working — run a new audit instead.
        </p>
        <Link href="/" className="btn btn-primary">
          Start a new audit
        </Link>
      </section>
    </main>
  );
}
