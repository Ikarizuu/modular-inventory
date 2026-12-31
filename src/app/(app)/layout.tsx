import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireActiveUser } from "@/lib/auth/roles";
import { getBusinessSettings } from "@/modules/guards";
import { getTemplateModules } from "@/modules/registry";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [context, settings] = await Promise.all([
    requireActiveUser(),
    getBusinessSettings(),
  ]);

  if (context.isOwner && !settings?.setup_completed) {
    redirect("/setup");
  }

  const modules = settings?.modules ?? getTemplateModules("custom");

  return (
    <AppShell
      initiallyMinimized={(await cookies()).get("stocklist-sidebar")?.value === "mini"}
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
