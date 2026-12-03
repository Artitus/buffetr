import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/seo/PageShell";

export const metadata: Metadata = {
  title: "Not on the board",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <PageShell>
      <h1 className="text-5xl font-bold leading-none" style={{ color: "#fb4d5a" }}>
        404. COOKED.
      </h1>
      <p className="mt-4 text-[var(--wr-muted)]">That page isn&apos;t on the board.</p>
      <p className="mt-6 font-mono text-sm">
        <Link href="/" className="underline decoration-[var(--wr-dim)] underline-offset-4 hover:decoration-[var(--wr-fg)]">
          Back to the board →
        </Link>
      </p>
    </PageShell>
  );
}
