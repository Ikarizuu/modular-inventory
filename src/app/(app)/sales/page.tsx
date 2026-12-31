import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/modules/guards";

export default async function SalesPage() {
  const settings = await getBusinessSettings();
  redirect(settings?.modules.pos && !settings.modules.eod_sales_log ? "/pos" : "/sales/eod-log");
}
