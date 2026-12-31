"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { countTodayOrders } from "@/app/(app)/dashboard/actions";
import { businessDate } from "@/lib/utils/dates";

// Sales are append-only. A count under the owner's RLS can detect new orders
// without downloading the ledger on every tick or enabling Realtime.
export function OrderWatch({ count, today, timezone, location }: {
  count: number | null; today: string; timezone: string; location: string;
}) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let disposed = false;
    let checking = false;

    async function check() {
      if (document.hidden || checking) return;
      if (businessDate(timezone) !== today) {
        router.refresh();
        return;
      }
      checking = true;
      try {
        const current = await countTodayOrders(location);
        if (disposed) return;
        if (current === null) {
          setOffline(true);
          return;
        }
        setOffline(false);
        if (current !== count) router.refresh();
      } catch {
        if (!disposed) setOffline(true);
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(check, 20000);
    document.addEventListener("visibilitychange", check);
    return () => {
      disposed = true;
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
