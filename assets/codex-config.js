(function expose(root, factory) {
  const config = factory();
  if (typeof module === "object" && module.exports) module.exports = config;
  else root.KlyCodexConfig = config;
})(typeof window === "object" ? window : globalThis, function configure() {
  "use strict";
  const PLACEHOLDER = "YOUR_KLYAPI_API_KEY";
  const LARGE_PROFILE_MARKER = "# KLYAPI managed profile: klyapi-large";
  const STANDARD_BASE_URL = "https://klyapi.vercel.app/api/v1";
  const LARGE_REQUEST_BASE_URL = "https://klyapi-large-requests.onrender.com/api/v1";
  const MODELS = Object.freeze(["gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
  function build(key, model, { baseUrl, marker = "" } = {}) {
    // Only a personal gateway token may enter this generated local file.
    // Provider secrets and arbitrary strings can never become TOML content.
    const token = typeof key === "string" && /^kly_[A-Za-z0-9_-]{43}$/.test(key) ? key : PLACEHOLDER;
    const selectedModel = typeof model === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(model) ? model : MODELS[0];
    return [
      ...(marker ? [marker, ""] : []),
      'model_provider = "KlyAPI"',
      `model = "${selectedModel}"`,
      `review_model = "${selectedModel}"`,
      "model_auto_compact_token_limit = 64000",
      'web_search = "live"',
      "",
      "[model_providers.KlyAPI]",
      'name = "KlyAPI"',
      `base_url = "${baseUrl}"`,
      `model_catalog_url = "${STANDARD_BASE_URL}/codex/models"`,
      'wire_api = "responses"',
      "requires_openai_auth = false",
      `experimental_bearer_token = "${token}"`,
      "supports_websockets = false",
      "stream_idle_timeout_ms = 300000",
      "",
      "[mcp_servers.KlyAPIImages]",
      'url = "https://klyapi.vercel.app/mcp/images"',
      `http_headers = { Authorization = "Bearer ${token}" }`,
      "enabled = true",
      "startup_timeout_sec = 30",
      "tool_timeout_sec = 300",
      "enabled_tools = [\"generate_image\"]",
      "",
      "[features]",
      "api_key_model_discovery = true",
      "image_generation = true",
      "goals = true",
      "enable_request_compression = false",
      "",
    ].join("\n");
  }
  function buildConfig(key, model) {
    return build(key, model, { baseUrl: STANDARD_BASE_URL });
  }
  function buildLargeProfileConfig(key, model) {
    return build(key, model, { baseUrl: LARGE_REQUEST_BASE_URL, marker: LARGE_PROFILE_MARKER });
  }
  return Object.freeze({ buildConfig, buildLargeProfileConfig, LARGE_PROFILE_MARKER, LARGE_REQUEST_BASE_URL, PLACEHOLDER, MODELS });
});
