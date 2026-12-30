import { MovementPage } from "@/components/inventory/movement-page";

export const metadata = { title: "Stock transfers" };

export default function TransfersPage() {
  return <MovementPage mode="transfers" />;
}
