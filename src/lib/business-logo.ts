export const LOGO_PRESETS = ["initials", "store", "box", "coffee", "leaf", "spark"] as const;
export type LogoPreset = typeof LOGO_PRESETS[number];
export const LOGO_EDGE = 256;
export const LOGO_BYTES = 48 * 1024;
export const LOGO_PREFIX = "data:image/webp;base64,";
export type BusinessLogo = LogoPreset | `data:image/webp;base64,${string}`;
export type LogoResult = { error: string } | { logo: BusinessLogo };

export function isLogoPreset(value: unknown): value is LogoPreset {
  return LOGO_PRESETS.some(key => key === value);
}

export function isBusinessLogo(value: unknown): value is BusinessLogo {
  return isLogoPreset(value) || (typeof value === "string" && value.length <= LOGO_PREFIX.length + LOGO_BYTES * 4 / 3
    && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(value));
}
