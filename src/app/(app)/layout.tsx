import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireActiveUser } from "@/lib/auth/roles";
import { getBusinessLogo } from "@/lib/branding-server";
import { createClient } from "@/lib/supabase/server";
import { getBusinessSettings } from "@/modules/guards";
import { getTemplateModules } from "@/modules/registry";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [context, settings, logo, places] = await Promise.all([
    requireActiveUser(),
    getBusinessSettings(),
    getBusinessLogo(),
    createClient().then(client => client.from("locations").select("id").eq("is_active", true).limit(2)),
  ]);

  if (context.isOwner && !settings?.setup_completed) {
    redirect("/setup");
  }

  const modules = settings?.modules ?? getTemplateModules("custom");

  return (
    <AppShell
      initiallyMinimized={(await cookies()).get("stocklist-sidebar")?.value === "mini"}
      logo={logo ?? "initials"}
      canTransfer={places.error !== null || (places.data?.length ?? 0) > 1}
      businessName={settings?.business_name ?? "StockList"}
      userId={context.userId}
      userName={context.profile.full_name}
      role={context.role}
      modules={modules}
    >
      {children}
    </AppShell>
  );
}
