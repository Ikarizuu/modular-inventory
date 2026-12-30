import { DirectoryPage } from "@/components/settings/directory-page";

export const metadata = { title: "Locations" };

export default function LocationsPage() {
  return <DirectoryPage kind="location" />;
}
