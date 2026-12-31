"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { businessDate } from "@/lib/utils/dates";

// Sales are append-only. A count under the owner's RLS can detect new orders
// without downloading the ledger on every tick or enabling Realtime.
export function OrderWatch({ count, today, timezone, location }: {
  count: number | null; today: string; timezone: string; location: string;
}) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const client = createClient();
    const controller = new AbortController();
    let checking = false;

    async function check() {
      if (document.hidden || checking) return;
      if (businessDate(timezone) !== today) {
        router.refresh();
        return;
      }
      checking = true;
      try {
        const query = client.from("sales").select("id", { count: "exact", head: true })
          .eq("source", "pos").eq("business_date", today);
        if (location) query.eq("location_id", location);
        const result = await query.abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (result.error || result.count === null) {
          setOffline(true);
          return;
        }
        setOffline(false);
        if (result.count !== count) router.refresh();
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(check, 20000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [count, today, timezone, location, router]);

  return (
    <span role="status" className="text-xs font-medium text-ink-muted">
      {offline ? "Updates interrupted. Retrying…" : "Checks for orders every 20 seconds"}
    </span>
  );
}
