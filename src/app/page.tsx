import Link from "next/link";
import { Boxes, ShieldCheck, SlidersHorizontal } from "lucide-react";

const foundationItems = [
  {
    icon: SlidersHorizontal,
    title: "Modular setup",
    detail: "Enable only the modules a business needs, from simple stock counts to recipes, utilities, and POS.",
  },
  {
    icon: ShieldCheck,
    title: "Owner-controlled access",
    detail: "Closed signup. Owners create staff accounts and review full audit diffs while staff see operational logs.",
  },
  {
    icon: Boxes,
    title: "Unified ledger",
    detail: "Stock transactions, waste, transfers, sales, and two-way Google Sheets sync derive from one ledger.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-canvas text-ink px-4 py-10 sm:px-8 safe-top safe-bottom">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2 max-w-[65ch]">
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              StockLedger
            </h1>
            <p className="text-[14px] text-ink-muted">
              Modular inventory, sales, and profit tracking built on Next.js and Supabase.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-accent-gradient px-5 text-[14px] font-medium text-accent-ink transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-92"
            >
              Sign in
            </Link>
            <Link
              href="/setup"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist"
            >
              Setup wizard
            </Link>
          </div>
        </header>

        <section
          aria-label="System overview"
          className="grid grid-cols-1 divide-y divide-border rounded-[12px] border border-border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          {foundationItems.map(({ icon: Icon, title, detail }) => (
            <div key={title} className="flex flex-col gap-2 p-5">
              <div className="flex items-center gap-2 text-ink">
                <Icon className="h-4 w-4 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
                <h2 className="text-[16px] font-semibold leading-snug">{title}</h2>
              </div>
              <p className="text-[14px] text-ink-muted">{detail}</p>
            </div>
          ))}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[13px] font-medium text-ink-muted">
          <span>Phase 1, Component 1: config, PWA manifest, and OKLCH design tokens</span>
          <span className="tabular rounded-full bg-accent-soft px-3 py-1 text-[12px] font-medium text-accent">
            Ready
          </span>
        </footer>
      </div>
    </main>
  );
}
