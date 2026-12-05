const test = require("node:test");
const assert = require("node:assert/strict");
const { createHandler } = require("../api/status");
const { prepareModel } = require("../lib/model-registry");

const providerFields = ["XINGCHI_API_KEY", "XINGCHI_SOL_API_KEY", "XINGCHI_ASTRA_API_KEY", "OMNIAI_API_KEY", "ADMIN_OMNIAI_API_KEY", "KEY_HASH_SECRET"];
function isolatedProviders(t) {
  const original = Object.fromEntries(providerFields.map((field) => [field, process.env[field]]));
  for (const field of providerFields) delete process.env[field];
  process.env.KEY_HASH_SECRET = "registry-status-test-encryption-secret";
  t.after(() => {
    for (const [field, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[field]; else process.env[field] = value;
    }
  });
}
function model(id, keys = {}) {
  return prepareModel({ id, name: `Model ${id}`, base_url: "https://models.provider.net/v1", upstream_model: "private-upstream-id",
    context_window: 64000, image_input: true, reasoning_efforts: ["low", "high"], ...keys }).patch;
}
function response() {
  return { statusCode: 0, headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(body) { this.body = body; } };
}

test("public status reads registry once and exposes only enabled user model metadata", async (t) => {
  isolatedProviders(t);
  let reads = 0;
  const state = {
    model_registry: {
      "custom-user": model("custom-user", { user_api_key: "private-user-provider-key", admin_api_key: "private-owner-provider-key" }),
      "custom-owner": model("custom-owner", { admin_api_key: "private-owner-only-key" }),
      "custom-disabled": model("custom-disabled", { user_api_key: "private-disabled-key" }),
      "custom-deleted": { deleted: true },
      "gpt-6.1-sol": { deleted: true },
    },
    model_access: { "custom-disabled": false },
  };
  const status = createHandler({ isConfigured: () => true, readState: async () => { reads++; return state; } });
  const res = response();
  await status({ method: "GET" }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(reads, 1);
  const data = JSON.parse(res.body);
  assert.deepEqual(data.models, [{ id: "custom-user", name: "Model custom-user", context_window: 64000, image_input: true, reasoning_efforts: ["low", "high"] }]);
  assert.equal(data.generation_available, true);
  assert.equal(data.provider_status, "configured");
  assert.equal(data.provider_status_scope, "configuration");
  assert.doesNotMatch(res.body, /private-|provider\.net|admin_key|user_key|admin_api_key|user_api_key|KEY_HASH_SECRET|upstream_model/);
  assert.ok(!res.body.includes(state.model_registry["custom-user"].user_key));
  assert.ok(!res.body.includes(state.model_registry["custom-user"].admin_key));
});

test("public status distinguishes disabled configuration from owner-only configuration", async (t) => {
  isolatedProviders(t);
  for (const [keys, expected] of [[{ user_api_key: "private-user-key" }, "configured"], [{ admin_api_key: "private-owner-key" }, "unconfigured"]]) {
    const state = { model_registry: { "custom-chat": model("custom-chat", keys) }, model_access: { "custom-chat": false } };
    const status = createHandler({ isConfigured: () => true, readState: async () => state });
    const res = response();
    await status({ method: "GET" }, res);
    assert.equal(res.statusCode, 200);
    const data = JSON.parse(res.body);
    assert.deepEqual(data.models, []);
    assert.equal(data.generation_available, false);
    assert.equal(data.provider_status, expected);
  }
});

test("unconfigured registry storage is not read for public status", async (t) => {
  isolatedProviders(t);
  let reads = 0;
  const status = createHandler({ isConfigured: () => false, readState: async () => { reads++; throw new Error("Unexpected storage read"); } });
  const res = response();
  await status({ method: "GET" }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(reads, 0);
  assert.deepEqual(JSON.parse(res.body).models, []);
  assert.equal(JSON.parse(res.body).provider_status, "unconfigured");
});
