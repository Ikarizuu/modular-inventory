import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ExpirationList } from "@/components/inventory/expiration-list";
import { requireActiveUser } from "@/lib/auth/roles";
import { loadBatchStock } from "@/lib/inventory/batch-stock";
import { createClient } from "@/lib/supabase/server";
import { businessDate, formatShortDate } from "@/lib/utils/dates";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Expiration and batches" };

export default async function ExpiringPage() {
  const [context, settings] = await Promise.all([requireActiveUser(), getBusinessSettings()]);
  if (!settings?.modules.expiration) redirect("/inventory");

  const { locations, available, stock, error } = await loadBatchStock(await createClient(), context);
  const today = businessDate(settings.timezone);

  return (
    <section className="space-y-5">
      <header>
        <Link href="/inventory" className="inline-flex min-h-11 items-center gap-2 font-medium text-accent hover:underline">
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden /> Inventory
        </Link>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Expiration and batches</h1>
          <time dateTime={today} className="tabular font-medium text-ink-muted">
            {formatShortDate(today)} ({settings.timezone})
          </time>
        </div>
      </header>
      {error || !stock || !available ? (
        <p role="alert" className="text-danger">Could not load batch balances. Refresh the page to try again.</p>
      ) : !locations.length ? (
        <p>{context.isOwner ? "Add an active location to track batches." : "Ask the owner to assign you to a location."}</p>
      ) : !available.length ? (
        <p>No stock on hand. Open an item in Inventory and record stock in to start tracking batches.</p>
      ) : (
        <ExpirationList items={available} locations={locations} balances={stock} today={today} />
      )}
    </section>
  );
}
