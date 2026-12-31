import { ModuleEditor } from "@/components/settings/module-editor";
import { SettingsBack } from "@/components/settings/settings-back";
import { requireOwner } from "@/lib/auth/roles";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Modules" };

export default async function ModulesPage() {
  await requireOwner();
  const settings = await getBusinessSettings();
  return (
    <section className="space-y-5">
      <header>
        <SettingsBack />
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Modules</h1>
        <p className="mt-1 text-ink-muted">Choose a preset or adjust individual tools. Turning a module off keeps its saved data.</p>
      </header>
      {settings ? (
        <ModuleEditor initial={settings.modules} version={settings.updated_at} />
      ) : <p role="alert" className="text-danger">Could not load modules. Refresh to try again.</p>}
    </section>
  );
}
