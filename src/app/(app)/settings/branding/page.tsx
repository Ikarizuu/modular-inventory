import { LogoEditor } from "@/components/settings/logo-editor";
import { SettingsBack } from "@/components/settings/settings-back";
import { requireOwner } from "@/lib/auth/roles";
import { getBusinessLogo } from "@/lib/branding-server";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Business logo" };

export default async function BrandingPage() {
  await requireOwner();
  const [settings, logo] = await Promise.all([getBusinessSettings(), getBusinessLogo()]);
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header>
        <SettingsBack />
        <h1 className="text-2xl font-semibold tracking-tight">Business logo</h1>
        <p className="mt-1 text-ink-muted">Your team sees this logo beside the business name on every device.</p>
      </header>
      {settings && logo ? <LogoEditor initial={logo} businessName={settings.business_name} /> : (
        <p role="alert" className="rounded-xl border border-border bg-surface p-4">
          Could not load the business logo. Check that the business branding migration has been applied in Supabase, then refresh.
        </p>
      )}
    </section>
  );
}
