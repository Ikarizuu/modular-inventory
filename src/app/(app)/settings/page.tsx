import Link from "next/link";
import { ChevronRight, FileSpreadsheet, Image as ImageIcon, ListPlus, MapPin, SlidersHorizontal, Tags, Users } from "lucide-react";
import { requireOwner } from "@/lib/auth/roles";
import { getBusinessSettings } from "@/modules/guards";

export const metadata = { title: "Settings" };

const sections = [
  { path: "branding", icon: ImageIcon, name: "Business logo", detail: "Choose a preset or crop your own logo for the sidebar." },
  { path: "locations", icon: MapPin, name: "Locations", detail: "Manage branches, storage and mobile locations." },
  { path: "categories", icon: Tags, name: "Categories", detail: "Group items for easier browsing." },
  { path: "custom-fields", icon: ListPlus, name: "Custom fields", detail: "Choose which details to collect on each item." },
  { path: "modules", icon: SlidersHorizontal, name: "Modules", detail: "Choose the tools your team uses." },
  { path: "sheets-sync", icon: FileSpreadsheet, name: "Google Sheets", detail: "Connect Google and manage the linked spreadsheet." },
  { path: "staff", icon: Users, name: "Staff accounts", detail: "Manage sign-in and location access." },
];

export default async function SettingsPage() {
  await requireOwner();
  const settings = await getBusinessSettings();
  const visible = sections.filter(({ path }) => path !== "sheets-sync" || settings?.modules.sheets_sync);
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">Settings</h1>
      <nav aria-label="Business settings" className="divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-surface">
        {visible.map(({ path, icon: Icon, name, detail }) => (
          <Link key={path} href={`/settings/${path}`}
            className="flex items-center gap-4 p-4 hover:bg-mist focus-visible:outline-offset-[-2px]">
            <Icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-accent" />
            <div className="flex-1">
              <p className="font-semibold">{name}</p>
              <p className="text-ink-muted">{detail}</p>
            </div>
            <ChevronRight size={16} aria-hidden className="shrink-0 text-ink-muted" />
          </Link>
        ))}
      </nav>
    </section>
  );
}
