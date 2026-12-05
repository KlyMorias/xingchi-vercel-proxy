const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_MODEL, availableModels, resolveModel, modelCatalog, modelAccess, serviceInfo } = require("../lib/models");
const { codexCatalog } = require("../lib/codex-catalog");
const status = require("../api/status").createHandler({ isConfigured: () => true, readState: async () => ({}) });

test("Codex gets the same role-filtered enabled models and reviewed reasoning options", () => {
  const env = { XINGCHI_SOL_API_KEY: "private-sol", ADMIN_OMNIAI_API_KEY: "private-admin" };
  const access = { "gpt-6.2-sol": false };
  for (const isAdmin of [false, true]) {
    const catalog = modelCatalog(env, access, { isAdmin });
    const native = codexCatalog(catalog);
    assert.deepEqual(native.models.map(row => row.slug), catalog.data.map(row => row.id));
    assert.deepEqual(native.models.map(row => row.slug), isAdmin
      ? ["gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-astra"] : ["gpt-6.1-sol"]);
    assert.ok(native.models.every(row => row.visibility === "list" && row.supported_in_api));
    assert.ok(native.models.every(row => row.supported_reasoning_levels.some(level => level.effort === "ultra")));
    assert.doesNotMatch(JSON.stringify(native), /private-|xingchi|omniai|https?:|api_key/i);
  }
  assert.deepEqual(codexCatalog(modelCatalog({})), { models: [] });
});

test("legacy Xingchi Astra balance configuration does not disable or annotate the Omniai model", () => {
  const models = availableModels({ OMNIAI_API_KEY: "private-astra-credential", XINGCHI_ASTRA_API_KEY: "unused-legacy-key",
    XINGCHI_ASTRA_BALANCE_REQUIRED: "true" });
  assert.deepEqual(models[0], { id: "gpt-6-astra", name: "GPT 6 Astra" });
  assert.equal(JSON.stringify(models).includes("private-astra-credential"), false);
});

test("registry uses exact verified IDs, dedicated credentials and Sol-only legacy fallback", () => {
  const env = { XINGCHI_API_KEY: "legacy", XINGCHI_SOL_API_KEY: "sol", XINGCHI_ASTRA_API_KEY: "unused-astra" };
  assert.equal(DEFAULT_MODEL, "gpt-6.1-sol");
  assert.equal(resolveModel(undefined, env).apiKey, "sol");
  assert.equal(resolveModel("gpt-6-astra", env).apiKey, null);
  assert.equal(resolveModel("gpt-6.1-sol", { XINGCHI_API_KEY: "legacy" }).apiKey, "legacy");
  assert.equal(resolveModel("gpt-6-astra", { XINGCHI_API_KEY: "legacy" }).apiKey, null);
  assert.equal(resolveModel("gpt-6.1-astra", env), null);
  assert.equal(resolveModel("GPT-6-ASTRA", env), null);
  assert.equal(resolveModel("constructor", env), null);
  assert.deepEqual(availableModels(env), [{ id: "gpt-6.1-sol", name: "GPT 6.1 Sol" }]);
  assert.deepEqual(availableModels({ XINGCHI_SOL_API_KEY: "  ", XINGCHI_ASTRA_API_KEY: "unused-astra" }), []);
  assert.deepEqual(modelCatalog({}), { object: "list", data: [] });
});

test("Omniai models use the dedicated credential, fixed origin and bearer authentication", () => {
  const key = "private-omniai-provider-credential";
  const env = { OMNIAI_API_KEY: key };
  assert.deepEqual(availableModels(env), [
    { id: "gpt-6-astra", name: "GPT 6 Astra" },
    { id: "gpt-6.2-sol", name: "GPT 6.2 Sol" },
    { id: "gpt-6.2-astra", name: "GPT 6.2 Astra" },
  ]);
  assert.deepEqual(resolveModel("gpt-6.2-sol", env), {
    id: "gpt-6.2-sol", name: "GPT 6.2 Sol", apiKey: key, protocol: "responses", authMode: "authorization", origin: "https://sub.omniai.cc",
  });
  assert.equal(resolveModel("gpt-6.2-astra", env).origin, "https://sub.omniai.cc");
  assert.deepEqual(resolveModel("gpt-6-astra", env), {
    id: "gpt-6-astra", name: "GPT 6 Astra", apiKey: key, protocol: "responses", authMode: "authorization", origin: "https://sub.omniai.cc",
  });
  assert.equal(resolveModel("gpt-6.2-sol", { XINGCHI_SOL_API_KEY: "other" }).apiKey, null);
  assert.equal(JSON.stringify(availableModels(env)).includes(key), false);
});

test("all Omniai administrator credentials are isolated from user catalogs and never fall back", () => {
  const env = { OMNIAI_API_KEY: "regular-user-key", ADMIN_OMNIAI_API_KEY: "admin-only-key" };
  for (const id of ["gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]) {
    assert.equal(resolveModel(id, env).apiKey, "regular-user-key");
    assert.equal(resolveModel(id, env, { isAdmin: true }).apiKey, "admin-only-key");
    assert.equal(resolveModel(id, { OMNIAI_API_KEY: "regular-user-key" }, { isAdmin: true }).apiKey, null);
  }
  assert.deepEqual(availableModels(env).map(({ id }) => id), ["gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
  assert.deepEqual(availableModels({ ADMIN_OMNIAI_API_KEY: "admin-only-key" }), []);
  assert.equal(JSON.stringify(modelCatalog(env)).includes("admin-only-key"), false);
  assert.equal(JSON.stringify(modelAccess({}, env)).includes("admin-only-key"), false);
  assert.equal(JSON.stringify(serviceInfo({}, env)).includes("admin-only-key"), false);
});

test("service and status catalogs update from server configuration without exposing keys or environment names", async () => {
  const original = { ...process.env };
  try {
    delete process.env.XINGCHI_API_KEY;
    delete process.env.XINGCHI_SOL_API_KEY;
    delete process.env.XINGCHI_ASTRA_API_KEY;
    delete process.env.OMNIAI_API_KEY;
    delete process.env.HEXIDE_API_KEY;
    delete process.env.FUJCLOUD_API_KEY;
    assert.equal(serviceInfo().generation_available, false);
    assert.deepEqual(serviceInfo().models, []);
    process.env.XINGCHI_SOL_API_KEY = "server-sol-secret";
    process.env.OMNIAI_API_KEY = "server-astra-secret";
    const res = { statusCode: 0, headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(body) { this.body = body; } };
    await status({ method: "GET" }, res);
    assert.equal(res.statusCode, 200);
    const data = JSON.parse(res.body);
    assert.equal(data.model, "gpt-6.1-sol");
    assert.equal(data.generation_available, true);
    assert.deepEqual(data.models.map(({ id }) => id), ["gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
    assert.equal(data.provider_status, "configured");
    assert.equal(data.provider_status_scope, "configuration");
    assert.equal(data.image_generation_available, false, "image generation configuration is independent");
    assert.equal(data.image_editing_available, false);
    assert.doesNotMatch(res.body, /server-sol-secret|server-astra-secret|XINGCHI_/);
    delete process.env.XINGCHI_SOL_API_KEY;
    assert.deepEqual(serviceInfo().models.map(({ id }) => id), ["gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
  } finally { process.env = original; }
});

test("public image status uses only Hexide configuration and never claims an upstream edit probe", async () => {
  const original = { HEXIDE_API_KEY: process.env.HEXIDE_API_KEY, FUJCLOUD_API_KEY: process.env.FUJCLOUD_API_KEY, XINGCHI_SOL_API_KEY: process.env.XINGCHI_SOL_API_KEY };
  try {
    process.env.HEXIDE_API_KEY = "server-image-secret";
    process.env.FUJCLOUD_API_KEY = "unused-legacy-image-secret";
    process.env.XINGCHI_SOL_API_KEY = "server-text-secret";
    const res = { statusCode: 0, headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(body) { this.body = body; } };
    await status({ method: "GET" }, res);
    const data = JSON.parse(res.body);
    assert.equal(data.image_generation_available, true);
    assert.equal(data.image_editing_available, false);
    assert.equal(data.provider_status_scope, "configuration");
    assert.equal(data.provider_status, "configured");
    assert.doesNotMatch(res.body, /server-image-secret|server-text-secret|unused-legacy-image-secret|HEXIDE_API_KEY|FUJCLOUD_API_KEY|"provider_status":"available"/);
    delete process.env.HEXIDE_API_KEY;
    await status({ method: "GET" }, res);
    assert.equal(JSON.parse(res.body).image_generation_available, false, "the retired provider credential alone must not enable image generation");
    process.env.HEXIDE_API_KEY = "   ";
    await status({ method: "GET" }, res);
    assert.equal(JSON.parse(res.body).image_generation_available, false, "blank Hexide credentials do not enable image generation");
  } finally { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});
