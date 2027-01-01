import { LOGO_BYTES, LOGO_EDGE } from "./business-logo";

// Decode and re-encode untrusted input to remove metadata and ancillary chunks.
export async function sanitizeLogoBytes(bytes: Buffer): Promise<Buffer | null> {
  if (bytes.length < 12 || bytes.length > LOGO_BYTES ||
      bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP" ||
      bytes.readUInt32LE(4) + 8 !== bytes.length) return null;
  try {
    const sharp = (await import("sharp")).default;
    const image = sharp(bytes, { limitInputPixels: LOGO_EDGE ** 2, failOn: "error" });
    const meta = await image.metadata();
    if (meta.format !== "webp" || meta.width !== LOGO_EDGE || meta.height !== LOGO_EDGE ||
        (meta.pages ?? 1) !== 1) return null;
    const clean = await image.webp({ quality: 85 }).toBuffer();
    return clean.length <= LOGO_BYTES ? clean : null;
  } catch {
    return null;
  }
}

export async function sanitizeLogo(file: File): Promise<Buffer | null> {
  if (file.type !== "image/webp" || !file.size || file.size > LOGO_BYTES) return null;
  try {
    return await sanitizeLogoBytes(Buffer.from(await file.arrayBuffer()));
  } catch {
    return null;
  }
}
