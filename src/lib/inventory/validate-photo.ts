import { PHOTO_BYTES, PHOTO_EDGE } from "./photo-limits";

export async function validPhoto(file: File) {
  if (file.type !== "image/webp" || !file.size || file.size > PHOTO_BYTES) return false;
  try {
    const sharp = (await import("sharp")).default;
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" ||
        bytes.readUInt32LE(4) + 8 !== bytes.length) return false;
    const image = sharp(bytes, { limitInputPixels: PHOTO_EDGE ** 2 });
    const meta = await image.metadata();
    if (meta.format !== "webp" || meta.width > PHOTO_EDGE || meta.height > PHOTO_EDGE || (meta.pages ?? 1) > 1) return false;
    await image.raw().toBuffer();
    return true;
  } catch {
    return false;
  }
}
