"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomFillSync } = require("node:crypto");
const sharp = require("sharp");
const { createHandler } = require("../api/proxy");
const { estimatedTokens } = require("../lib/token-usage");

const originalEnv = { ...process.env };
const originalFetch = global.fetch;
const TOKEN = `kly_${"I".repeat(43)}`;
let largeImage;
let smallImage;

test.before(async () => {
  const pixels = randomFillSync(Buffer.alloc(1200 * 1100 * 3));
  largeImage = `data:image/png;base64,${(await sharp(pixels, { raw: { width: 1200, height: 1100, channels: 3 } }).png().toBuffer()).toString("base64")}`;
  smallImage = `data:image/png;base64,${(await sharp({ create: { width: 12, height: 12, channels: 3, background: "red" } }).png().toBuffer()).toString("base64")}`;
});
test.beforeEach(() => {
  process.env.OMNIAI_API_KEY = "user-provider-key";
  process.env.ADMIN_OMNIAI_API_KEY = "owner-provider-key";
  process.env.XINGCHI_SOL_API_KEY = "sol-provider-key";
  delete process.env.MAX_OUTPUT_TOKENS;
});
test.afterEach(() => { process.env = { ...originalEnv }; global.fetch = originalFetch; });

function payloadFor(path, model, image) {
  if (path === "v1/responses") return { model, max_output_tokens: 64, input: [{ role: "user", content: [
    { type: "input_text", text: "Describe this image." }, { type: "input_image", image_url: image, detail: "high" },
    { type: "input_image", image_url: smallImage }, { type: "input_image", image_url: "https://example.com/image.png" },
  ] }] };
  if (path === "v1/chat/completions") return { model, max_tokens: 64, messages: [{ role: "user", content: [
    { type: "text", text: "Describe this image." }, { type: "image_url", image_url: { url: image, detail: "high" } },
  ] }] };
  return { model, max_tokens: 64, messages: [{ role: "user", content: [
    { type: "text", text: "Describe this image." }, { type: "image", source: { type: "base64", media_type: "image/png", data: image.split(",")[1] } },
  ] }] };
}

async function dispatch(path, payload, isAdmin = false) {
  const observed = { provider: [], quota: [], released: [], settled: [], heldTokens: 0 };
  const reservation = { id: "image-test-reservation" };
  const handler = createHandler({ isConfigured: () => true,
    reserve: async (_token, options) => {
      observed.quota.push(options);
      observed.heldTokens += options.estimatedTokens;
      return { ok: true, isAdmin, reservation };
    },
    release: async (hold, details) => {
      observed.released.push({ hold, details });
      observed.heldTokens = 0;
    },
    settle: async (hold, usage, details) => {
      observed.settled.push({ hold, usage, details });
      observed.heldTokens = 0;
    },
  }, { bodyLimits: { maxWireBytes: 16 * 1024 * 1024 } });
  global.fetch = async (url, options) => {
    observed.provider.push({ url, ...options });
    return new Response(JSON.stringify({ id: "resp_image", object: "response", status: "completed", model: payload.model,
      output: [{ type: "message", id: "msg_image", role: "assistant", status: "completed", content: [{ type: "output_text", text: "A test image.", annotations: [] }] }],
      usage: { input_tokens: 12, output_tokens: 4, total_tokens: 16 } }), { headers: { "content-type": "application/json" } });
  };
  const req = { method: "POST", query: { path }, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(payload)); } };
  const res = { statusCode: 200, headers: {}, headersSent: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, getHeader(name) { return this.headers[name.toLowerCase()]; },
    end(body) { this.body = body; this.writableEnded = true; } };
  await handler(req, res);
  return { ...observed, res };
}

test("normalizes large images after conservative admission across request formats and preserves owner credentials", async () => {
  assert.ok(Buffer.byteLength(largeImage) > 4_400_000, "exercise the large-request gateway body size");
  const cases = [["v1/responses", "gpt-6-astra", true], ["v1/chat/completions", "gpt-6.2-sol", false], ["v1/messages", "gpt-6.2-astra", false]];
  for (const [path, model, owner] of cases) {
    const result = await dispatch(path, payloadFor(path, model, largeImage), owner);
    assert.equal(result.res.statusCode, 200, result.res.body);
    assert.equal(result.provider.length, 1);
    const forwarded = result.provider[0];
    assert.equal(forwarded.url, "https://sub.omniai.cc/v1/responses");
    assert.equal(forwarded.headers.get("authorization"), `Bearer ${owner ? "owner-provider-key" : "user-provider-key"}`);
    const request = JSON.parse(forwarded.body);
    const parts = request.input[0].content;
    assert.equal(parts[0].text, "Describe this image.");
    assert.match(parts[1].image_url, /^data:image\/jpeg;base64,/);
    const compressed = Buffer.from(parts[1].image_url.split(",")[1], "base64");
    assert.ok(compressed.length <= 1_048_576);
    const metadata = await sharp(compressed).metadata();
    assert.ok(metadata.width > 0 && metadata.height > 0);
    if (path === "v1/responses") {
      assert.equal(parts[1].detail, "high");
      assert.equal(parts[2].image_url, smallImage);
      assert.equal(parts[3].image_url, "https://example.com/image.png");
    }
    assert.equal(result.res.headers["x-klyapi-images"], "1");
    assert.ok(result.quota[0].estimatedTokens >= estimatedTokens(forwarded.body, 64), "admission reserves at least the normalized request estimate");
    assert.equal(result.settled.length, 1);
    assert.equal(result.released.length, 0);
    assert.equal(result.heldTokens, 0);
  }
});

test("keeps small Omniai images and other providers' images unchanged", async () => {
  for (const [model, image] of [["gpt-6-astra", smallImage], ["gpt-6.1-sol", largeImage]]) {
    const result = await dispatch("v1/responses", payloadFor("v1/responses", model, image));
    assert.equal(result.res.statusCode, 200, result.res.body);
    assert.equal(JSON.parse(result.provider[0].body).input[0].content[1].image_url, image);
    assert.equal(result.res.headers["x-klyapi-images"], undefined);
  }
});

test("releases the reservation for invalid oversized images without charging usage or calling the provider", async () => {
  const invalid = `data:image/png;base64,${Buffer.alloc(1_100_000, 123).toString("base64")}`;
  const result = await dispatch("v1/responses", payloadFor("v1/responses", "gpt-6-astra", invalid));
  assert.equal(result.res.statusCode, 400);
  assert.equal(result.provider.length, 0);
  assert.equal(result.quota.length, 1);
  assert.equal(result.released.length, 1);
  assert.equal(result.released[0].details.activity.error_code, "invalid_input_image");
  assert.equal(result.settled.length, 0);
  assert.equal(result.heldTokens, 0);
  assert.doesNotMatch(result.res.body, /libvips|sharp|user-provider-key|owner-provider-key/);
});
