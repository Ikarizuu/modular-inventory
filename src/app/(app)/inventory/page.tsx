import { InventoryWorkspace } from "@/components/inventory/inventory-workspace";
import { requireActiveUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export default async function InventoryPage() {
  const context = await requireActiveUser();
  const supabase = await createClient();
  const [itemsResult, stockResult, categoriesResult, locationsResult, fieldsResult] = await Promise.all([
    supabase.from("items").select("*").eq("is_active", true).order("name"),
    supabase.from("stock_on_hand").select("item_id, qty_base"),
    supabase.from("categories").select("id, name").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("locations").select("*").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("custom_field_definitions").select("*").eq("is_active", true).eq("entity_type", "item").order("sort_order"),
  ]);
  const stock = new Map<string, number>();
  for (const row of stockResult.data ?? []) stock.set(row.item_id, (stock.get(row.item_id) ?? 0) + Number(row.qty_base));
  const items = (itemsResult.data ?? []).map((item) => ({ ...item, stock: stock.get(item.id) ?? 0 }));
  const locations = (locationsResult.data ?? []).filter((location) => context.isOwner || context.locationIds.includes(location.id));
  return <InventoryWorkspace items={items} categories={categoriesResult.data ?? []} locations={locations} fields={fieldsResult.data ?? []} isOwner={context.isOwner} />;
}
