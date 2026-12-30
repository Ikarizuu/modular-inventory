"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";

const uuid = z.string().uuid();
const version = z.string().datetime({ offset: true });
const fields = z.object({
  category_id: uuid,
  location_id: uuid.nullable(),
  amount: z.string().regex(/^(?:\d{1,10}(?:\.\d{1,4})?|\.\d{1,4})$/).refine((value) => Number(value) > 0),
  expense_date: z.string().date(),
  due_date: z.string().date().nullable(),
  is_paid: z.boolean(),
  recurrence: z.enum(["weekly", "monthly", "yearly"]).nullable(),
  note: z.string().trim().max(500).nullable(),
});
const mutation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), id: uuid, previous: uuid.nullable(), fields }),
  z.object({ action: z.literal("edit"), id: uuid, version, fields }),
  z.object({ action: z.literal("payment"), id: uuid, version, paid: z.boolean() }),
  z.object({ action: z.literal("void"), id: uuid, version }),
  z.object({ action: z.literal("category"), name: z.string().trim().min(1).max(80) }),
]);

export async function saveExpense(input: unknown) {
  await requireOwner();
  const settings = await getBusinessSettings();
  if (!settings?.modules.expenses) return { error: "Expenses are turned off in Settings." };
  const parsed = mutation.safeParse(input);
  if (!parsed.success) return { error: "Check the category, location, dates and amount. Use up to four decimal places." };
  const data = parsed.data;
  const client = await createClient();
  const query = data.action === "category"
    ? client.from("expense_categories").insert({ name: data.name })
    : data.action === "add"
      ? client.from("expenses").insert({ id: data.id, previous_expense_id: data.previous, ...data.fields })
      : client.from("expenses").update(data.action === "edit" ? data.fields
        : data.action === "payment" ? { is_paid: data.paid } : { is_void: true })
        .eq("id", data.id).eq("updated_at", data.version).eq("is_void", false);

  const { data: row, error } = await query.select("id").maybeSingle<{ id: string }>();
  if (error) {
    if (error.code === "23505") return { error: data.action === "category"
      ? "That category already exists." : "This bill has already been added. Refresh to see the saved entry." };
    if (error.message === "location_unavailable") return { error: "Choose an active location or Shared." };
    if (error.message === "invalid_next_bill") return { error: "Choose a later expense date and check that the original bill is still recurring." };
    return { error: "Could not confirm this change. Refresh to check your expenses." };
  }
  if (!row) return { error: "This entry changed elsewhere. Refresh before trying again." };
  revalidatePath("/expenses");
  revalidatePath("/audit-logs");
  return { id: row.id };
}
