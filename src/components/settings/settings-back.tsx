import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function SettingsBack() {
  return (
    <Link href="/settings" className="inline-flex min-h-11 items-center gap-2 font-medium text-accent hover:underline">
      <ArrowLeft size={16} strokeWidth={1.75} aria-hidden /> Settings
    </Link>
  );
}
