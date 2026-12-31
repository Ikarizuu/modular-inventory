import { itemPhotos } from "@/lib/inventory/photos";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Register } from "@/components/sales/register";
import { requireActiveUser } from "@/lib/auth/roles";
import { loadRows } from "@/lib/inventory/batch-stock";
import type { StockLocation } from "@/lib/inventory/movements";
import type { MenuItem } from "@/lib/sales/pos";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Point of sale" };

export default async function PosPage() {
  const client = await createClient();
  const [user, settings, photos, places, menu] = await Promise.all([
    requireActiveUser(), getBusinessSettings(), itemPhotos(client),
    loadRows<StockLocation>((start, end) => client.from("locations").select("id, name")
      .eq("is_active", true).order("sort_order").order("name").order("id").range(start, end)),
    loadRows<MenuItem>((start, end) => client.from("pos_catalog")
      .select("id, name, sku, base_unit, category, selling_price")
      .order("name").order("id").range(start, end)),
  ]);
  if (!settings?.setup_completed || !settings.modules.pos) redirect("/inventory");
  const locations = places?.filter((place) => user.isOwner || user.locationIds.includes(place.id));
  if (locations?.length && menu?.length) {
    const menuPhotos: Record<string, string> = {};
    for (const item of menu) {
      const photo = photos[item.id];
      if (photo) menuPhotos[item.id] = photo;
    }
    return <Register locations={locations} menu={menu} photos={menuPhotos} currency={settings.currency_code} />;
  }
  return (
    <section className="mx-auto max-w-xl space-y-3 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Point of sale</h1>
      {!locations || !menu ? <p role="alert">Could not load the menu. Check the POS migration and refresh.</p>
        : !locations.length ? <p>{user.isOwner ? "Add an active location in Settings." : "Ask the owner to assign you to an active location."}</p>
        : !user.isOwner ? <p>Ask the owner to set selling prices for active items.</p>
        : settings.modules.cost_margin ? <Link className="inline-flex min-h-11 items-center font-medium text-accent"
          href="/inventory/costing">Set selling prices to build your menu →</Link>
        : <Link className="inline-flex min-h-11 items-center font-medium text-accent" href="/settings">
          Enable Cost and margin calculator in Settings to set selling prices →
        </Link>}
    </section>
  );
}
