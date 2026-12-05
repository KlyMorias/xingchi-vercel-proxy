const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createHandler } = require("../api/images");
const { createKeyStore } = require("../lib/key-store");
const { queryHistory } = require("../lib/request-history");

const originalFetch = global.fetch;
const originalEnv = { ...process.env };
const MODEL = "gpt-image-2.6-sunburst";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1SAAAAAASUVORK5CYII=";
const USAGE = { input_tokens: 17, output_tokens: 11, total_tokens: 28 };
test.beforeEach(() => { process.env.HEXIDE_API_KEY = "test-image-provider-secret"; process.env.FUJCLOUD_API_KEY = "unused-legacy-image-secret"; delete process.env.XINGCHI_SOL_API_KEY; delete process.env.XINGCHI_API_KEY; });
test.afterEach(() => { global.fetch = originalFetch; process.env = { ...originalEnv }; });
function fixture() {
  const state = { version: 1, users: { a: { id: "user-a", username: "Demo", enabled: true, requests_per_minute: 100 },
    b: { id: "user-b", username: "Other", enabled: true, requests_per_minute: 100 } }, keys: {}, usage: {}, reservations: {}, sessions: {}, login_attempts: {} };
  let writes = 0;
  const storage = { isConfigured: () => true, readState: async () => structuredClone(state), mutateState: async operation => {
    writes++; const draft = structuredClone(state); const result = operation(draft); Object.assign(state, draft); return result;
  } };
  return { state, storage, store: createKeyStore(storage), writes: () => writes };
}
function request(key, extra = {}, options = {}) {
  const req = Object.assign(new EventEmitter(), { method: "POST", query: { path: "generations" },
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-codex-image-turn-id": "client-turn-id", ...options.headers },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ model: MODEL, prompt: "PRIVATE prompt: a cat flying in an airplane", background: "opaque", quality: "auto", size: "auto", ...extra })); } });
  return Object.assign(req, options, { headers: { ...req.headers, ...options.headers } });
}
function sink() {
  return Object.assign(new EventEmitter(), { headers: {}, chunks: [], statusCode: 200,
    setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
    write(chunk) { this.chunks.push(String(chunk)); this.headersSent = true; return true; },
    end(chunk) { if (chunk) this.chunks.push(String(chunk)); this.body = this.chunks.join(""); this.writableEnded = true; this.emit("finish"); } });
}
function provider(extra = {}) { return { created: 1795000000, data: [{ b64_json: PNG }], output_format: "png", background: "opaque", quality: "medium", size: "1024x1024", usage: USAGE, ...extra }; }
function providerResponse(extra = {}, options = {}) { return new Response(JSON.stringify(provider(extra)), { headers: { "content-type": "application/json" }, ...options }); }
async function dispatch(f, key, extra, options) {
  const response = sink(); await createHandler(f.store, { keepaliveIntervalMs: 0, ...options })(request(key, extra), response); return response;
}

test("native Codex Images API payload reaches only the fixed image provider with its server credential", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"), before = f.writes();
  let calls = 0;
  global.fetch = async (url, init) => {
    calls++; assert.equal(url, "https://gateway.hexide.fun/v1/images/generations");
    assert.equal(init.method, "POST"); assert.equal(init.redirect, "manual");
    assert.equal(init.headers.authorization, "Bearer test-image-provider-secret");
    assert.equal(JSON.stringify(init.headers).includes(created.api_key), false);
    assert.equal(init.headers["x-codex-image-turn-id"], undefined);
    assert.deepEqual(JSON.parse(init.body), { model: MODEL, prompt: "PRIVATE prompt: a cat flying in an airplane", n: 1, response_format: "b64_json", background: "opaque", quality: "auto", size: "auto" });
    return providerResponse();
  };
  const res = await dispatch(f, created.api_key);
  assert.equal(calls, 1); assert.equal(res.statusCode, 200); assert.equal(f.writes() - before, 2);
  const json = JSON.parse(res.body); assert.equal(json.data[0].b64_json, PNG); assert.equal(json.created, 1795000000);
  assert.equal(json.background, "opaque"); assert.equal(json.output_format, "png"); assert.equal(json.size, "1024x1024");
  assert.deepEqual(json.usage, USAGE); assert.equal(res.headers["x-klyapi-image-usage"], "verified");
  assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 28);
  assert.equal(JSON.stringify(f.state.activity).includes("PRIVATE"), false);
  assert.equal(JSON.stringify(f.state).includes("test-image-provider-secret"), false);
});

test("legacy and omitted image model names use the canonical Hexide model in generation and history", async () => {
  for (const model of ["gpt-image-2", undefined]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex"); let calls = 0;
    global.fetch = async (_url, init) => {
      calls++; const body = JSON.parse(init.body);
      assert.equal(body.model, MODEL); assert.equal(body.response_format, "b64_json");
      return providerResponse();
    };
    const res = await dispatch(f, created.api_key, { model });
    assert.equal(res.statusCode, 200); assert.equal(calls, 1);
    assert.equal(queryHistory(f.state, "user-a").items[0].model, MODEL);
  }
});

test("image usage is attributed to the selected project and appears as private metadata in request history", async () => {
  const f = fixture(), first = await f.store.createKey("user-a", "Web"), second = await f.store.createKey("user-a", "Codex");
  global.fetch = async () => providerResponse();
  await dispatch(f, second.api_key);
  const rows = queryHistory(f.state, "user-a").items;
  assert.equal(rows.length, 1); assert.equal(rows[0].endpoint, "v1/images/generations"); assert.equal(rows[0].model, MODEL);
  assert.equal(rows[0].key_id, second.key.id); assert.equal(rows[0].status, "success"); assert.equal(rows[0].total_tokens, 28);
  assert.equal(queryHistory(f.state, "user-b").items.length, 0);
  assert.equal(JSON.stringify(rows).includes(second.api_key), false); assert.equal(JSON.stringify(rows).includes(PNG), false);
  const keys = (await f.store.getAccountInfo("user-a")).keys;
  assert.equal(keys.find(key => key.id === first.key.id).total_tokens_today, 0);
  assert.equal(keys.find(key => key.id === second.key.id).total_tokens_today, 28);
});

test("a genuine image without usable token usage is returned while accounting remains explicitly unknown", async () => {
  for (const usage of [undefined, null, {}, { ...USAGE, total_tokens: 999 }, { ...USAGE, input_tokens: "17" }]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex");
    global.fetch = async () => providerResponse({ usage });
    const res = await dispatch(f, created.api_key), result = JSON.parse(res.body);
    assert.equal(res.statusCode, 200); assert.equal(result.data[0].b64_json, PNG); assert.equal(result.usage, undefined);
    assert.equal(res.headers["x-klyapi-image-usage"], "unavailable");
    const info = await f.store.getAccountInfo("user-a"); assert.equal(info.usage.accounting.status, "partial");
    assert.equal(info.usage.accounting.unknown_requests_today, 1); assert.equal(info.usage.total_tokens_today, 0);
    const row = queryHistory(f.state, "user-a").items[0];
    assert.equal(row.status, "success"); assert.equal(row.usage_status, "unavailable"); assert.equal(row.total_tokens, null);
  }
});

test("invalid credentials, unavailable setup, wrong routes and OPTIONS never invoke the provider", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"); let calls = 0;
  global.fetch = async () => { calls++; assert.fail("Must not call image provider"); };
  const handler = createHandler(f.store, { keepaliveIntervalMs: 0 });
  for (const req of [request("sk_user-secret"), request(`kly_${"Z".repeat(43)}`), request(created.api_key, {}, { method: "GET" }), request(created.api_key, {}, { query: { path: "edits" } })]) {
    const res = sink(); await handler(req, res); assert.ok([401, 404].includes(res.statusCode));
  }
  const options = sink(); await handler(request(created.api_key, {}, { method: "OPTIONS" }), options); assert.equal(options.statusCode, 204);
  delete process.env.HEXIDE_API_KEY;
  assert.ok(process.env.FUJCLOUD_API_KEY, "the retired provider credential alone must not enable image generation");
  const unconfigured = sink(); await handler(request(created.api_key), unconfigured); assert.equal(unconfigured.statusCode, 503);
  assert.equal(calls, 0);
});

test("unsupported inputs are rejected before quota reservation or provider dispatch", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"), before = f.writes();
  global.fetch = async () => assert.fail("Must validate before invoking provider");
  for (const extra of [{ prompt: "" }, { prompt: "  " }, { prompt: 1 }, { prompt: "X".repeat(32001) }, { model: "gpt-6.1-sol" }, { model: "gpt-image-2.6-flare" },
    { n: 2 }, { n: "1" }, { stream: true }, { quality: "max" }, { size: "100000x100000" }, { size: "12x12" }, { size: "1024x2048/evil" },
    { size: "1024x9999" }, { background: "transparent", output_format: "jpeg" }, { output_compression: 101 }, { output_compression: 0.5 },
    { response_format: "url" }, { url: "http://127.0.0.1/secrets" }, { model: "https://attacker.invalid" }, { api_key: "caller-supplied" }]) {
    const res = await dispatch(f, created.api_key, extra); assert.equal(res.statusCode, 400, JSON.stringify(extra).slice(0, 80));
  }
  const res = sink(); await createHandler(f.store)(request(created.api_key, {}, { headers: { "content-type": "text/plain" } }), res); assert.equal(res.statusCode, 415);
  assert.equal(f.writes(), before);
});

test("safe optional image parameters are forwarded without client authorization fields", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex");
  global.fetch = async (_url, init) => {
    const body = JSON.parse(init.body); assert.equal(body.output_format, "webp"); assert.equal(body.output_compression, 75);
    assert.equal(body.moderation, "auto"); assert.equal(body.response_format, "b64_json"); assert.equal(body.stream, undefined);
    assert.equal(body.n, 1); return providerResponse();
  };
  const res = await dispatch(f, created.api_key, { n: 1, stream: false, response_format: "b64_json", output_format: "webp", output_compression: 75, moderation: "auto" });
  assert.equal(res.statusCode, 200); assert.equal(JSON.parse(res.body).output_format, "png", "returned content format wins over requested format");
});

test("definite provider denial releases the estimate while server/network failures retain unknown use", async () => {
  for (const scenario of [400, 401, 403, 429, 503, "network", 307]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex"), before = f.writes(); let calls = 0;
    global.fetch = async () => { calls++; if (scenario === "network") throw new Error("PRIVATE provider secret diagnostic"); return new Response('{"error":"PRIVATE provider secret diagnostic"}', { status: scenario, headers: { "content-type": "application/json", location: "http://127.0.0.1/secrets" } }); };
    const res = await dispatch(f, created.api_key);
    assert.equal(res.statusCode, typeof scenario === "number" && scenario >= 400 ? scenario : 502); assert.equal(calls, 1);
    assert.equal(res.body.includes("PRIVATE"), false); assert.equal(f.writes() - before, 2);
    const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "error"); assert.equal(row.total_tokens, null);
    assert.equal(row.usage_status, typeof scenario === "number" && scenario < 500 && scenario !== 307 ? "not_started" : "unavailable");
    const expectedCode = scenario === 429 ? "image_provider_rate_limited"
      : scenario === 401 || scenario === 403 ? "image_provider_access_denied"
      : scenario === "network" ? "image_provider_unavailable" : "image_provider_http_error";
    assert.equal(JSON.parse(res.body).error.code, expectedCode); assert.equal(row.error_code, expectedCode);
    if (scenario === 429) assert.equal(JSON.parse(res.body).error.message, "Image provider rate limit reached. Wait before trying again.");
    if (scenario === 401 || scenario === 403) assert.equal(JSON.parse(res.body).error.message, "Image provider access was denied. Contact the service administrator.");
    assert.equal(res.body.includes(created.api_key), false); assert.equal(res.body.includes("test-image-provider-secret"), false);
  }
});

test("only bounded decimal Retry-After values from provider 429 responses are forwarded", async () => {
  const cases = [
    [429, "120", "120"], [429, "0003", "3"], [429, "0", "0"], [429, "999999999", "999999999"],
    ...[undefined, "", "-1", "+1", "1.5", "1e2", "1000000000", "Wed, 09 Dec 2026 12:00:00 GMT", "1, 2", "PRIVATE diagnostic"].map(value => [429, value, undefined]),
    ...[400, 401, 403, 503].map(status => [status, "120", undefined]),
  ];
  for (const [status, retryAfter, expected] of cases) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex"), before = f.writes(); let calls = 0;
    global.fetch = async () => {
      calls++;
      return new Response('{"error":"PRIVATE provider diagnostic"}', { status,
        headers: { "content-type": "application/json", ...(retryAfter === undefined ? {} : { "retry-after": retryAfter }) } });
    };
    const res = await dispatch(f, created.api_key);
    assert.equal(res.statusCode, status); assert.equal(res.headers["retry-after"], expected, `${status}: ${retryAfter}`);
    assert.equal(calls, 1); assert.equal(f.writes() - before, 2); assert.equal(res.body.includes("PRIVATE"), false);
    const row = queryHistory(f.state, "user-a").items[0];
    assert.equal(row.status, "error"); assert.equal(row.usage_status, status === 503 ? "unavailable" : "not_started");
    assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 0);
  }
});

test("provider throttling after keepalive does not write sent headers or lose its error code", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"), before = f.writes(), res = sink(); let calls = 0, written;
  const flushed = new Promise(resolve => { written = resolve; });
  const setHeader = res.setHeader.bind(res), write = res.write.bind(res);
  res.setHeader = (name, value) => { assert.equal(Boolean(res.headersSent), false, `Cannot set ${name} after keepalive`); setHeader(name, value); };
  res.write = chunk => { const result = write(chunk); written(); return result; };
  global.fetch = async () => {
    calls++; await flushed;
    return new Response('{"error":"PRIVATE provider diagnostic"}', { status: 429, headers: { "content-type": "application/json", "retry-after": "120" } });
  };
  await assert.doesNotReject(createHandler(f.store, { keepaliveIntervalMs: 1, timeoutMs: 1000 })(request(created.api_key), res));
  assert.equal(res.headersSent, true); assert.equal(res.headers["retry-after"], undefined); assert.equal(res.statusCode, 200);
  const error = JSON.parse(res.body).error;
  assert.equal(error.code, "image_provider_rate_limited"); assert.equal(error.message, "Image provider rate limit reached. Wait before trying again.");
  assert.equal(calls, 1); assert.equal(f.writes() - before, 2); assert.equal(res.body.includes("PRIVATE"), false);
  const row = queryHistory(f.state, "user-a").items[0];
  assert.equal(row.error_code, error.code); assert.equal(row.usage_status, "not_started"); assert.equal(row.http_status, 200);
});

test("real provider-reported use on an HTTP failure remains charged and recorded as a failure", async () => {
  for (const status of [401, 403, 429, 503]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex");
    let calls = 0;
    global.fetch = async () => { calls++; return new Response(JSON.stringify({ error: { message: "PRIVATE diagnostic" }, usage: USAGE }), { status, headers: { "content-type": "application/json" } }); };
    const res = await dispatch(f, created.api_key);
    assert.equal(res.statusCode, status); assert.equal(res.body.includes("PRIVATE"), false); assert.equal(calls, 1);
    const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "error"); assert.equal(row.total_tokens, 28); assert.equal(row.usage_status, "verified");
    assert.equal(row.error_code, status === 429 ? "image_provider_rate_limited" : status === 503 ? "image_provider_http_error" : "image_provider_access_denied");
    assert.equal((await f.store.getAccountInfo("user-a")).usage.total_tokens_today, 28);
  }
});

test("invalid provider image, URL-only output and diagnostics never become an image or outbound URL fetch", async () => {
  for (const extra of [{ data: [] }, { data: [{ url: "http://169.254.169.254/credentials" }] }, { data: [{ b64_json: "PRIVATE diagnostic" }] },
    { data: [{ b64_json: Buffer.from("not an image").toString("base64") }] }, { data: [{ b64_json: PNG }, { b64_json: PNG }] }]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex"); let calls = 0;
    global.fetch = async () => { calls++; return providerResponse(extra); };
    const res = await dispatch(f, created.api_key); assert.equal(res.statusCode, 502); assert.equal(calls, 1);
    assert.equal(JSON.parse(res.body).error.code, "invalid_image_response"); assert.equal(res.body.includes("PRIVATE"), false);
    const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "error"); assert.equal(row.total_tokens, 28);
  }
});

test("provider output is bounded by both declared and actual bytes", async () => {
  for (const declared of [false, true]) {
    const f = fixture(), created = await f.store.createKey("user-a", "Codex"); let cancelled = false;
    global.fetch = async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("X".repeat(2048))); }, cancel() { cancelled = true; } }),
      { headers: { "content-type": "application/json", ...(declared ? { "content-length": "2048" } : {}) } });
    const res = await dispatch(f, created.api_key, {}, { maxResponseBytes: 1024 });
    assert.equal(res.statusCode, 502); assert.equal(JSON.parse(res.body).error.code, "image_response_too_large"); assert.equal(cancelled, true);
    const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.usage_status, "unavailable");
  }
});

test("client leaving during quota admission releases the estimate before any generation starts", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex");
  global.fetch = async () => assert.fail("Disconnected client must not start generation");
  const req = request(created.api_key), res = sink(); req.aborted = true;
  await createHandler(f.store, { keepaliveIntervalMs: 0 })(req, res);
  const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "cancelled"); assert.equal(row.usage_status, "not_started");
});

test("timeout aborts exactly one generation and does not retry a billable provider call", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"); let calls = 0;
  global.fetch = async (_url, init) => { calls++; return new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("PRIVATE abort reason")), { once: true })); };
  const res = await dispatch(f, created.api_key, {}, { timeoutMs: 5 });
  assert.equal(calls, 1); assert.equal(res.statusCode, 502); assert.equal(JSON.parse(res.body).error.code, "image_provider_timeout");
  const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "error"); assert.equal(row.usage_status, "unavailable");
});

test("shared account rate admission rejects image generation before provider dispatch", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"), other = await f.store.createKey("user-a", "Web");
  f.state.users.a.requests_per_minute = 1;
  const admitted = await f.store.reserve(other.api_key, { estimatedTokens: 1 }); await f.store.release(admitted.reservation);
  global.fetch = async () => assert.fail("Shared rate limit must reject before image call");
  const res = await dispatch(f, created.api_key); assert.equal(res.statusCode, 429); assert.ok(Number(res.headers["retry-after"]) > 0);
  assert.equal(JSON.parse(res.body).error.code, "image_admission_denied");
});

test("lost settlement acknowledgement retries only the same usage ticket and returns the image once", async () => {
  let fetched = 0, settled = 0, unknown = 0; const ticket = { id: "fixed-ticket" };
  const store = { isConfigured: () => true, reserve: async () => ({ ok: true, reservation: ticket }),
    settle: async (actualTicket, usage) => { assert.equal(actualTicket, ticket); assert.deepEqual(usage, USAGE); if (++settled === 1) throw new Error("Lost acknowledgement"); },
    markUnknown: async () => { unknown++; }, release: async () => assert.fail("Must not release verified usage") };
  global.fetch = async () => { fetched++; return providerResponse(); };
  const res = sink(); await createHandler(store, { keepaliveIntervalMs: 0 })(request(`kly_${"T".repeat(43)}`), res);
  assert.equal(res.statusCode, 200); assert.equal(fetched, 1); assert.equal(settled, 2); assert.equal(unknown, 0);
});

test("client disconnect aborts an in-flight generation and records uncertainty without a false refund", async () => {
  const f = fixture(), created = await f.store.createKey("user-a", "Codex"), req = request(created.api_key), res = sink();
  let calls = 0;
  global.fetch = async (_url, init) => {
    calls++;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      req.aborted = true; req.emit("aborted");
    });
  };
  await createHandler(f.store, { keepaliveIntervalMs: 0 })(req, res);
  assert.equal(calls, 1); assert.equal(res.writableEnded, undefined);
  const row = queryHistory(f.state, "user-a").items[0]; assert.equal(row.status, "cancelled"); assert.equal(row.usage_status, "unavailable");
});

test("persistent accounting failure never reports a successful image or repeats generation", async () => {
  let fetched = 0, settled = 0, unknown = 0;
  const store = { isConfigured: () => true, reserve: async () => ({ ok: true, reservation: { id: "fixed-ticket" } }),
    settle: async () => { settled++; throw new Error("PRIVATE database failure"); }, markUnknown: async () => { unknown++; }, release: async () => assert.fail("Must not refund generated use") };
  global.fetch = async () => { fetched++; return providerResponse(); };
  const res = sink(); await createHandler(store, { keepaliveIntervalMs: 0 })(request(`kly_${"T".repeat(43)}`), res);
  assert.equal(res.statusCode, 503); assert.equal(JSON.parse(res.body).error.code, "image_accounting_unavailable");
  assert.equal(fetched, 1); assert.equal(settled, 2); assert.equal(unknown, 1); assert.equal(res.body.includes(PNG), false); assert.equal(res.body.includes("PRIVATE"), false);
});
