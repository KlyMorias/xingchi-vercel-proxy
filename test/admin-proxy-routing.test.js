const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createStateStore } = require("../lib/state-store");
const { createKeyStore, hashToken } = require("../lib/key-store");
const { prepareModel } = require("../lib/model-registry");
const { createHandler } = require("../api/proxy");

const originalFetch = global.fetch;
const originalEnv = { ...process.env };
const providerUrl = "https://models.provider.net/v1";
const publicModel = "custom-chat";
const upstreamModel = "private-upstream-model";
const ownerKey = "test-owner-provider-key";
const userKey = "test-user-provider-key";

test.beforeEach(() => {
  for (const name of ["XINGCHI_API_KEY", "XINGCHI_SOL_API_KEY", "XINGCHI_ASTRA_API_KEY", "OMNIAI_API_KEY",
    "ADMIN_OMNIAI_API_KEY", "UPSTREAM_AUTH_MODE", "MAX_OUTPUT_TOKENS", "DEFAULT_OUTPUT_TOKENS", "PROXY_ACCESS_TOKEN"]) {
    delete process.env[name];
  }
  process.env.BLOB_STORE_ID = "store_test";
  process.env.KEY_HASH_SECRET = "admin-proxy-routing-test-secret-32-characters";
});
test.afterEach(() => {
  global.fetch = originalFetch;
  process.env = { ...originalEnv };
});

function record(id = publicModel, options = {}) {
  return prepareModel({ id, name: "Custom Chat", base_url: providerUrl, upstream_model: upstreamModel,
    admin_api_key: ownerKey, user_api_key: userKey, auth_mode: "authorization", ...options }).patch;
}

async function fixture({ registry = { [publicModel]: record() }, modelAccess = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  let state = { version: 1, users: {
    owner: { id: "owner-id", username: "owner", role: "admin", enabled: true, requests_per_minute: 100 },
    user: { id: "user-id", username: "user", role: "user", enabled: true, requests_per_minute: 100 },
  }, sessions: {}, keys: {}, usage: {}, reservations: {}, login_attempts: {},
  model_registry: registry, model_access: modelAccess };
  let version = 0;
  const client = {
    async get(_path, options) {
      assert.equal(options.access, "private");
      assert.equal(options.useCache, false);
      const snapshot = JSON.stringify(state), etag = `v${version}`;
      await Promise.resolve();
      return { statusCode: 200, blob: { etag, size: Buffer.byteLength(snapshot) }, stream: new Response(snapshot).body };
    },
    async put(_path, value, options) {
      await Promise.resolve();
      if (options.ifMatch !== `v${version}`) throw new Error("Precondition failed");
      state = JSON.parse(value);
      version++;
      return { etag: `v${version}` };
    },
  };
  const storage = createStateStore(client, { attempts: 30, pause: async () => {}, warn: () => {} });
  const store = createKeyStore(storage, { now: () => now });
  const owner = await store.createKey("owner-id", "Owner application");
  const user = await store.createKey("user-id", "User application");
  const admissions = [];
  const handler = createHandler({ ...store, async reserve(...args) {
    const access = await store.reserve(...args);
    admissions.push({ args, access });
    return access;
  } });
  return { handler, admissions, tokens: { owner: owner.api_key, user: user.api_key },
    state: () => structuredClone(state), change(callback) { callback(state); version++; } };
}

function request(token, { model = publicModel, endpoint = "v1/responses", payload, headers = {} } = {}) {
  const body = payload || (endpoint === "v1/responses" ? { model, input: "Hello" }
    : { model, messages: [{ role: "user", content: "Hello" }], ...(endpoint === "v1/messages" ? { max_tokens: 16 } : {}) });
  return { method: "POST", query: { path: endpoint.split("/") },
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...headers },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); } };
}

function response() {
  const events = new EventEmitter(), chunks = [];
  return { statusCode: 200, headers: {}, headersSent: false, body: "",
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    write(chunk) { this.headersSent = true; chunks.push(Buffer.from(chunk)); return true; },
    end(chunk) { if (chunk) chunks.push(Buffer.from(chunk)); this.body = Buffer.concat(chunks).toString("utf8");
      this.headersSent = true; this.writableEnded = true; },
    on: events.on.bind(events), off: events.off.bind(events), once: events.once.bind(events) };
}

function providerResponse(extra = {}) {
  return new Response(JSON.stringify({ id: "resp_test", object: "response", status: "completed", created_at: 1795160000,
    model: upstreamModel,
    output: [{ id: "msg_test", type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: "OK", annotations: [] }] }],
    usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 }, ...extra }),
  { headers: { "content-type": "application/json" } });
}

function mockProvider(extra) {
  const calls = [];
  global.fetch = async (url, options) => { calls.push({ url, options }); return providerResponse(extra); };
  return calls;
}

for (const role of ["owner", "user"]) {
  for (const authMode of ["authorization", "x-api-key"]) {
    test(`persisted custom model uses ${role} credentials with ${authMode} and settles real accounting`, async () => {
      const f = await fixture({ registry: { [publicModel]: record(publicModel, { auth_mode: authMode }) } });
      const calls = mockProvider();
      const res = response();
      await f.handler(request(f.tokens[role]), res);

      assert.equal(res.statusCode, 200, res.body);
      assert.equal(f.admissions.length, 1);
      assert.equal(f.admissions[0].access.isAdmin, role === "owner");
      assert.equal(calls.length, 1);
      const { url, options } = calls[0];
      const expectedKey = role === "owner" ? ownerKey : userKey;
      assert.equal(url, `${providerUrl}/responses`);
      assert.equal(options.headers.get(authMode), authMode === "authorization" ? `Bearer ${expectedKey}` : expectedKey);
      assert.equal(options.headers.get(authMode === "authorization" ? "x-api-key" : "authorization"), null);
      assert.equal(options.redirect, "manual");
      const body = JSON.parse(options.body);
      assert.equal(body.model, upstreamModel);
      assert.equal(body.stream, true);
      assert.equal(body.store, false);
      assert.equal(JSON.parse(res.body).model, publicModel);

      const state = f.state(), userId = role === "owner" ? "owner-id" : "user-id";
      assert.equal(state.usage[userId].used_today, 1);
      assert.equal(state.usage[userId].input_tokens_today, 3);
      assert.equal(state.usage[userId].output_tokens_today, 2);
      assert.equal(state.usage[userId].total_tokens_today, 5);
      assert.equal(state.usage[userId].reserved_tokens_today, 0);
      const usage = state.keys[hashToken(f.tokens[role])].usage;
      assert.equal(usage.used_today, 1);
      assert.equal(usage.input_tokens_today, 3);
      assert.equal(usage.output_tokens_today, 2);
      const ticket = state.reservations[f.admissions[0].access.reservation.id];
      assert.equal(ticket.status, "settled");
      assert.deepEqual(ticket.settlement, { input_tokens: 3, output_tokens: 2 });
      const entry = state.activity.entries[f.admissions[0].access.reservation.id];
      assert.equal(entry.model, publicModel);
      assert.equal(entry.user_id, userId);
      assert.equal(entry.endpoint, "v1/responses");
      assert.equal(entry.status, "success");
      assert.equal(entry.usage_status, "verified");
    });
  }
}

for (const endpoint of ["v1/responses", "v1/chat/completions", "v1/messages"]) {
  test(`${endpoint} preserves public custom IDs and does not disclose registry configuration`, async () => {
    const f = await fixture();
    const encryptedKeys = Object.values(f.state().model_registry[publicModel]).filter(value => typeof value === "string" && value.startsWith("v1."));
    const calls = mockProvider({ api_key: ownerKey, base_url: providerUrl, upstream_model: upstreamModel,
      provider_config: { admin_key: ownerKey, user_key: userKey } });
    const res = response();
    await f.handler(request(f.tokens.owner, { endpoint }), res);

    assert.equal(res.statusCode, 200, res.body);
    assert.equal(calls.length, 1);
    assert.equal(JSON.parse(calls[0].options.body).model, upstreamModel);
    assert.equal(JSON.parse(res.body).model, publicModel);
    for (const privateValue of [providerUrl, upstreamModel, ownerKey, userKey, ...encryptedKeys]) {
      assert.equal(res.body.includes(privateValue), false);
    }
    assert.doesNotMatch(res.body, /provider_config|base_url|upstream_model|api_key|admin_key|user_key/);
  });
}

for (const configuredRole of ["owner", "user"]) {
  test(`a ${configuredRole}-only custom model cannot borrow the other role's key`, async () => {
    const missingRole = configuredRole === "owner" ? "user" : "owner";
    const f = await fixture({ registry: { [publicModel]: record(publicModel, {
      ...(configuredRole === "owner" ? { user_api_key: undefined } : { admin_api_key: undefined }),
    }) } });
    const calls = mockProvider();
    const before = f.state();
    const res = response();
    await f.handler(request(f.tokens[missingRole]), res);
    assert.equal(res.statusCode, 503, res.body);
    assert.match(res.body, /credentials are not configured/);
    assert.equal(f.admissions.length, 1);
    assert.equal(calls.length, 0);
    assert.deepEqual(f.state(), before);
  });
}

test("request role hints cannot escalate a persisted user to owner credentials", async () => {
  const f = await fixture();
  const calls = mockProvider();
  const res = response();
  await f.handler(request(f.tokens.user, { payload: { model: publicModel, input: "Hello", role: "admin", isAdmin: true,
    admin: true, user: { role: "admin" } }, headers: { "x-role": "admin", "x-user-role": "admin", "x-is-admin": "true" } }), res);
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(f.admissions[0].access.isAdmin, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.get("authorization"), `Bearer ${userKey}`);
  assert.equal(calls[0].options.headers.get("authorization").includes(ownerKey), false);
});

for (const role of ["owner", "user"]) {
  test(`explicitly cleared ${role} builtin credentials never fall back to environment keys`, async () => {
    process.env.XINGCHI_API_KEY = "legacy-shared-environment-key";
    process.env.XINGCHI_SOL_API_KEY = "sol-environment-key";
    const f = await fixture({ registry: { "gpt-6.1-sol": record("gpt-6.1-sol", {
      ...(role === "owner" ? { admin_api_key: undefined } : { user_api_key: undefined }),
    }) } });
    const calls = mockProvider();
    const before = f.state(), res = response();
    await f.handler(request(f.tokens[role], { model: "gpt-6.1-sol" }), res);
    assert.equal(res.statusCode, 503, res.body);
    assert.equal(f.admissions.length, 1);
    assert.equal(calls.length, 0);
    assert.deepEqual(f.state(), before);
  });
}

for (const denied of [
  { name: "disabled", status: 403, setup: f => f.change(state => { state.model_access[publicModel] = false; }) },
  { name: "deleted", status: 400, setup: f => f.change(state => { state.model_registry[publicModel] = { deleted: true }; }) },
  { name: "unknown", status: 400, model: "unknown-public-model" },
  { name: "unconfigured", status: 503, setup: f => f.change(state => { state.model_registry[publicModel].user_key = null; }) },
]) {
  test(`${denied.name} custom models are rejected before quota accounting or provider dispatch`, async () => {
    const f = await fixture();
    denied.setup?.(f);
    const calls = mockProvider(), before = f.state(), res = response();
    await f.handler(request(f.tokens.user, { model: denied.model || publicModel }), res);
    assert.equal(res.statusCode, denied.status, res.body);
    assert.equal(f.admissions.length, 1, "the authoritative persisted admission must run");
    assert.equal(f.admissions[0].access.ok, false);
    assert.equal(calls.length, 0);
    assert.deepEqual(f.state(), before, "denial must not change usage, project keys, history, or reservations");
  });
}

test("retargeted builtin models apply the actual provider's image rules", async () => {
  const f = await fixture({ registry: { "gpt-6-astra": record("gpt-6-astra", { image_input: true }) } });
  const calls = mockProvider(), res = response();
  const imageUrl = `data:image/png;base64,${Buffer.alloc(1_100_000, 120).toString("base64")}`;
  await f.handler(request(f.tokens.owner, { payload: { model: "gpt-6-astra", input: [{ role: "user", content: [
    { type: "input_text", text: "Describe this image" }, { type: "input_image", image_url: imageUrl },
  ] }] } }), res);
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${providerUrl}/responses`);
  assert.equal(JSON.parse(calls[0].options.body).input[0].content[1].image_url, imageUrl);
  assert.equal(res.headers["x-klyapi-images"], undefined);
});
