const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createKeyStore } = require("../lib/key-store");
const { queryHistory } = require("../lib/request-history");
const { createHandler } = require("../api/mcp-images");
const { createHandler: createImagesHandler } = require("../api/images");

const previousEnv = { ...process.env }, previousFetch = global.fetch;
const PNG_BYTES = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1SAAAAAASUVORK5CYII=", "base64");
const USAGE = { input_tokens: 23, output_tokens: 9, total_tokens: 32 };
test.beforeEach(() => { process.env.FUJCLOUD_API_KEY = "test-server-only-image-provider"; delete process.env.XINGCHI_SOL_API_KEY; delete process.env.XINGCHI_API_KEY; });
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

test("MCP initialize, ping and tools/list expose one bounded image generation tool", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const handler = createHandler(f.store, { imagesHandler: async () => assert.fail("Discovery never generates") });
  const initialize = await call(handler, key.api_key, rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } }));
  assert.deepEqual(JSON.parse(initialize.body).result, { protocolVersion: "2025-03-26", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "klyapi-image-tools", version: "1.0.0" } });
  const ping = await call(handler, key.api_key, rpc("ping", {}, 2)); assert.deepEqual(JSON.parse(ping.body).result, {});
  const listed = await call(handler, key.api_key, rpc("tools/list", {}, 3));
  const tools = JSON.parse(listed.body).result.tools; assert.equal(tools.length, 1); assert.equal(tools[0].name, "generate_image");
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
    res.end(JSON.stringify({ data: [{ b64_json: "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==" }], output_format: "webp" }));
  };
  const handler = createHandler(f.store, { imagesHandler });
  const response = await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "A cat flying in an airplane" } }, "turn-1"));
  assert.equal(response.statusCode, 200); const packet = JSON.parse(response.body);
  assert.equal(packet.jsonrpc, "2.0"); assert.equal(packet.id, "turn-1"); assert.equal(packet.result.isError, false);
  assert.deepEqual(packet.result.content, [{ type: "image", mimeType: "image/webp", data: "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==" }]);
  assert.deepEqual(internal.payload, { model: "gpt-image-2", prompt: "A cat flying in an airplane", n: 1, size: "1024x1024", quality: "medium", output_format: "webp", output_compression: 80, background: "opaque" });
  assert.equal(internal.headers.authorization, `Bearer ${key.api_key}`);
  assert.equal(response.body.includes("test-server-only-image-provider"), false);
});

test("integrated MCP image generation uses the shared key, quota, accounting and history path", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"), before = f.writes();
  const webp = Buffer.from("RIFF\x16\x00\x00\x00WEBPVP8L\x0b\x00\x00\x00/\x00\x00\x00\x10\x07\x10\x11\x11\x88\x88\xfe\x07\x00", "binary").toString("base64");
  global.fetch = async (url, init) => {
    assert.equal(url, "https://ai.fujcloud.com/v1/images/generations");
    assert.equal(init.headers.authorization, "Bearer test-server-only-image-provider");
    const payload = JSON.parse(init.body); assert.equal(payload.model, "gpt-image-2"); assert.equal(payload.output_format, "webp");
    return new Response(JSON.stringify({ created: Math.floor(Date.now() / 1000), data: [{ b64_json: webp }], usage: USAGE }), { headers: { "content-type": "application/json" } });
  };
  const handler = createHandler(f.store, { imageOptions: { keepaliveIntervalMs: 0 } });
  const response = await call(handler, key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "A cat flying in an airplane" } }));
  assert.equal(response.statusCode, 200, response.body);
  const packet = JSON.parse(response.body); assert.equal(packet.result.content[0].type, "image"); assert.equal(packet.result.content[0].mimeType, "image/webp");
  assert.equal(f.writes() - before, 2);
  const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.endpoint, "v1/images/generations"); assert.equal(row.model, "gpt-image-2"); assert.equal(row.total_tokens, 32);
  assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 32);
  assert.equal(JSON.stringify(f.state.activity).includes("A cat flying"), false);
});

test("provider failure is a non-secret MCP tool error and is not automatically retried", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex"); let generated = 0;
  const imagesHandler = async (_req, res) => { generated++; res.statusCode = 503; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ error: { code: "image_accounting_unavailable", message: "PRIVATE" } })); };
  const response = await call(createHandler(f.store, { imagesHandler }), key.api_key, rpc("tools/call", { name: "generate_image", arguments: { prompt: "cat" } }));
  const result = JSON.parse(response.body).result;
  assert.equal(generated, 1); assert.equal(result.isError, true); assert.match(result.content[0].text, /usage could not be recorded/);
  assert.equal(result.content[0].text.includes("PRIVATE"), false);
});

test("MCP rejects oversized RPC envelopes before dispatch", async () => {
  const f = fixture(), key = await f.store.createKey("user-a", "Codex");
  const req = Object.assign(new EventEmitter(), { method: "POST", headers: { authorization: `Bearer ${key.api_key}`, "content-type": "application/json" }, async *[Symbol.asyncIterator]() { yield Buffer.from(" ".repeat(100000)); } });
  const response = sink(); await createHandler(f.store, { imagesHandler: async () => assert.fail("Must reject oversized RPC") })(req, response);
  assert.equal(response.statusCode, 413); assert.equal(response.body.includes("base64"), false);
});
