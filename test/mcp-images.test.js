const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const sharp = require("sharp");
const { createKeyStore } = require("../lib/key-store");
const { queryHistory } = require("../lib/request-history");
const { createHandler, constants } = require("../api/mcp-images");
const { MAX_MCP_IMAGE_BYTES, MAX_MCP_RESPONSE_BYTES, MAX_INPUT_PIXELS, SERVER_INSTRUCTIONS, DISPLAY_GUIDANCE } = constants;

const previousEnv = { ...process.env }, previousFetch = global.fetch;
const MODEL = "gpt-image-2.6-sunburst";
let PNG_BYTES, WEBP_BYTES, LARGE_PNG_BYTES;
const USAGE = { input_tokens: 23, output_tokens: 9, total_tokens: 32 };
test.before(async () => {
  const pixels = Buffer.alloc(1024 * 768 * 3);
  let random = 0x12345678;
  for (let index = 0; index < pixels.length; index++) {
    random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
    pixels[index] = random & 0xff;
  }
  [PNG_BYTES, WEBP_BYTES, LARGE_PNG_BYTES] = await Promise.all([
    sharp({ create: { width: 32, height: 24, channels: 4, background: { r: 36, g: 90, b: 180, alpha: 0.5 } } }).png().toBuffer(),
    sharp({ create: { width: 32, height: 24, channels: 3, background: "#245ab4" } }).webp().toBuffer(),
    sharp(pixels, { raw: { width: 1024, height: 768, channels: 3 } }).png().toBuffer(),
  ]);
});
test.beforeEach(() => { process.env.HEXIDE_API_KEY = "test-server-only-image-provider"; process.env.FUJCLOUD_API_KEY = "unused-legacy-image-provider"; delete process.env.XINGCHI_SOL_API_KEY; delete process.env.XINGCHI_API_KEY; });
test.afterEach(() => { process.env = { ...previousEnv }; global.fetch = previousFetch; });
function fixture() {
  const state = { version: 1, users: { a: { id: "user-a", username: "Demo", enabled: true, requests_per_minute: 100 },
    b: { id: "user-b", username: "Other", enabled: true, requests_per_minute: 100 } }, keys: {}, usage: {}, reservations: {}, sessions: {}, login_attempts: {} };
  let writes = 0;
  const storage = { isConfigured: () => true, readState: async () => structuredClone(state), mutateState: async operation => {
    writes++; const draft = structuredClone(state); const value = operation(draft); Object.assign(state, draft); return value;
  } };
  return { state, store: createKeyStore(storage), writes: () => writes };
}
function makeReq(token, message, headers = {}) {
  return Object.assign(new EventEmitter(), { method: "POST", headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json", accept: "application/json", ...headers },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(message)); } });
}
function sink() {
  return Object.assign(new EventEmitter(), { headers: {}, chunks: [], statusCode: 200, headersSent: false, destroyed: false, writableEnded: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = String(value); }, getHeader(name) { return this.headers[name.toLowerCase()]; },
    write(chunk) { this.headersSent = true; this.chunks.push(Buffer.from(chunk)); return true; },
    end(chunk) { if (chunk !== undefined && chunk !== null) this.chunks.push(Buffer.from(chunk)); this.body = Buffer.concat(this.chunks).toString("utf8"); this.writableEnded = true; this.emit("finish"); } });
}
const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });
async function call(handler, token, message) { const res = sink(); await handler(makeReq(token, message), res); return res; }
function imageResponse(encoded, format) {
  return async (_req, res) => { res.statusCode = 200; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ data: [{ b64_json: encoded }], output_format: format })); };
}
function assertDisplayGuidance(result) {
  assert.equal(result.content.length, 2);
  assert.deepEqual(result.content[1], { type: "text", text: DISPLAY_GUIDANCE });
}
async function decodeOutput(content) {
  assert.equal(content.type, "image");
  const bytes = Buffer.from(content.data, "base64");
  assert.ok(bytes.length <= MAX_MCP_IMAGE_BYTES, `${bytes.length} image bytes exceed the MCP limit`);
  const { data, info } = await sharp(bytes, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data.length > 0);
  return { bytes, info };
}
function assertSafeToolError(response, forbidden = []) {
  assert.equal(response.statusCode, 200);
  const result = JSON.parse(response.body).result;
  assert.equal(result.isError, true);
  assert.ok(result.content.length > 0);
  for (const content of result.content) { assert.equal(content.type, "text"); assert.equal(typeof content.text, "string"); }
  assert.ok(Buffer.byteLength(response.body) < 4096);
  assert.doesNotMatch(response.body, /libvips|pngload|webpload|VipsForeign|test-server-only-image-provider/i);
  for (const value of forbidden) assert.equal(response.body.includes(value), false);
  return result;
}

test("MCP initialize, ping and tools/list expose one bounded image generation tool", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const handler = createHandler(f.store, { imagesHandler: async () => assert.fail("Discovery never generates") });
  const initialize = await call(handler, key.api_key, rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } }));
  assert.deepEqual(JSON.parse(initialize.body).result, { protocolVersion: "2025-03-26", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "klyapi-image-tools", version: "1.0.1" }, instructions: SERVER_INSTRUCTIONS });
  assert.equal(typeof SERVER_INSTRUCTIONS, "string"); assert.match(SERVER_INSTRUCTIONS, /image/i); assert.match(SERVER_INSTRUCTIONS, /display|render|show/i);
  assert.equal(typeof DISPLAY_GUIDANCE, "string"); assert.match(DISPLAY_GUIDANCE, /image/i);
  assert.equal(MAX_MCP_IMAGE_BYTES, 512 * 1024); assert.equal(MAX_MCP_RESPONSE_BYTES, 900000); assert.equal(MAX_INPUT_PIXELS, 16777216);
  const ping = await call(handler, key.api_key, rpc("ping", {}, 2)); assert.deepEqual(JSON.parse(ping.body).result, {});
  const listed = await call(handler, key.api_key, rpc("tools/list", {}, 3));
  const tools = JSON.parse(listed.body).result.tools; assert.equal(tools.length, 1); assert.equal(tools[0].name, "generate_image");
  assert.match(tools[0].description, /GPT Image 2\.6/);
  assert.equal(tools[0].inputSchema.properties.prompt.maxLength, 16000); assert.equal(tools[0].inputSchema.additionalProperties, false);
});

test("MCP requires a live KlyAPI Bearer key before parsing or image work", async () => {
  const f = fixture(), valid = await f.store.createKey("user-a", "Codex"), revoked = await f.store.createKey("user-a", "Old");
  await f.store.revokeKey("user-a", revoked.key.id);
  let generations = 0;
  const handler = createHandler(f.store, { imagesHandler: async () => { generations++; } });
  for (const token of [undefined, `kly_${"Z".repeat(43)}`, revoked.api_key]) {
    const res = await call(handler, token, rpc("tools/call", { name: "generate_image", arguments: { prompt: "Cat" } }));
    assert.equal(res.statusCode, 401); assert.match(res.headers["www-authenticate"], /Bearer/);
  }
  assert.equal((await call(handler, valid.api_key, rpc("initialize", {}))).statusCode, 200);
  assert.equal(generations, 0);
});

test("stateless Streamable HTTP acknowledges notifications without a JSON-RPC body", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"), handler = createHandler(f.store, { imagesHandler: async () => {} });
  const req = makeReq(key.api_key, { jsonrpc: "2.0", method: "notifications/initialized" });
  const res = sink(); await handler(req, res); assert.equal(res.statusCode, 202); assert.equal(res.chunks.length, 0);
});

test("unknown methods, tools, and malformed tool arguments do not invoke the generator", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"); let calls = 0;
  const handler = createHandler(f.store, { imagesHandler: async () => { calls++; } });
  assert.equal(JSON.parse((await call(handler, key.api_key, rpc("no/such/method", {}))).body).error.code, -32601);
  assert.equal(JSON.parse((await call(handler, key.api_key, rpc("tools/call", { name: "other", arguments: {} }))).body).error.code, -32602);
  for (const args of [{}, { prompt: "" }, { prompt: "   " }, { prompt: 3 }, { prompt: "x".repeat(16001) }, { prompt: "cat", url: "http://127.0.0.1" }]) {
    const result = JSON.parse((await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: args }))).body).result;
    assert.equal(result.isError, true);
  }
  assert.equal(calls, 0);
});

test("generate_image calls the shared generation handler and returns inline WebP with no client key disclosure", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"); let internal;
  const imagesHandler = async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    internal = { headers: req.headers, payload: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
    res.statusCode = 200; res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ b64_json: WEBP_BYTES.toString("base64") }], output_format: "webp" }));
  };
  const handler = createHandler(f.store, { imagesHandler });
  const response = await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "A cat flying in an airplane" } }, "turn-1"));
  assert.equal(response.statusCode, 200); const packet = JSON.parse(response.body);
  assert.equal(packet.jsonrpc, "2.0"); assert.equal(packet.id, "turn-1"); assert.equal(packet.result.isError, false);
  assert.deepEqual(packet.result.content, [{ type: "image", mimeType: "image/webp", data: WEBP_BYTES.toString("base64") }, { type: "text", text: DISPLAY_GUIDANCE }]);
  await decodeOutput(packet.result.content[0]);
  assert.ok(Buffer.byteLength(response.body) <= MAX_MCP_RESPONSE_BYTES);
  assert.deepEqual(internal.payload, { model: MODEL, prompt: "A cat flying in an airplane", n: 1, size: "1024x1024", quality: "medium", output_format: "webp", output_compression: 80, background: "opaque" });
  assert.equal(internal.headers.authorization, `Bearer ${key.api_key}`);
  assert.equal(response.body.includes("test-server-only-image-provider"), false);
});

test("integrated MCP image generation uses the shared key, quota, accounting and history path", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"), before = f.writes();
  const webp = WEBP_BYTES.toString("base64"); let generations = 0;
  global.fetch = async (url, init) => {
    generations++;
    assert.equal(url, "https://gateway.hexide.fun/v1/images/generations");
    assert.equal(init.headers.authorization, "Bearer test-server-only-image-provider");
    const payload = JSON.parse(init.body); assert.equal(payload.model, MODEL); assert.equal(payload.response_format, "b64_json");
    assert.equal(payload.output_format, "webp"); assert.equal(payload.output_compression, 80); assert.equal(payload.quality, "medium"); assert.equal(payload.size, "1024x1024");
    return new Response(JSON.stringify({ created: Math.floor(Date.now() / 1000), data: [{ b64_json: webp }], usage: USAGE }), { headers: { "content-type": "application/json" } });
  };
  const handler = createHandler(f.store, { imageOptions: { keepaliveIntervalMs: 0 } });
  const response = await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "A cat flying in an airplane" } }));
  assert.equal(response.statusCode, 200, response.body);
  const packet = JSON.parse(response.body); assert.equal(packet.result.content[0].type, "image"); assert.equal(packet.result.content[0].mimeType, "image/webp");
  assertDisplayGuidance(packet.result); await decodeOutput(packet.result.content[0]); assert.equal(generations, 1);
  assert.equal(f.writes() - before, 2);
  const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.endpoint, "v1/images/generations"); assert.equal(row.model, MODEL); assert.equal(row.total_tokens, 32);
  assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 32);
  assert.equal(JSON.stringify(f.state.activity).includes("A cat flying"), false);
});

test("small fully decoded PNG images remain intact and include display guidance", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const encoded = PNG_BYTES.toString("base64");
  const response = await call(createHandler(f.store, { imagesHandler: imageResponse(encoded, "png") }), key.api_key,
    rpc("tools/call", { name: "generate_image", arguments: { prompt: "A transparent blue square" } }));
  const result = JSON.parse(response.body).result;
  assert.equal(result.isError, false); assertDisplayGuidance(result);
  assert.deepEqual(result.content[0], { type: "image", mimeType: "image/png", data: encoded });
  const { bytes, info } = await decodeOutput(result.content[0]);
  assert.deepEqual(bytes, PNG_BYTES); assert.equal(info.width, 32); assert.equal(info.height, 24); assert.equal(info.channels, 4);
});

test("a provider PNG larger than the inline limit is returned as a bounded decodable WebP", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"), before = f.writes(); let generations = 0;
  assert.ok(LARGE_PNG_BYTES.length > MAX_MCP_IMAGE_BYTES);
  global.fetch = async () => {
    generations++;
    return new Response(JSON.stringify({ data: [{ b64_json: LARGE_PNG_BYTES.toString("base64") }], usage: USAGE }), { headers: { "content-type": "application/json" } });
  };
  const response = await call(createHandler(f.store, { imageOptions: { keepaliveIntervalMs: 0 } }), key.api_key,
    rpc("tools/call", { name: "generate_image", arguments: { prompt: "A detailed colorful landscape" } }));
  const result = JSON.parse(response.body).result;
  assert.equal(result.isError, false); assertDisplayGuidance(result); assert.equal(result.content[0].mimeType, "image/webp");
  const { bytes, info } = await decodeOutput(result.content[0]);
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF"); assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP");
  assert.ok(info.width <= 1024 && info.height <= 768); assert.ok(Math.abs(info.width / info.height - 4 / 3) < 0.01);
  assert.ok(Buffer.byteLength(response.body, "utf8") <= MAX_MCP_RESPONSE_BYTES);
  assert.equal(generations, 1); assert.equal(f.writes() - before, 2);
  assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 32);
  assert.equal(queryHistory(f.state, "user-a").items.length, 1);
});

test("invalid and noncanonical base64 produce compact safe errors without another generation", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const bytes = PNG_BYTES.length % 3 === 0 ? Buffer.concat([PNG_BYTES, Buffer.from([0])]) : PNG_BYTES;
  const canonical = bytes.toString("base64"), alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const index = canonical.length - (canonical.endsWith("==") ? 3 : 2);
  const noncanonical = canonical.slice(0, index) + alphabet[alphabet.indexOf(canonical[index]) ^ 1] + canonical.slice(index + 1);
  assert.notEqual(noncanonical, canonical); assert.deepEqual(Buffer.from(noncanonical, "base64"), bytes);
  for (const encoded of ["PRIVATE_invalid%base64", noncanonical]) {
    let generations = 0;
    const shared = imageResponse(encoded, "png");
    const handler = createHandler(f.store, { imagesHandler: async (req, res) => { generations++; await shared(req, res); } });
    const response = await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
    assertSafeToolError(response, [encoded]); assert.equal(generations, 1);
  }
});

test("a truncated provider image is a safe delivery error with one settled generation", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"), before = f.writes(); let generations = 0;
  const truncated = LARGE_PNG_BYTES.subarray(0, Math.floor(LARGE_PNG_BYTES.length / 2));
  assert.deepEqual(truncated.subarray(0, 8), PNG_BYTES.subarray(0, 8));
  const encoded = truncated.toString("base64");
  global.fetch = async () => {
    generations++;
    return new Response(JSON.stringify({ data: [{ b64_json: encoded }], usage: USAGE }), { headers: { "content-type": "application/json" } });
  };
  const response = await call(createHandler(f.store, { imageOptions: { keepaliveIntervalMs: 0 } }), key.api_key,
    rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
  const result = assertSafeToolError(response, [encoded]);
  assert.match(result.content[0].text, /history/i);
  assert.equal(generations, 1); assert.equal(f.writes() - before, 2);
  assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 32);
  const rows = queryHistory(f.state, "user-a").items;
  assert.equal(rows.length, 1); assert.equal(rows[0].total_tokens, 32); assert.equal(rows[0].model, MODEL);
});

test("provider failure is a non-secret MCP tool error and is not automatically retried", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"); let generated = 0;
  const imagesHandler = async (_req, res) => { generated++; res.statusCode = 503; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ error: { code: "image_accounting_unavailable", message: "PRIVATE" } })); };
  const response = await call(createHandler(f.store, { imagesHandler }), key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
  const result = JSON.parse(response.body).result;
  assert.equal(generated, 1); assert.equal(result.isError, true); assert.match(result.content[0].text, /usage could not be recorded/);
  assert.equal(result.content[0].text.includes("PRIVATE"), false);
});

test("MCP distinguishes provider failures from local limits using safe error codes before HTTP status", async () => {
  const cases = [
    [429, "image_provider_rate_limited", "Image provider rate limit reached. Wait before trying again."],
    [401, "image_provider_access_denied", "Image provider access was denied. Contact the service administrator."],
    [403, "image_provider_access_denied", "Image provider access was denied. Contact the service administrator."],
    [200, "image_provider_rate_limited", "Image provider rate limit reached. Wait before trying again."],
    [200, "image_provider_access_denied", "Image provider access was denied. Contact the service administrator."],
    ...[401, 403, 429, 503, 200].map(status => [status, "image_provider_http_error", "Image provider could not complete the request. Check request history before retrying."]),
    [429, "image_admission_denied", "KlyAPI rate limit reached. Please wait and try again."],
    [401, "image_admission_denied", "The KlyAPI key is invalid, expired, or revoked."],
    [403, "invalid_image_request", "The image request was rejected. Check the prompt and try again."],
    [503, "images_not_configured", "Image generation is temporarily unavailable or not configured."],
  ];
  for (const [status, code, message] of cases) {
    const f = fixture(), key = await f.store.createKey("user-a", "Codex"); let generations = 0;
    const imagesHandler = async (_req, res) => {
      generations++; res.statusCode = status; res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ error: { code, message: "PRIVATE provider diagnostic test-server-only-image-provider" } }));
    };
    const response = await call(createHandler(f.store, { imagesHandler }), key.api_key,
      rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
    const result = assertSafeToolError(response, ["PRIVATE", key.api_key]);
    assert.deepEqual(result.content, [{ type: "text", text: message }], `${status}: ${code}`);
    assert.equal(generations, 1);
  }
});

test("integrated provider denials stay safe MCP errors with one generation and released estimates", async () => {
  for (const status of [401, 403, 429]) {
    const f = fixture(), key = await f.store.createKey("user-a", "Codex"), before = f.writes(); let generations = 0;
    global.fetch = async () => {
      generations++;
      return new Response(JSON.stringify({ error: { message: "PRIVATE provider diagnostic test-server-only-image-provider" } }),
        { status, headers: { "content-type": "application/json", "retry-after": "120" } });
    };
    const response = await call(createHandler(f.store, { imageOptions: { keepaliveIntervalMs: 0 } }), key.api_key,
      rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
    const result = assertSafeToolError(response, ["PRIVATE", key.api_key]);
    assert.equal(result.content[0].text, status === 429 ? "Image provider rate limit reached. Wait before trying again."
      : "Image provider access was denied. Contact the service administrator.");
    assert.equal(generations, 1); assert.equal(f.writes() - before, 2);
    const rows = queryHistory(f.state, "user-a").items;
    assert.equal(rows.length, 1); assert.equal(rows[0].status, "error"); assert.equal(rows[0].usage_status, "not_started"); assert.equal(rows[0].total_tokens, null);
    assert.equal(rows[0].error_code, status === 429 ? "image_provider_rate_limited" : "image_provider_access_denied");
    assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 0);
    assert.equal(JSON.stringify(rows).includes("PRIVATE"), false);
  }
});

test("MCP rejects oversized RPC envelopes before dispatch", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const req = Object.assign(new EventEmitter(), { method: "POST", headers: { authorization: `Bearer ${key.api_key}`, "content-type": "application/json" }, async *[Symbol.asyncIterator]() { yield Buffer.from(" ".repeat(100000)); } });
  const response = sink(); await createHandler(f.store, { imagesHandler: async () => assert.fail("Must reject oversized RPC") })(req, response);
  assert.equal(response.statusCode, 413); assert.equal(response.body.includes("base64"), false);
});
