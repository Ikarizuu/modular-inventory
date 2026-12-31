import { requireOwner } from "@/lib/auth/roles";
import { loadRows } from "@/lib/inventory/batch-stock";
import { createClient } from "@/lib/supabase/server";
import type { Category, CustomFieldDefinition, Location } from "@/types/database";
import { DirectoryEditor } from "./directory-editor";
import { SettingsBack } from "./settings-back";

const sections = {
  location: { table: "locations", title: "Locations", description: "Archive empty locations to hide them from stock forms. Staff assignments are retained." },
  category: { table: "categories", title: "Categories", description: "Archived categories stay on existing items until you change them." },
  field: { table: "custom_field_definitions", title: "Custom fields", description: "These item details are visible to staff. Archiving a field hides it and keeps existing values." },
} as const;

export async function DirectoryPage({ kind }: { kind: keyof typeof sections }) {
  await requireOwner();
  const supabase = await createClient();
  const { table, title, description } = sections[kind];
  const rows = await loadRows<Location | Category | CustomFieldDefinition>((start, end) =>
    supabase.from(table).select("*").order("is_active", { ascending: false })
      .order("sort_order").order(kind === "field" ? "label" : "name").order("id").range(start, end)
  );
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header>
        <SettingsBack />
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{title}</h1>
        <p className="mt-1 text-ink-muted">{description}</p>
      </header>
      {rows ? <DirectoryEditor kind={kind} rows={rows} /> : (
        <p role="alert" className="text-danger">Could not load {title.toLowerCase()}. Refresh to try again.</p>
      )}
    </section>
  );
}
