const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { buildConfig, buildLargeProfileConfig, LARGE_PROFILE_MARKER, LARGE_REQUEST_BASE_URL, PLACEHOLDER } = require("../assets/codex-config");

test("Codex config contains the fixed Responses provider and requested supported feature flags", () => {
  const config = buildConfig();
  assert.match(config, /^model_provider = "KlyAPI"\nmodel = "gpt-6\.1-sol"\nreview_model = "gpt-6\.1-sol"\nmodel_auto_compact_token_limit = 64000\nweb_search = "live"/);
  assert.match(config, /\[model_providers\.KlyAPI\][\s\S]*base_url = "https:\/\/klyapi\.vercel\.app\/api\/v1"/);
  assert.ok(config.includes('model_catalog_url = "https://klyapi.vercel.app/api/v1/codex/models"'));
  assert.match(config, /wire_api = "responses"\nrequires_openai_auth = false/);
  assert.match(config, /supports_websockets = false\nstream_idle_timeout_ms = 300000/);
  assert.match(config, /\[features\]\napi_key_model_discovery = true\nimage_generation = true\ngoals = true\nenable_request_compression = false\n$/);
  assert.match(config, /\[mcp_servers\.KlyAPIImages\]\nurl = "https:\/\/klyapi\.vercel\.app\/mcp\/images"\nhttp_headers = \{ Authorization = "Bearer YOUR_KLYAPI_API_KEY" \}\nenabled = true\nstartup_timeout_sec = 30\ntool_timeout_sec = 300\nenabled_tools = \["generate_image"\]/);
  for (const unsupported of ["model_catalog_json", "disable_response_storage", "x-openai-actor-authorization"]) {
    assert.equal(config.includes(unsupported), false);
  }
  assert.equal(config.includes(`experimental_bearer_token = "${PLACEHOLDER}"`), true);
});

test("generated files accept a personal key but reject provider secrets and TOML injection", () => {
  const personalKey = "kly_" + "A".repeat(42) + "_";
  assert.equal(buildConfig(personalKey).includes(`experimental_bearer_token = "${personalKey}"`), true);
  for (const invalid of [undefined, null, "", "kly_short", "sk-provider-secret", personalKey + "\n[malicious]", '\"\nbase_url="https://other.example"']) {
    const config = buildConfig(invalid);
    assert.equal(config.includes(`experimental_bearer_token = "${PLACEHOLDER}"`), true);
    if (typeof invalid === "string" && invalid.length > 0) assert.equal(config.includes(invalid), false);
  }
});

test("model selection accepts registry identifiers and rejects TOML injection", () => {
  for (const builder of [buildConfig, buildLargeProfileConfig]) {
    for (const model of ["gpt-6-astra", "custom-model.v2", "a".repeat(100)]) {
      const config = builder(undefined, model);
      assert.ok(config.includes(`\nmodel = "${model}"\nreview_model = "${model}"\n`));
    }
  }
  for (const model of [undefined, null, "", "a".repeat(101), "-invalid", "model/name", 'gpt-6-astra"\nbase_url="https://other.example']) {
    const config = buildConfig(undefined, model);
    assert.match(config, /\nmodel = "gpt-6\.1-sol"\nreview_model = "gpt-6\.1-sol"\n/);
    assert.equal(config.includes("https://other.example"), false);
  }
});

test("large Codex profile uses Render for generation and Vercel for its catalog and image MCP", () => {
  const token = "kly_" + "C".repeat(43);
  const config = buildLargeProfileConfig(token, "gpt-6-astra");
  assert.ok(config.startsWith(`${LARGE_PROFILE_MARKER}\n`));
  assert.ok(config.includes(`base_url = "${LARGE_REQUEST_BASE_URL}"`));
  assert.ok(config.includes('model_catalog_url = "https://klyapi.vercel.app/api/v1/codex/models"'));
  assert.ok(config.includes('url = "https://klyapi.vercel.app/mcp/images"'));
  assert.ok(config.includes(`experimental_bearer_token = "${token}"`));
  assert.ok(config.includes(`http_headers = { Authorization = "Bearer ${token}" }`));
  assert.ok(config.includes('model = "gpt-6-astra"'));
  for (const invalid of [undefined, "sk-provider", `${token}\n[malicious]`]) {
    const safe = buildLargeProfileConfig(invalid);
    assert.ok(safe.includes(`experimental_bearer_token = "${PLACEHOLDER}"`));
    assert.equal(safe.includes("[malicious]"), false);
  }
});

test("default and personal-key config files parse as TOML without duplicate tables", (context) => {
  const probe = spawnSync("python", ["-c", "import tomllib"], { encoding: "utf8", windowsHide: true });
  if (probe.error || probe.status !== 0) {
    context.skip("Python tomllib is not installed in this environment");
    return;
  }
  for (const [builder, baseUrl] of [[buildConfig, "https://klyapi.vercel.app/api/v1"], [buildLargeProfileConfig, LARGE_REQUEST_BASE_URL]]) {
    for (const key of [undefined, "kly_" + "b".repeat(43)]) {
      const parsed = spawnSync("python", ["-c", "import sys,tomllib,json; print(json.dumps(tomllib.loads(sys.stdin.read())))"],
        { input: builder(key), encoding: "utf8", windowsHide: true });
      assert.equal(parsed.status, 0, parsed.stderr);
      const config = JSON.parse(parsed.stdout);
      assert.equal(config.model, "gpt-6.1-sol");
      assert.equal(config.model_provider, "KlyAPI");
      assert.equal(config.model_providers.KlyAPI.wire_api, "responses");
      assert.equal(config.model_providers.KlyAPI.base_url, baseUrl);
      assert.equal(config.model_providers.KlyAPI.model_catalog_url, "https://klyapi.vercel.app/api/v1/codex/models");
      assert.equal(config.model_providers.KlyAPI.requires_openai_auth, false);
      assert.equal(config.model_providers.KlyAPI.experimental_bearer_token, key || PLACEHOLDER);
      assert.equal(config.model_auto_compact_token_limit, 64000);
      assert.deepEqual(config.features, { api_key_model_discovery: true, image_generation: true, goals: true, enable_request_compression: false });
      assert.equal(config.mcp_servers.KlyAPIImages.enabled, true);
      assert.deepEqual(config.mcp_servers.KlyAPIImages.enabled_tools, ["generate_image"]);
      assert.equal(config.mcp_servers.KlyAPIImages.http_headers.Authorization, `Bearer ${key || PLACEHOLDER}`);
    }
  }
});
