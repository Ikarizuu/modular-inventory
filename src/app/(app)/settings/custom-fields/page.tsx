import { DirectoryPage } from "@/components/settings/directory-page";

export const metadata = { title: "Custom fields" };

export default function FieldsPage() {
  return <DirectoryPage kind="field" />;
}
