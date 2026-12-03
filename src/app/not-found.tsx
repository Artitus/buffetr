import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/seo/PageShell";

export const metadata: Metadata = {
  title: "Not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <PageShell>
      <h1 className="text-5xl font-bold leading-none" style={{ color: "#fb4d5a" }}>
        404
      </h1>
      <p className="mt-4 text-[var(--wr-muted)]">Page not found.</p>
      <p className="mt-6 font-mono text-sm">
        <Link href="/" className="underline decoration-[var(--wr-dim)] underline-offset-4 hover:decoration-[var(--wr-fg)]">
          Back to board →
        </Link>
      </p>
    </PageShell>
  );
}
