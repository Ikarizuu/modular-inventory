"use client";

import { useState } from "react";
import Image from "next/image";
import { Coffee, Leaf, Package, Sparkles, Store } from "lucide-react";
import { isLogoPreset, type BusinessLogo } from "@/lib/business-logo";

const icons = { store: Store, box: Package, coffee: Coffee, leaf: Leaf, spark: Sparkles };

export function BusinessMark({ logo, businessName, size = 40 }: {
  logo: BusinessLogo;
  businessName: string;
  size?: number;
}) {
  const [failed, setFailed] = useState("");
  if (!isLogoPreset(logo) && failed !== logo) {
    return <Image src={logo} alt="" unoptimized onError={() => setFailed(logo)} width={size} height={size}
      className="shrink-0 rounded-[22%] bg-mist object-contain" />;
  }
  const Icon = isLogoPreset(logo) && logo !== "initials" ? icons[logo] : null;
  const initials = businessName.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toUpperCase() || "S";
  return (
    <span className="grid shrink-0 place-items-center rounded-[22%] bg-accent font-semibold tracking-tight text-accent-ink"
      style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {Icon ? <Icon size={Math.round(size * 0.6)} strokeWidth={1.8} /> : initials}
    </span>
  );
}
