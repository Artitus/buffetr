import Link from "next/link";
import { METRIC_PAGES } from "@/lib/seo/site";
import type { ReceiptSlug } from "@/lib/verdict";

export function ReceiptsNav({ current }: { current?: ReceiptSlug }) {
  return (
    <nav aria-label="Receipts" className="font-mono text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {METRIC_PAGES.map((page) => (
          <li key={page.slug}>
            <Link
              href={page.path}
              aria-current={current === page.slug ? "page" : undefined}
              className={`inline-block touch-manipulation py-1 sm:py-0 ${
                current === page.slug
                  ? "text-[var(--wr-fg)]"
                  : "text-[var(--wr-muted)] hover:text-[var(--wr-fg)]"
              }`}
            >
              {page.slug === "buffett" ? "Buffett Indicator" : page.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function PageShell({
  current,
  children,
}: {
  current?: ReceiptSlug;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[var(--wr-bg)] text-[var(--wr-fg)]">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 pt-5">
        <Link href="/" className="font-mono text-sm font-semibold tracking-[0.2em] text-[var(--wr-fg)]">
          BUFFETR
        </Link>
        <Link href="/" className="font-mono text-sm text-[var(--wr-muted)] hover:text-[var(--wr-fg)]">
          Board →
        </Link>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8">{children}</main>
      <footer className="mx-auto max-w-2xl border-t border-[var(--wr-border)] px-5 py-6">
        <ReceiptsNav current={current} />
        <p className="mt-4 font-mono text-[11px] text-[var(--wr-dim)]">
          Not advice. Just the number.
        </p>
      </footer>
    </div>
  );
}
