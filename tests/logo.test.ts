import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { isBusinessLogo, isLogoPreset, LOGO_BYTES, LOGO_EDGE, LOGO_PREFIX } from "../src/lib/business-logo";
import { sanitizeLogo, sanitizeLogoBytes } from "../src/lib/validate-logo";

function logoFile(bytes: Uint8Array, type = "image/webp") {
  return new File([new Uint8Array(bytes)], "logo.webp", { type });
}

function image(width = LOGO_EDGE, height = LOGO_EDGE) {
  return sharp({ create: { width, height, channels: 3, background: "red" } });
}

test("recognizes only supported presets and bounded data URLs", async () => {
  assert.equal(isLogoPreset("leaf"), true);
  assert.equal(isLogoPreset("custom"), false);
  const bytes = await image().webp().toBuffer();
  assert.equal(isBusinessLogo(LOGO_PREFIX + bytes.toString("base64")), true);
  assert.equal(isBusinessLogo("https://example.com/logo.webp"), false);
  assert.equal(isBusinessLogo(LOGO_PREFIX + "A".repeat(LOGO_BYTES * 2)), false);
});

test("decodes and re-encodes a 256 square WebP without metadata", async () => {
  const source = await image().withMetadata().webp().toBuffer();
  const clean = await sanitizeLogo(logoFile(source));
  assert.ok(clean);
  const metadata = await sharp(clean).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, LOGO_EDGE);
  assert.equal(metadata.height, LOGO_EDGE);
  assert.equal(metadata.exif, undefined);
  assert.ok(clean.length <= LOGO_BYTES);
});

test("rejects invalid dimensions, MIME, bytes and damaged files", async () => {
  const source = await image().webp().toBuffer();
  assert.equal(await sanitizeLogo(logoFile(await image(255).webp().toBuffer())), null);
  assert.equal(await sanitizeLogo(logoFile(await image(256, 255).webp().toBuffer())), null);
  assert.equal(await sanitizeLogo(logoFile(source, "image/png")), null);
  assert.equal(await sanitizeLogo(logoFile(await image().png().toBuffer())), null);
  assert.equal(await sanitizeLogoBytes(source.subarray(0, 20)), null);
  assert.equal(await sanitizeLogoBytes(Buffer.alloc(LOGO_BYTES + 1)), null);
});

test("rejects animated WebP", async () => {
  const raw = Buffer.alloc(256 * 512 * 3);
  raw.fill(255, 256 * 256 * 3);
  const animated = await sharp(raw, { raw: { width: 256, height: 512, channels: 3, pageHeight: 256 } })
    .webp({ delay: [100, 100], loop: 0 }).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages, 2);
  assert.equal(await sanitizeLogoBytes(animated), null);
});
