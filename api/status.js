const stateStore = require("../lib/state-store");
const { availableModels, serviceInfo } = require("../lib/models");
const { errorResponse } = require("../lib/http");

function createHandler(storage = stateStore) {
  return async function status(req, res) {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("cache-control", "no-store");
    res.setHeader("content-type", "application/json; charset=utf-8");
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.setHeader("allow", "GET, HEAD");
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }
    try {
      const state = storage.isConfigured() ? await storage.readState() : {};
      const options = { registry: state.model_registry };
      const service = serviceInfo(state.model_access, process.env, options);
      res.statusCode = 200;
      res.end(req.method === "HEAD" ? undefined : JSON.stringify({
        name: "KlyAPI", key_page: "/key", base_url: "https://klyapi.vercel.app/api/v1",
        ...service, authentication: "Bearer API_KEY",
        // Provider configuration and enabled model access reflect separate settings.
        provider_status_scope: "configuration",
        image_generation_available: Boolean(process.env.HEXIDE_API_KEY?.trim()),
        image_editing_available: false,
        provider_status: availableModels(process.env, undefined, options).length ? "configured" : "unconfigured",
        endpoints: ["/api/v1/models", "/api/v1/codex/models", "/api/v1/responses", "/api/v1/chat/completions", "/api/v1/messages", "/api/v1/images/generations"],
      }));
    } catch (cause) {
      if (req.method === "HEAD") {
        res.statusCode = 503;
        res.end();
      } else errorResponse(res, cause);
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
