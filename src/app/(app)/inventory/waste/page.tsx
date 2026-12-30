import { MovementPage } from "@/components/inventory/movement-page";

export const metadata = { title: "Waste" };

export default function WastePage() {
  return <MovementPage mode="waste" />;
}
