const test = require("node:test");
const assert = require("node:assert/strict");
const { MAX_MODELS, validId, normalizeBaseUrl, prepareModel, validRegistry, decryptKey } = require("../lib/model-registry");

const env = { KEY_HASH_SECRET: "registry-test-secret-".repeat(4) };
const model = (extra = {}) => ({ id: "custom-model", name: "Custom Model", base_url: "https://provider.vendor.com/v1",
  upstream_model: "upstream-model", ...extra });
const prepare = (extra = {}, options = {}) => prepareModel(model(extra), { env, ...options });

test("registry model IDs have bounded safe names and reject reserved object keys", () => {
  for (const value of ["a", "A.b_c-1", "a".repeat(100), "gpt-6.2-astra"]) assert.equal(validId(value), true, value);
  for (const value of [undefined, null, 123, "", "a".repeat(101), "-model", " model", "model/name", "model:name",
    "__proto__", "constructor", "CONSTRUCTOR", "prototype", "default", "DEFAULT", "m\nodel", "mödél"]) {
    assert.equal(validId(value), false, String(value));
  }
});

test("provider base URLs normalize HTTPS public DNS endpoints", () => {
  for (const [input, expected] of [
    ["https://API.vendor.com", "https://api.vendor.com/v1"],
    ["https://api.vendor.com/", "https://api.vendor.com/v1"],
    ["https://api.vendor.com/v1/", "https://api.vendor.com/v1"],
    ["https://api.vendor.com/v1/responses/", "https://api.vendor.com/v1"],
    ["https://api.vendor.com/custom/v2", "https://api.vendor.com/custom/v2"],
  ]) assert.equal(normalizeBaseUrl(input), expected);
});

test("provider base URLs reject local destinations, IP literals and unsafe URL components", () => {
  for (const value of [null, 123, "", "https://api.vendor.com/" + "a".repeat(513), "http://api.vendor.com/v1",
    "file:///tmp/provider", "https://localhost/v1", "https://a.localhost/v1", "https://api.local/v1",
    "https://api.internal/v1", "https://api.test/v1", "https://api.invalid/v1", "https://api.example/v1",
    "https://api.onion/v1", "https://api.arpa/v1", "https://singlelabel/v1", "https://api.vendor.com./v1",
    "https://127.0.0.1/v1", "https://2130706433/v1", "https://0x7f000001/v1", "https://[::1]/v1",
    "https://192.0.2.10/v1", "https://user:password@api.vendor.com/v1", "https://api.vendor.com:8443/v1",
    "https://api.vendor.com/v1?key=secret", "https://api.vendor.com/v1#fragment", "https://api.vendor.com/v1//responses",
    "https://api.vendor.com/v1/%72esponses", "https://api.vendor.com\\v1", " https://api.vendor.com/v1",
    "https://bad_host.vendor.com/v1", `https://${"a".repeat(64)}.vendor.com/v1`]) {
    assert.throws(() => normalizeBaseUrl(value), { status: 400, code: "invalid_base_url" }, String(value));
  }
});

test("new models receive defaults and normalized metadata without storing API field names", () => {
  const { id, patch } = prepare({ name: "  Display name  ", upstream_model: " upstream-id ", base_url: "https://api.vendor.com/responses" });
  assert.equal(id, "custom-model");
  assert.deepEqual(patch, { name: "Display name", upstream_model: "upstream-id", base_url: "https://api.vendor.com/v1",
    auth_mode: "authorization", context_window: 128000, image_input: false, reasoning_efforts: ["low", "medium", "high"],
    admin_key: null, user_key: null });
  const configured = prepare({ auth_mode: "x-api-key", context_window: 10000000, image_input: true,
    reasoning_efforts: ["ultra", "low", "none"] }).patch;
  assert.equal(configured.auth_mode, "x-api-key");
  assert.equal(configured.context_window, 10000000);
  assert.equal(configured.image_input, true);
  assert.deepEqual(configured.reasoning_efforts, ["none", "low", "ultra"]);
  assert.equal(prepare({ context_window: 1024 }).patch.context_window, 1024);
  assert.equal(prepare({ name: "n".repeat(120), upstream_model: "m".repeat(200) }).patch.name.length, 120);
});

test("model metadata validates field types, ranges and unknown properties", () => {
  for (const [fields, code] of [
    [{ id: "constructor" }, "invalid_model"], [{ name: " " }, "invalid_model"], [{ name: "n".repeat(121) }, "invalid_model"],
    [{ name: "bad\nname" }, "invalid_model"], [{ upstream_model: "m".repeat(201) }, "invalid_model"],
    [{ upstream_model: false }, "invalid_model"], [{ auth_mode: "bearer" }, "invalid_auth_mode"],
    [{ context_window: 1023 }, "invalid_context_window"], [{ context_window: 10000001 }, "invalid_context_window"],
    [{ context_window: 2048.5 }, "invalid_context_window"], [{ context_window: "128000" }, "invalid_context_window"],
    [{ image_input: "true" }, "invalid_image_input"], [{ reasoning_efforts: "high" }, "invalid_reasoning_efforts"],
    [{ reasoning_efforts: ["high", "high"] }, "invalid_reasoning_efforts"], [{ reasoning_efforts: ["default"] }, "invalid_reasoning_efforts"],
    [{ reasoning_efforts: Array(9).fill("low") }, "invalid_reasoning_efforts"], [{ enabled: false }, "unsupported_field"],
    [{ admin_key: "plaintext" }, "unsupported_field"], [{ deleted: true }, "unsupported_field"],
  ]) assert.throws(() => prepare(fields), { status: 400, code }, JSON.stringify(fields));
});

test("provider keys encrypt randomly and bind decryption to model, role and deployment secret", () => {
  const first = prepare({ admin_api_key: "  owner-provider-secret  ", user_api_key: "user-provider-secret" }).patch;
  const second = prepare({ admin_api_key: "owner-provider-secret" }).patch;
  assert.match(first.admin_key, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.notEqual(first.admin_key, second.admin_key);
  assert.equal(JSON.stringify(first).includes("provider-secret"), false);
  assert.equal(decryptKey(first.admin_key, "custom-model", "admin", env), "owner-provider-secret");
  assert.equal(decryptKey(first.user_key, "custom-model", "user", env), "user-provider-secret");
  assert.equal(decryptKey(null, "custom-model", "user", env), null);
  const tampered = first.admin_key.split(".");
  tampered[3] = (tampered[3][0] === "A" ? "B" : "A") + tampered[3].slice(1);
  for (const [value, id, role, secret] of [
    [first.admin_key, "other-model", "admin", env], [first.admin_key, "custom-model", "user", env],
    [first.admin_key, "custom-model", "admin", { KEY_HASH_SECRET: "different-secret".repeat(4) }],
    [tampered.join("."), "custom-model", "admin", env], ["plaintext", "custom-model", "admin", env],
    [first.admin_key, "custom-model", "admin", {}],
  ]) assert.throws(() => decryptKey(value, id, role, secret), { status: 503, code: "storage_unavailable" });
  assert.throws(() => prepare({ admin_api_key: "secret" }, { env: {} }), { status: 503, code: "storage_unavailable" });
});

test("dedicated provider secret works independently and survives login secret changes", () => {
  const dedicated = { MODEL_PROVIDER_KEY_SECRET: "dedicated-provider-secret-".repeat(4) };
  const stored = prepare({ admin_api_key: "owner-provider-secret" }, { env: dedicated }).patch.admin_key;
  assert.equal(decryptKey(stored, "custom-model", "admin", dedicated), "owner-provider-secret");
  assert.equal(decryptKey(stored, "custom-model", "admin", {
    ...dedicated, KEY_HASH_SECRET: "different-login-secret-".repeat(4),
  }), "owner-provider-secret");
  const withBoth = prepare({ user_api_key: "user-provider-secret" }, { env: {
    ...dedicated, KEY_HASH_SECRET: "old-login-secret-".repeat(4),
  } }).patch.user_key;
  assert.equal(decryptKey(withBoth, "custom-model", "user", dedicated), "user-provider-secret");
  assert.throws(() => decryptKey(withBoth, "custom-model", "user", env), {
    status: 503, code: "storage_unavailable",
  });
  assert.throws(() => prepare({ admin_api_key: "secret" }, { env: {
    ...env, MODEL_PROVIDER_KEY_SECRET: "too-short",
  } }), { status: 503, code: "storage_unavailable" });
});

test("partial key updates preserve blanks, support explicit clearing and enforce key limits", () => {
  const partial = (fields) => prepareModel({ id: "custom-model", ...fields }, { partial: true, env });
  assert.deepEqual(partial({ name: "Renamed", admin_api_key: "  ", user_api_key: "" }).patch, { name: "Renamed" });
  assert.deepEqual(partial({ clear_admin_key: true, clear_user_key: true }).patch, { admin_key: null, user_key: null });
  assert.equal(decryptKey(prepare({ admin_api_key: "a".repeat(4096) }).patch.admin_key, "custom-model", "admin", env).length, 4096);
  for (const fields of [{ admin_api_key: "a".repeat(4097) }, { admin_api_key: "bad\nkey" }, { user_api_key: "ö" },
    { user_api_key: 123 }, { clear_admin_key: "true" }, { clear_user_key: null }, { clear_admin_key: true, admin_api_key: "secret" }]) {
    assert.throws(() => partial(fields), { status: 400, code: "invalid_api_key" });
  }
  for (const fields of [{}, { admin_api_key: " " }, { clear_admin_key: false }]) {
    assert.throws(() => partial(fields), { status: 400, code: "empty_update" });
  }
});

test("persisted registries accept only valid bounded records and isolated tombstones", () => {
  const record = prepare({ admin_api_key: "owner-secret", user_api_key: "user-secret" }).patch;
  assert.equal(validRegistry({}), true);
  assert.equal(validRegistry({ "custom-model": record, "gpt-6-astra": { deleted: true } }), true);
  const full = Object.fromEntries(Array.from({ length: MAX_MODELS }, (_, i) => [`model-${i}`, { ...record }]));
  assert.equal(validRegistry(full), true);
  assert.equal(validRegistry({ ...full, extra: record }), false);
  for (const registry of [null, [], { "custom-model": null }, { "custom-model": [] },
    { "custom-model": { ...record, admin_key: "owner-secret" } }, { "custom-model": { ...record, user_key: "v1.invalid" } },
    { "custom-model": { ...record, extra: true } }, { "custom-model": { ...record, base_url: "https://localhost" } },
    { "custom-model": { ...record, name: undefined } }, { "custom-model": { deleted: true, name: "hidden" } },
    { constructor: record }, { "custom-model": { deleted: false } }]) assert.equal(validRegistry(registry), false);
});
