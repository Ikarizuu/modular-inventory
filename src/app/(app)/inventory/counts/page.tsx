import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CountSheet } from "@/components/inventory/count-sheet";
import { requireActiveUser } from "@/lib/auth/roles";
import { loadBatchStock } from "@/lib/inventory/batch-stock";
import { createClient } from "@/lib/supabase/server";
import { formatTimestamp } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";
import type { StockCount } from "@/types/database";

export const metadata = { title: "Stock counts" };

export default async function CountsPage() {
  const [context, settings, supabase] = await Promise.all([
    requireActiveUser(), getBusinessSettings(), createClient(),
  ]);
  const [{ locations, items, stock, error }, history] = await Promise.all([
    loadBatchStock(supabase, context),
    supabase.from("stock_counts")
      .select("id, location_id, count_type, actor_name, counted_lines, adjusted_lines, note, created_at")
      .order("created_at", { ascending: false }).limit(10).returns<StockCount[]>(),
  ]);
  const names = new Map(locations.map(({ id, name }) => [id, name]));

  return (
    <section className="space-y-6">
      <header>
        <Link href="/inventory" className="inline-flex min-h-11 items-center gap-2 font-medium text-accent hover:underline">
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden /> Inventory
        </Link>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Stock counts</h1>
      </header>

      {error || !items || !stock || history.error ? (
        <p role="alert" className="text-danger">Could not load stock counts. Refresh the page to try again.</p>
      ) : !locations.length ? (
        <p>{context.isOwner ? "Add an active location to start counting." : "Ask the owner to assign you to a location."}</p>
      ) : !items.length ? (
        <p>{context.isOwner ? "Add an item in Inventory before starting a count." : "Ask the owner to add items to Inventory."}</p>
      ) : (
        <CountSheet locations={locations} items={items} balances={stock} />
      )}

      {!history.error && (
        <section>
          <div className="flex items-center justify-between border-b border-border-strong">
            <h2 className="text-base font-semibold">Recent counts</h2>
            <Link href="/audit-logs" className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">
              View audit log
            </Link>
          </div>
          {!history.data.length && <p className="py-4 text-ink-muted">No counts saved yet.</p>}
          <ul className="divide-y divide-border">
            {history.data.map((count) => (
              <li key={count.id} className="flex flex-wrap justify-between gap-2 py-3">
                <div className="min-w-0 break-words">
                  <p className="font-semibold">
                    {count.count_type === "opening" ? "Opening" : "Closing"} count at {names.get(count.location_id) ?? "inactive location"}
                  </p>
                  <p className="text-ink-muted">{count.actor_name}</p>
                  {count.note && <p>{count.note}</p>}
                </div>
                <div className="tabular sm:text-right">
                  <p>{count.counted_lines} counted, {count.adjusted_lines} adjusted</p>
                  <time className="text-xs font-medium text-ink-muted" dateTime={count.created_at}>
                    {formatTimestamp(count.created_at, settings?.timezone)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
