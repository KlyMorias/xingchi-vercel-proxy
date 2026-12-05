const test = require("node:test");
const assert = require("node:assert/strict");
const { codexCatalog } = require("../lib/codex-catalog");

const effortNames = model => model.supported_reasoning_levels.map(level => level.effort);

test("custom authorized models appear with conservative Codex metadata", () => {
  const { models } = codexCatalog({ data: [{ id: "custom-model" }] });
  assert.equal(models.length, 1);
  const model = models[0];
  assert.equal(model.slug, "custom-model");
  assert.equal(model.display_name, "custom-model");
  assert.equal(model.description, "custom-model on KlyAPI");
  assert.equal(model.context_window, 128000);
  assert.equal(model.max_context_window, 128000);
  assert.deepEqual(model.input_modalities, ["text"]);
  assert.deepEqual(effortNames(model), ["low", "medium", "high"]);
  assert.equal(model.default_reasoning_level, "medium");
  assert.equal(model.multi_agent_reasoning_effort, "medium");
  assert.equal(model.supports_search_tool, false);
  assert.equal(model.supports_image_detail_original, false);
  assert.deepEqual(model.experimental_supported_tools, []);
});

test("configured custom metadata is reflected without exposing provider configuration", () => {
  const { models: [model] } = codexCatalog({ data: [{
    id: "custom-vision", name: "Custom Vision", context_window: 256000,
    image_input: true, reasoning_efforts: ["high", "xhigh", "high", "invalid"],
    apiKey: "private-provider-key", base_url: "https://private-provider.invalid/v1",
    owner_api_key: "private-owner-key", user_api_key: "private-user-key",
  }] });
  assert.equal(model.display_name, "Custom Vision");
  assert.equal(model.context_window, 256000);
  assert.equal(model.max_context_window, 256000);
  assert.deepEqual(model.input_modalities, ["text", "image"]);
  assert.deepEqual(effortNames(model), ["high", "xhigh"]);
  assert.equal(model.default_reasoning_level, "high");
  assert.equal(model.multi_agent_reasoning_effort, "xhigh");
  assert.equal(model.supports_search_tool, false);
  assert.doesNotMatch(JSON.stringify(model), /private-|apiKey|base_url|api_key/);
});

test("built-in defaults retain reviewed Codex metadata", () => {
  const { models } = codexCatalog({ data: [
    { id: "gpt-6.1-sol" }, { id: "gpt-6-astra" },
    { id: "gpt-6.2-sol" }, { id: "gpt-6.2-astra" },
  ] });
  assert.deepEqual(models.map(model => [model.display_name, model.default_reasoning_level,
    model.context_window, model.max_context_window, model.input_modalities, model.multi_agent_reasoning_effort]), [
    ["GPT 6.1 Sol", "low", 500000, 872000, ["text", "image"], "xhigh"],
    ["GPT 6 Astra", "medium", 1050000, 1050000, ["text", "image"], "xhigh"],
    ["GPT 6.2 Sol", "ultra", 272000, 272000, ["text"], "max"],
    ["GPT 6.2 Astra", "ultra", 272000, 272000, ["text"], "max"],
  ]);
  assert.deepEqual(effortNames(models[0]), ["low", "medium", "high", "xhigh", "max", "ultra"]);
  assert.deepEqual(effortNames(models[2]), ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
});

test("built-in metadata supports explicit overrides and supported reasoning defaults", () => {
  const { models: [model] } = codexCatalog({ data: [{
    id: "gpt-6.1-sol", name: "Renamed Sol", context_window: 64000,
    image_input: false, reasoning_efforts: ["medium", "high"],
  }] });
  assert.equal(model.display_name, "Renamed Sol");
  assert.equal(model.context_window, 64000);
  assert.equal(model.max_context_window, 64000);
  assert.deepEqual(model.input_modalities, ["text"]);
  assert.deepEqual(effortNames(model), ["medium", "high"]);
  assert.equal(model.default_reasoning_level, "medium");
  assert.equal(model.multi_agent_reasoning_effort, "medium");
  assert.equal(model.supports_image_detail_original, false);
});

test("invalid optional metadata falls back safely and only supplied models are returned", () => {
  const { models } = codexCatalog({ data: [{
    id: "custom-model", name: "   ", context_window: -1,
    image_input: "true", reasoning_efforts: ["invalid", "__proto__"],
  }] });
  assert.deepEqual(models.map(model => model.slug), ["custom-model"]);
  assert.equal(models[0].display_name, "custom-model");
  assert.equal(models[0].context_window, 128000);
  assert.deepEqual(models[0].input_modalities, ["text"]);
  assert.deepEqual(effortNames(models[0]), ["low", "medium", "high"]);
  assert.deepEqual(codexCatalog({ data: [] }), { models: [] });
});
