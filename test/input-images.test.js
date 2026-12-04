"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { normalizeInputImages, MAX_IMAGE_BYTES } = require("../lib/input-images");

let largePng;
test.before(async () => {
  // A photo-sized, poorly compressible PNG reproduces the reported 3.7 MB
  // input rather than testing only a trivially compressed solid-color image.
  const pixels = Buffer.alloc(1120 * 1120 * 3);
  let state = 123456;
  for (let i = 0; i < pixels.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    pixels[i] = state & 255;
  }
  largePng = await sharp(pixels, { raw: { width: 1120, height: 1120, channels: 3 } }).png().toBuffer();
  assert.ok(largePng.length > 3_700_000);
});

function dataUrl(bytes, mime = "image/png") { return `data:${mime};base64,${bytes.toString("base64")}`; }
function request(url, extra = {}) {
  return { model: "gpt-6-astra", input: [{ role: "user", content: [
    { type: "input_text", text: "Describe this image." }, { type: "input_image", image_url: url, detail: "high", ...extra },
  ] }] };
}
function decode(url) { return Buffer.from(url.slice(url.indexOf(",") + 1), "base64"); }

test("a 3.7 MB PNG becomes a readable image under the provider limit without mutating the request", async () => {
  const payload = request(dataUrl(largePng));
  const result = await normalizeInputImages(payload);
  assert.equal(result.normalizedImages, 1);
  assert.notEqual(result.payload, payload);
  assert.equal(payload.input[0].content[1].image_url, dataUrl(largePng));
  const part = result.payload.input[0].content[1];
  assert.equal(part.detail, "high");
  assert.match(part.image_url, /^data:image\/jpeg;base64,/);
  const bytes = decode(part.image_url);
  assert.ok(bytes.length <= MAX_IMAGE_BYTES * 0.95);
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, metadata.height);
  assert.ok(metadata.width >= 512, "retain useful resolution");
  assert.equal(metadata.isProgressive, true);
  assert.equal(result.payload.input[0].content[0], payload.input[0].content[0]);
});

test("small images, URL references and file references retain their exact values", async () => {
  const small = await sharp({ create: { width: 20, height: 12, channels: 4, background: "transparent" } }).png().toBuffer();
  const payload = request(dataUrl(small));
  payload.input[0].content.push({ type: "input_image", image_url: "https://example.com/private-photo.png" },
    { type: "input_image", file_id: "file_photo" }, { type: "input_file", file_data: dataUrl(largePng) });
  const result = await normalizeInputImages(payload);
  assert.equal(result.normalizedImages, 0);
  assert.equal(result.payload, payload);
});

test("tool output and defensive object image URLs are normalized while metadata stays intact", async () => {
  const url = dataUrl(largePng);
  const payload = { input: [{ type: "function_call_output", call_id: "call_photo", output: [
    { type: "input_image", image_url: { url, detail: "original" }, prompt_cache_breakpoint: { ttl: "30m" } },
    { type: "input_text", text: "Tool screenshot" },
  ] }, { role: "user", content: [{ type: "input_image", image_url: url }] }] };
  const result = await normalizeInputImages(payload);
  assert.equal(result.normalizedImages, 2);
  const image = result.payload.input[0].output[0];
  assert.equal(image.image_url.detail, "original");
  assert.deepEqual(image.prompt_cache_breakpoint, { ttl: "30m" });
  assert.equal(image.image_url.url, result.payload.input[1].content[0].image_url);
  assert.equal(payload.input[0].output[0].image_url.url, url);
});

test("compression preserves aspect ratio, applies orientation and flattens alpha", async () => {
  const png = await sharp({ create: { width: 800, height: 400, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.5 } } })
    .png({ compressionLevel: 0 }).withMetadata({ orientation: 6 }).toBuffer();
  assert.ok(png.length > MAX_IMAGE_BYTES);
  const result = await normalizeInputImages(request(dataUrl(png)));
  const bytes = decode(result.payload.input[0].content[1].image_url);
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, 400);
  assert.equal(metadata.height, 800);
  assert.equal(metadata.hasAlpha, false);
  assert.equal(metadata.orientation, undefined);
  const { data } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 240 && data[1] > 110 && data[2] > 110, "alpha composites onto white");
});

test("invalid oversized image data gets a safe 400 instead of decoder or request contents", async () => {
  const invalidUrls = [
    `data:image/png;base64,${"!".repeat(1_500_000)}`,
    dataUrl(Buffer.alloc(MAX_IMAGE_BYTES + 1, 65)),
    `data:image/svg+xml;base64,${Buffer.alloc(MAX_IMAGE_BYTES + 1, 65).toString("base64")}`,
    `data:image/png;base64,${"A".repeat(Math.ceil(32 * 1024 * 1024 * 4 / 3) + 4)}`,
  ];
  for (const url of invalidUrls) {
    await assert.rejects(normalizeInputImages(request(url)), error => {
      assert.equal(error.statusCode, 400);
      assert.equal(error.code, "invalid_input_image");
      assert.ok(error.message.length < 150);
      assert.doesNotMatch(error.message, /base64,|Vips|libpng/);
      return true;
    });
  }
});

test("excessive pixel counts are rejected before raster allocation", async () => {
  const png = await sharp({ create: { width: 10_000, height: 5_000, channels: 3, background: "white" } })
    .png().toBuffer();
  // Force normalization without constructing a huge uncompressed data URL.
  await assert.rejects(normalizeInputImages(request(dataUrl(png)), { maxImageBytes: 1024 }),
    error => error.statusCode === 400 && error.code === "invalid_input_image");
});

test("text-only payloads are returned unchanged", async () => {
  const payload = { input: "Hello" };
  assert.deepEqual(await normalizeInputImages(payload), { payload, normalizedImages: 0 });
});
