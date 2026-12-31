import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { validPhoto } from "../src/lib/inventory/validate-photo";
import { PHOTO_BYTES, PHOTO_EDGE } from "../src/lib/inventory/photo-limits";

function photo(data: Uint8Array, type = "image/webp") {
  return new File([new Uint8Array(data)], "test.webp", { type });
}

function sample(width: number) {
  return sharp({ create: { width, height: 80, channels: 3, background: "red" } });
}

test("accepts a real WebP thumbnail and rejects excess dimensions or bytes", async () => {
  assert.equal(await validPhoto(photo(await sample(PHOTO_EDGE).webp().toBuffer())), true);
  assert.equal(await validPhoto(photo(await sample(PHOTO_EDGE + 1).webp().toBuffer())), false);
  assert.equal(await validPhoto(photo(new Uint8Array(PHOTO_BYTES + 1))), false);
});

test("rejects an empty file, a disguised PNG, a mismatched type and damaged WebP", async () => {
  const webp = await sample(100).webp().toBuffer();
  assert.equal(await validPhoto(photo(new Uint8Array())), false);
  assert.equal(await validPhoto(photo(await sample(100).png().toBuffer())), false);
  assert.equal(await validPhoto(photo(webp, "image/png")), false);
  assert.equal(await validPhoto(photo(webp.subarray(0, 25))), false);
});
