const test = require("node:test");
const assert = require("node:assert/strict");
const { createAuth, hashPassword } = require("../lib/auth");
const authApi = require("../api/auth");
const adminModelsApi = require("../api/admin-models");
const { MAX_MODELS, prepareModel, validRegistry } = require("../lib/model-registry");
const { resolveModel, availableModels, modelCatalog } = require("../lib/models");

const initialSecret = process.env.KEY_HASH_SECRET;
const initialOwner = process.env.ADMIN_USERNAME;
let seededHash;
let fixture;

function response() {
  return { statusCode: 200, headers: {}, body: "", setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = value || ""; } };
}

function request({ method = "POST", body = {}, cookie, headers = {}, rawBody } = {}) {
  const text = rawBody ?? JSON.stringify(body);
  return { method, headers: { host: "klyapi.vercel.app", origin: "https://klyapi.vercel.app", "content-type": "application/json",
    ...(cookie ? { cookie } : {}), ...headers }, socket: { remoteAddress: "192.0.2.30" },
    async *[Symbol.asyncIterator]() { if (text) yield Buffer.from(text); } };
}

function memoryStore() {
  const user = { enabled: true, password_hash: seededHash, session_version: 1, hourly_limit: 20, daily_limit: 50,
    weekly_limit: 200, requests_per_minute: 5, created_at: "2026-11-20T00:00:00.000Z" };
  let state = { version: 1, users: {
    klymorias: { ...user, id: "admin-id", username: "KlyMorias", role: "admin" },
    guest_1: { ...user, id: "user-id", username: "Guest_1", role: "user" },
  }, sessions: {}, keys: {}, usage: {}, reservations: {}, login_attempts: {} };
  return {
    readState: async () => structuredClone(state),
    mutateState: async callback => {
      const draft = structuredClone(state);
      const result = callback(draft);
      assert.equal(typeof result?.then, "undefined", "A CAS mutation must be synchronous");
      state = draft;
      return structuredClone(result);
    },
    snapshot: () => structuredClone(state), edit: callback => callback(state),
  };
}

async function login(username = "KlyMorias") {
  const res = response();
  await fixture.authHandler(request({ body: { action: "login", username, password: "valid-password" } }), res);
  assert.equal(res.statusCode, 200);
  return res.headers["set-cookie"].split(";")[0];
}

async function call(method, body = {}, options = {}) {
  const res = response();
  await fixture.handler(request({ method, body, ...options }), res);
  return { ...res, json: JSON.parse(res.body) };
}

function model(extra = {}) {
  return { id: "custom-model", name: "Custom Model", base_url: "https://provider.vendor.com/v1", upstream_model: "upstream-model", ...extra };
}

async function create(cookie, extra = {}) {
  const res = await call("POST", model(extra), { cookie });
  assert.equal(res.statusCode, 201, res.body);
  return res;
}

function stored() { return fixture.store.snapshot().model_registry; }
function configured(id = "custom-model", isAdmin = false, env = process.env) { return resolveModel(id, env, { isAdmin, registry: stored() }); }

test.before(async () => { seededHash = await hashPassword("valid-password"); });
test.beforeEach(() => {
  process.env.KEY_HASH_SECRET = "h".repeat(64);
  process.env.ADMIN_USERNAME = "KlyMorias";
  const store = memoryStore();
  const auth = createAuth(store);
  fixture = { store, auth, authHandler: authApi.createHandler(auth), handler: adminModelsApi.createHandler(auth) };
});
test.after(() => {
  if (initialSecret === undefined) delete process.env.KEY_HASH_SECRET;
  else process.env.KEY_HASH_SECRET = initialSecret;
  if (initialOwner === undefined) delete process.env.ADMIN_USERNAME;
  else process.env.ADMIN_USERNAME = initialOwner;
});

test("only the configured owner can manage models, regardless of another account's admin role", async () => {
  fixture.store.edit(state => {
    state.users.secondadmin = { ...state.users.klymorias, id: "second-admin-id", username: "SecondAdmin" };
  });
  const cookie = await login("SecondAdmin");
  const before = fixture.store.snapshot();
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    const res = await call(method, model(), { cookie });
    assert.equal(res.statusCode, 403, `${method}: ${res.body}`);
    assert.equal(res.json.error.code, "admin_required");
  }
  assert.deepEqual(fixture.store.snapshot(), before);
});

test("owner matching is case insensitive and missing, invalid or mismatched configuration denies management", async () => {
  const cookie = await login();
  process.env.ADMIN_USERNAME = "KLYMORIAS";
  assert.equal((await call("GET", {}, { cookie })).statusCode, 200);
  const before = fixture.store.snapshot();
  for (const owner of [undefined, "", "unrelated-owner", "OtherAdmin", "__proto__", "constructor", "prototype"]) {
    if (owner === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = owner;
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const res = await call(method, model(), { cookie });
      assert.equal(res.statusCode, 403, `${method}: ${res.body}`);
      assert.equal(res.json.error.code, "admin_required");
    }
  }
  assert.deepEqual(fixture.store.snapshot(), before);
});

test("all model management methods require a live administrator session", async () => {
  const userCookie = await login("Guest_1");
  const before = fixture.store.snapshot();
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    for (const [cookie, status, code] of [[undefined, 401, "unauthorized"], [userCookie, 403, "admin_required"]]) {
      const res = await call(method, model(), { cookie });
      assert.equal(res.statusCode, status, `${method}: ${res.body}`);
      assert.equal(res.json.error.code, code);
      assert.equal(res.headers["cache-control"], "private, no-store");
      assert.equal(res.headers["x-content-type-options"], "nosniff");
      assert.equal(res.headers.vary, "Cookie, Origin");
    }
  }
  assert.deepEqual(fixture.store.snapshot(), before);
  const adminCookie = await login();
  fixture.store.edit(state => { state.users.klymorias.session_version++; });
  assert.equal((await call("GET", {}, { cookie: adminCookie })).statusCode, 401);
});

test("model management enforces origin, JSON, body-size and method boundaries before writes", async () => {
  const cookie = await login();
  const before = fixture.store.snapshot();
  for (const method of ["POST", "PATCH", "DELETE"]) {
    for (const headers of [{ origin: "https://attacker.vendor.com" }, { origin: undefined }, { "sec-fetch-site": "cross-site" }]) {
      const res = await call(method, model(), { cookie, headers });
      assert.equal(res.statusCode, 403);
      assert.equal(res.json.error.code, "origin_not_allowed");
    }
  }
  for (const [options, status] of [
    [{ headers: { "content-type": "text/plain" } }, 415],
    [{ headers: { "content-encoding": "gzip" } }, 415],
    [{ rawBody: "[]" }, 400], [{ rawBody: "{" }, 400],
    [{ rawBody: JSON.stringify(model({ name: "x".repeat(17000) })) }, 413],
    [{ headers: { "content-length": "17000" } }, 413],
  ]) assert.equal((await call("POST", model(), { cookie, ...options })).statusCode, status);
  const unsupported = await call("PUT", model(), { cookie });
  assert.equal(unsupported.statusCode, 405);
  assert.equal(unsupported.headers.allow, "GET, POST, PATCH, DELETE");
  assert.deepEqual(fixture.store.snapshot(), before);
});

test("custom model CRUD stores encrypted role keys and never returns credentials", async () => {
  const cookie = await login();
  const added = await create(cookie, { admin_api_key: "owner-private-key", user_api_key: "user-private-key", auth_mode: "x-api-key",
    context_window: 256000, image_input: true, reasoning_efforts: ["xhigh", "low"] });
  const record = stored()["custom-model"];
  assert.match(record.admin_key, /^v1\./);
  assert.match(record.user_key, /^v1\./);
  assert.notEqual(record.admin_key, record.user_key);
  assert.equal(JSON.stringify(stored()).includes("private-key"), false);
  assert.equal(configured("custom-model", true).apiKey, "owner-private-key");
  assert.equal(configured().apiKey, "user-private-key");
  assert.equal(configured().baseUrl, "https://provider.vendor.com/v1");
  assert.equal(configured().upstreamModel, "upstream-model");
  assert.equal(configured().authMode, "x-api-key");
  const listed = await call("GET", {}, { cookie });
  const visible = listed.json.models.find(item => item.id === "custom-model");
  assert.deepEqual(visible, { id: "custom-model", name: "Custom Model", base_url: "https://provider.vendor.com/v1", upstream_model: "upstream-model",
    auth_mode: "x-api-key", context_window: 256000, image_input: true, reasoning_efforts: ["low", "xhigh"],
    admin_configured: true, user_configured: true, builtin: false, enabled: true });
  for (const res of [added, listed]) {
    for (const secret of ["owner-private-key", "user-private-key", record.admin_key, record.user_key]) assert.equal(res.body.includes(secret), false);
    assert.equal(res.body.includes('"admin_key"'), false);
    assert.equal(res.body.includes('"user_key"'), false);
    assert.equal(res.body.includes('"admin_api_key"'), false);
  }
  for (const isAdmin of [false, true]) {
    const publicResult = JSON.stringify({ available: availableModels(process.env, undefined, { isAdmin, registry: stored() }),
      catalog: modelCatalog(process.env, undefined, { isAdmin, registry: stored() }) });
    for (const secret of ["private-key", "provider.vendor.com", "upstream-model", record.admin_key, record.user_key]) assert.equal(publicResult.includes(secret), false);
    assert.equal(JSON.parse(publicResult).catalog.data.some(item => item.id === "custom-model"), true);
  }
  const renamed = await call("PATCH", { id: "custom-model", name: "Renamed Model", upstream_model: "replacement-upstream" }, { cookie });
  assert.equal(renamed.statusCode, 200);
  assert.equal(configured().name, "Renamed Model");
  assert.equal(configured().upstreamModel, "replacement-upstream");
  assert.equal(stored()["custom-model"].admin_key, record.admin_key);
  fixture.store.edit(state => { state.model_access = { "custom-model": false }; });
  const removed = await call("DELETE", { id: "custom-model" }, { cookie });
  assert.equal(removed.statusCode, 200);
  assert.equal(removed.json.models.some(item => item.id === "custom-model"), false);
  assert.equal(stored()["custom-model"], undefined);
  assert.equal(fixture.store.snapshot().model_access["custom-model"], undefined);
  assert.equal(configured(), null);
});

test("blank keys preserve both roles and explicit clearing affects only the selected role", async () => {
  const cookie = await login();
  await create(cookie, { admin_api_key: "owner-key", user_api_key: "user-key" });
  const before = stored()["custom-model"];
  const blank = await call("PATCH", { id: "custom-model", name: "Renamed", admin_api_key: "  ", user_api_key: "" }, { cookie });
  assert.equal(blank.statusCode, 200);
  assert.equal(stored()["custom-model"].admin_key, before.admin_key);
  assert.equal(stored()["custom-model"].user_key, before.user_key);
  const cleared = await call("PATCH", { id: "custom-model", clear_user_key: true }, { cookie });
  assert.equal(cleared.statusCode, 200);
  assert.equal(configured().apiKey, null);
  assert.equal(configured("custom-model", true).apiKey, "owner-key");
  assert.equal(cleared.json.models.find(item => item.id === "custom-model").user_configured, false);
  const conflict = await call("PATCH", { id: "custom-model", clear_admin_key: true, admin_api_key: "replacement" }, { cookie });
  assert.equal(conflict.statusCode, 400);
  assert.equal(conflict.json.error.code, "invalid_api_key");
  assert.equal(stored()["custom-model"].admin_key, before.admin_key);
});

test("role-specific routing never borrows the other role key or falls back after an explicit clear", async () => {
  const cookie = await login();
  await create(cookie, { admin_api_key: "owner-only" });
  assert.equal(configured("custom-model", true).apiKey, "owner-only");
  assert.equal(configured().apiKey, null);
  assert.equal(availableModels(process.env, undefined, { registry: stored() }).some(item => item.id === "custom-model"), false);
  let updated = await call("PATCH", { id: "gpt-6.2-astra", admin_api_key: "stored-owner", user_api_key: "stored-user" }, { cookie });
  assert.equal(updated.statusCode, 200);
  const env = { KEY_HASH_SECRET: process.env.KEY_HASH_SECRET, ADMIN_OMNIAI_API_KEY: "env-owner", OMNIAI_API_KEY: "env-user" };
  assert.equal(configured("gpt-6.2-astra", true, env).apiKey, "stored-owner");
  assert.equal(configured("gpt-6.2-astra", false, env).apiKey, "stored-user");
  updated = await call("PATCH", { id: "gpt-6.2-astra", clear_admin_key: true }, { cookie });
  assert.equal(updated.statusCode, 200);
  assert.equal(configured("gpt-6.2-astra", true, env).apiKey, null);
  assert.equal(configured("gpt-6.2-astra", false, env).apiKey, "stored-user");
});

test("changing provider destination clears omitted credentials and retains explicit replacements", async () => {
  const cookie = await login();
  await create(cookie, { admin_api_key: "owner-old", user_api_key: "user-old" });
  const original = stored()["custom-model"];
  let res = await call("PATCH", { id: "custom-model", base_url: "https://provider.vendor.com/v1/" }, { cookie });
  assert.equal(res.statusCode, 200);
  assert.equal(stored()["custom-model"].admin_key, original.admin_key);
  assert.equal(stored()["custom-model"].user_key, original.user_key);
  res = await call("PATCH", { id: "custom-model", base_url: "https://new.vendor.com/v1", admin_api_key: "owner-new", user_api_key: " " }, { cookie });
  assert.equal(res.statusCode, 200);
  assert.equal(configured("custom-model", true).apiKey, "owner-new");
  assert.equal(configured().apiKey, null);
  res = await call("PATCH", { id: "custom-model", base_url: "https://third.vendor.com/v1" }, { cookie });
  assert.equal(res.statusCode, 200);
  assert.equal(configured("custom-model", true).apiKey, null);
  assert.equal(configured().apiKey, null);
});

test("editing a builtin preserves its effective environment auth mode until explicitly changed", async () => {
  const initialAuthMode = process.env.UPSTREAM_AUTH_MODE;
  process.env.UPSTREAM_AUTH_MODE = "x-api-key";
  try {
    const cookie = await login();
    const listed = await call("GET", {}, { cookie });
    assert.equal(listed.json.models.find(item => item.id === "gpt-6.1-sol").auth_mode, "x-api-key");
    let updated = await call("PATCH", { id: "gpt-6.1-sol", name: "Edited Sol", admin_api_key: "owner-sol", user_api_key: "user-sol" }, { cookie });
    assert.equal(updated.statusCode, 200);
    assert.equal(stored()["gpt-6.1-sol"].auth_mode, "x-api-key");
    assert.equal(configured("gpt-6.1-sol", true).authMode, "x-api-key");
    assert.equal(configured("gpt-6.1-sol").authMode, "x-api-key");
    assert.equal(configured("gpt-6.1-sol", true).apiKey, "owner-sol");
    assert.equal(configured("gpt-6.1-sol").apiKey, "user-sol");
    updated = await call("PATCH", { id: "gpt-6.1-sol", auth_mode: "authorization" }, { cookie });
    assert.equal(updated.statusCode, 200);
    assert.equal(configured("gpt-6.1-sol").authMode, "authorization");
    assert.equal(configured("gpt-6.1-sol", true).apiKey, "owner-sol");
    assert.equal(configured("gpt-6.1-sol").apiKey, "user-sol");
  } finally {
    if (initialAuthMode === undefined) delete process.env.UPSTREAM_AUTH_MODE;
    else process.env.UPSTREAM_AUTH_MODE = initialAuthMode;
  }
});

test("builtin overrides persist, deletion writes a tombstone and recreation removes stale access state", async () => {
  const cookie = await login();
  const updated = await call("PATCH", { id: "gpt-6-astra", name: "Owner Astra", admin_api_key: "owner-astra" }, { cookie });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json.models.find(item => item.id === "gpt-6-astra").builtin, true);
  assert.equal(configured("gpt-6-astra", true).name, "Owner Astra");
  fixture.store.edit(state => { state.model_access = { "gpt-6-astra": false }; });
  const removed = await call("DELETE", { id: "gpt-6-astra" }, { cookie });
  assert.equal(removed.statusCode, 200);
  assert.deepEqual(stored()["gpt-6-astra"], { deleted: true });
  assert.equal(configured("gpt-6-astra", true), null);
  assert.equal(removed.json.models.some(item => item.id === "gpt-6-astra"), false);
  assert.equal(fixture.store.snapshot().model_access["gpt-6-astra"], undefined);
  fixture.store.edit(state => { state.model_access["gpt-6-astra"] = false; });
  await create(cookie, { id: "gpt-6-astra", name: "Recreated Astra", admin_api_key: "new-owner" });
  assert.equal(stored()["gpt-6-astra"].deleted, undefined);
  assert.equal(configured("gpt-6-astra", true).apiKey, "new-owner");
  assert.equal(fixture.store.snapshot().model_access["gpt-6-astra"], undefined);
});

test("conflicts, missing records and invalid fields reject without changing the registry", async () => {
  const cookie = await login();
  await create(cookie);
  const before = stored();
  for (const [method, body, status, code] of [
    ["POST", model(), 409, "model_exists"], ["POST", model({ id: "gpt-6-astra" }), 409, "model_exists"],
    ["PATCH", { id: "missing-model", name: "New name" }, 404, "model_not_found"],
    ["DELETE", { id: "missing-model" }, 404, "model_not_found"], ["PATCH", { id: "custom-model" }, 400, "empty_update"],
    ["PATCH", { id: "custom-model", enabled: false }, 400, "unsupported_field"],
    ["DELETE", { id: "custom-model", force: true }, 400, "unsupported_field"],
    ["DELETE", { id: "constructor" }, 400, "invalid_model"], ["POST", model({ id: "x".repeat(101) }), 400, "invalid_model"],
    ["PATCH", { id: "custom-model", base_url: "https://127.0.0.1/v1" }, 400, "invalid_base_url"],
    ["PATCH", { id: "custom-model", admin_api_key: "x".repeat(4097) }, 400, "invalid_api_key"],
  ]) {
    const res = await call(method, body, { cookie });
    assert.equal(res.statusCode, status, res.body);
    assert.equal(res.json.error.code, code);
    assert.deepEqual(stored(), before);
  }
});

test("registry limit rejects new records but permits changes to existing records", async () => {
  const cookie = await login();
  fixture.store.edit(state => { state.model_registry = Object.fromEntries(Array.from({ length: MAX_MODELS }, (_, i) => {
    const item = prepareModel(model({ id: `limit-${i}` }));
    return [item.id, item.patch];
  })); });
  const before = stored();
  for (const [method, body] of [["POST", model()], ["PATCH", { id: "gpt-6.2-astra", name: "New Astra" }]]) {
    const res = await call(method, body, { cookie });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json.error.code, "model_limit_reached");
    assert.deepEqual(stored(), before);
  }
  const update = await call("PATCH", { id: "limit-0", name: "Updated at limit" }, { cookie });
  assert.equal(update.statusCode, 200);
  assert.equal(Object.keys(stored()).length, MAX_MODELS);
  assert.equal(validRegistry(stored()), true);
});

test("deleting a builtin at registry capacity cannot create an invalid oversized registry", async () => {
  const cookie = await login();
  const record = prepareModel(model()).patch;
  fixture.store.edit(state => { state.model_registry = Object.fromEntries(Array.from({ length: MAX_MODELS }, (_, i) => [`limit-${i}`, { ...record }])); });
  const before = stored();
  const res = await call("DELETE", { id: "gpt-6-astra" }, { cookie });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json.error.code, "model_limit_reached");
  assert.deepEqual(stored(), before);
  assert.equal(validRegistry(stored()), true);
});

test("model creation and update recheck admin authority in the committed snapshot", async () => {
  const cookie = await login();
  await create(cookie);
  for (const [method, body, invalidate, expected] of [
    ["POST", model({ id: "race-model" }), state => { state.users.klymorias.role = "user"; }, 403],
    ["PATCH", { id: "custom-model", name: "Race name" }, state => { state.users.klymorias.session_version++; }, 401],
  ]) {
    const before = stored();
    const auth = createAuth({ readState: fixture.store.readState, mutateState: callback => {
      fixture.store.edit(invalidate);
      return fixture.store.mutateState(callback);
    } });
    const res = response();
    await adminModelsApi.createHandler(auth)(request({ method, body, cookie }), res);
    assert.equal(res.statusCode, expected);
    assert.deepEqual(stored(), before);
    fixture.store.edit(state => { state.users.klymorias.role = "admin"; state.users.klymorias.session_version = 1; });
  }
});
