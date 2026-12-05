const keyStore = require("../lib/key-store");
const { chatRequestToResponses, chatCompletionFromResponse, createChatStream } = require("../lib/openai-compat");
const { messagesRequestToResponses, messageFromResponse, createMessagesStream } = require("../lib/anthropic-compat");
const { collectResponse, streamResponse } = require("../lib/responses-transport");
const { publicResponse, createResponsesStream } = require("../lib/public-responses");
const { startKeepalive } = require("../lib/client-keepalive");
const { DEFAULT_MODEL, resolveModel, modelConfiguredByRole } = require("../lib/models");
const { validId } = require("../lib/model-registry");
const { codexCatalog } = require("../lib/codex-catalog");
const { readJsonBody } = require("../lib/request-body");
const { estimatedTokens, actualTokens } = require("../lib/token-usage");
const { prepareConversationHistory } = require("../lib/conversation-history");
const { normalizeInputImages } = require("../lib/input-images");
const { normalizeProviderError } = require("../lib/provider-errors");

const UPSTREAM_ORIGIN = "https://api.xingchiapi.com";
const ALLOWED_ROUTES = new Set([
  "GET v1/models",
  "GET v1/codex/models",
  "POST v1/messages",
  "POST v1/chat/completions",
  "POST v1/responses",
]);

function sendJson(res, status, message, code) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify({ error: code ? { code, message } : message }));
}

function diagnostics(phase, fields = {}) {
  console.warn(JSON.stringify({ scope: "proxy", phase, ...fields }));
}

function requestCredentials(req) {
  const authorization = req.headers.authorization;
  const bearer = typeof authorization === "string"
    ? authorization.match(/^Bearer\s+(.+)$/i)?.[1]
    : undefined;
  return [bearer, req.headers["x-api-key"], req.headers["x-proxy-key"]]
    .filter((value) => typeof value === "string");
}

function enforceOutputLimit(payload, path) {
  const configuredMax = process.env.MAX_OUTPUT_TOKENS?.trim();
  const configuredDefault = process.env.DEFAULT_OUTPUT_TOKENS?.trim();
  const outputLimit = configuredMax ? Number(configuredMax) : null;
  const defaultLimit = configuredDefault ? Number(configuredDefault) : 2048;
  if (!Number.isSafeInteger(defaultLimit) || defaultLimit < 1 ||
      (outputLimit !== null && (!Number.isSafeInteger(outputLimit) || outputLimit < 1))) {
    const error = new Error("Proxy output token configuration is invalid");
    error.statusCode = 503;
    throw error;
  }
  const bounded = { ...payload };
  const fields = path === "v1/messages"
    ? ["max_tokens"]
    : path === "v1/responses"
      ? ["max_output_tokens"]
      : ["max_completion_tokens", "max_tokens"];

  if (fields.every((field) => bounded[field] === undefined)) {
    bounded[fields[0]] = outputLimit === null ? defaultLimit : Math.min(defaultLimit, outputLimit);
  }
  for (const field of fields) {
    if (bounded[field] === undefined) continue;
    if (!Number.isSafeInteger(bounded[field]) || bounded[field] < 1) {
      const error = new Error(`${field} must be a positive integer`);
      error.statusCode = 400;
      throw error;
    }
    if (outputLimit !== null && bounded[field] > outputLimit) {
      const error = new Error(`Requested output exceeds the ${outputLimit}-token proxy limit`);
      error.statusCode = 400;
      throw error;
    }
  }

  return bounded;
}

function upstreamHeaders(req, apiKey, authMode) {
  const headers = new Headers({
    "content-type": "application/json",
    "accept-encoding": "identity",
    "user-agent": "codex_cli_rs/0.77.0 (KlyAPI Responses compatibility gateway)",
    "originator": "codex_cli_rs",
  });

  for (const name of ["accept", "anthropic-version", "anthropic-beta", "openai-beta"]) {
    const value = req.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }

  if (authMode === "x-api-key") {
    headers.set("x-api-key", apiKey);
  } else {
    headers.set("authorization", `Bearer ${apiKey}`);
  }
  return headers;
}

function createHandler(store = keyStore, { keepaliveIntervalMs = 8000, bodyLimits } = {}) {
return async function handler(req, res) {
  const requestStartedAt = new Date().toISOString();
  const requestClock = performance.now();
  const activityDetails = (status, fields = {}) => ({ activity: { status,
    completed_at: new Date().toISOString(), latency_ms: Math.max(0, Math.round(performance.now() - requestClock)), ...fields } });
  const timings = [];
  const timing = (name, start) => {
    timings.push(`${name};dur=${Math.max(0, performance.now() - start).toFixed(1)}`);
    if (!res.headersSent) res.setHeader("server-timing", timings.join(", "));
  };
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  res.setHeader("access-control-allow-headers", "authorization, content-type, content-encoding, x-api-key, x-proxy-key, anthropic-version, anthropic-beta, openai-beta, anthropic-dangerous-direct-browser-access");
  res.setHeader("access-control-expose-headers", "retry-after, x-klyapi-error-source, x-klyapi-history, x-klyapi-images, server-timing");
  res.setHeader("x-content-type-options", "nosniff");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("allow", "GET, POST, OPTIONS");
    res.end();
    return;
  }

  const pathParts = req.query?.path;
  const path = Array.isArray(pathParts) ? pathParts.join("/")
    : typeof pathParts === "string" ? pathParts : "";
  const route = `${req.method} ${path}`;
  if (!ALLOWED_ROUTES.has(route)) {
    res.setHeader("allow", "GET, POST, OPTIONS");
    sendJson(res, 404, "Route not supported");
    return;
  }

  const credentials = requestCredentials(req);
  const personalToken = credentials.find((value) => /^kly_[A-Za-z0-9_-]{43}$/.test(value));
  if (!personalToken) {
    sendJson(res, 401, "Unauthorized");
    return;
  }
  if (!store.isConfigured()) {
    sendJson(res, 503, "Key service is not configured");
    return;
  }

  const authMode = process.env.UPSTREAM_AUTH_MODE || "authorization";

  let body;
  let upstreamPayload;
  let tokenBudget;
  let clientPayload;
  let clientStream = false;
  let selectedModel;
  const format = path === "v1/messages" ? "messages" : path === "v1/chat/completions" ? "chat" : "responses";
  if (req.method === "POST") {
    const contentType = req.headers["content-type"] || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      sendJson(res, 415, "Content-Type must be application/json");
      return;
    }
    try {
      const payload = await readJsonBody(req, bodyLimits);
      // The memory-bounded standalone gateway can collect the now-unreachable
      // decoded buffers before serializing another large upstream request.
      if (typeof bodyLimits?.afterRead === "function") bodyLimits.afterRead(req);
      const modelId = payload.model === undefined ? DEFAULT_MODEL : payload.model;
      if (!validId(modelId)) {
        sendJson(res, 400, "Requested model is not available");
        return;
      }
      // Stored models and credentials are resolved atomically with admission.
      // The static hint preserves compatibility for stores without that feature.
      selectedModel = resolveModel(modelId) || { id: modelId, apiKey: null };
      if (payload.n !== undefined && payload.n !== 1) {
        sendJson(res, 400, "Only one output per request is supported");
        return;
      }
      if (payload.stream !== undefined && typeof payload.stream !== "boolean") {
        sendJson(res, 400, "stream must be a boolean");
        return;
      }
      clientStream = payload.stream === true;
      clientPayload = enforceOutputLimit({ ...payload, model: selectedModel.id }, path);
      if (format === "chat") upstreamPayload = chatRequestToResponses(clientPayload);
      else if (format === "messages") upstreamPayload = messagesRequestToResponses(clientPayload);
      else {
        if (typeof clientPayload.input !== "string" && !Array.isArray(clientPayload.input)) {
          sendJson(res, 400, "input must be text or an array of Responses items");
          return;
        }
        upstreamPayload = { ...clientPayload };
        if (typeof upstreamPayload.input === "string") {
          upstreamPayload.input = [{ role: "user", content: [{ type: "input_text", text: upstreamPayload.input }] }];
        }
      }
      // The provider also counts historical tool calls toward its 100-turn cap.
      // Pack only safe, completed old records as untrusted JSON data. This is
      // lossless history folding, not an additional model/summary request.
      const history = prepareConversationHistory(upstreamPayload);
      upstreamPayload = history.payload;
      if (history.folded) res.setHeader("x-klyapi-history", "folded");
      body = JSON.stringify({ ...upstreamPayload, instructions: upstreamPayload.instructions || "You are a helpful assistant.", stream: true, store: false });
      tokenBudget = estimatedTokens(body, upstreamPayload.max_output_tokens);
    } catch (error) {
      sendJson(res, error.statusCode || 400, error.message);
      return;
    }
  }

  let reservation;
  let catalog;
  const quotaStart = performance.now();
  {
    try {
      const ip = String(req.headers["x-vercel-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
      const access = await store.reserve(personalToken, { ip, consumeDaily: req.method === "POST", estimatedTokens: tokenBudget,
        request: req.method === 'POST' ? { model: selectedModel.id,
          modelConfigured: Boolean(selectedModel.apiKey), modelConfiguredByRole: modelConfiguredByRole(selectedModel.id),
          endpoint: path, started_at: requestStartedAt } : undefined });
      timing("quota", quotaStart);
      if (!access.ok) {
        if (access.retryAfter) res.setHeader("retry-after", String(access.retryAfter));
        sendJson(res, access.status || 401, access.message || "Unauthorized",
          access.code === "model_disabled" ? access.code : undefined);
        return;
      }
      reservation = access.reservation;
      catalog = access.catalog;
      if (req.method === "POST") {
        // Role came from the same atomic key/account validation as admission.
        // Never accept role hints from request headers or JSON.
        selectedModel = access.selectedModel || resolveModel(selectedModel.id, process.env, { isAdmin: access.isAdmin === true });
      }
    } catch (error) {
      diagnostics("quota", { reason: ["read_unavailable", "write_unavailable", "storage_busy"].includes(error.code) ? error.code : "storage_unavailable" });
      res.setHeader("x-klyapi-error-source", "quota_storage");
      res.setHeader("retry-after", "2");
      sendJson(res, 503, "Key service is temporarily unavailable");
      return;
    }
  }

  // The client can leave while the persistent quota reservation is pending.
  // Do not start a provider request after that disconnect went unobserved.
  if (req.aborted || res.destroyed) {
    if (reservation) {
      try { await store.release(reservation, activityDetails('cancelled', { usage_status: 'not_started', error_code: 'client_disconnected' })); }
      catch { diagnostics("refund", { reason: "storage_unavailable" }); }
    }
    return;
  }

  if (req.method === "GET") {
    res.statusCode = 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify(path === "v1/codex/models" ? codexCatalog(catalog) : catalog));
    return;
  }

  let quotaSettled = false;
  let terminalReceived = false;
  let providerStarted = false;
  let providerHttpStatus = null;
  const settle = async (response, { presentationError } = {}) => {
    terminalReceived = true;
    if (!reservation || quotaSettled) return;
    const previousPhase = phase;
    phase = "usage";
    const usage = actualTokens(response);
    phase = "settlement";
    const failed = presentationError || response.status === 'failed' || response.error || !Array.isArray(response.output)
      || (providerHttpStatus !== null && providerHttpStatus >= 400);
    const cancelled = response.status === 'cancelled';
    const details = { response_id: response.id, model: selectedModel.id, ...activityDetails(cancelled ? 'cancelled' : failed ? 'error' : 'success', {
      usage_status: 'verified', http_status: res.headersSent ? res.statusCode : failed || cancelled ? (providerHttpStatus >= 400 ? providerHttpStatus : 502) : 200,
      error_code: cancelled ? 'upstream_cancelled' : failed ? (providerHttpStatus >= 400 ? 'upstream_http_error'
        : presentationError && presentationError.code !== 'upstream_generation_failed' ? 'invalid_upstream_response' : 'upstream_generation_failed') : null }) };
    try {
      await store.settle(reservation, usage, details);
    } catch {
      // Settlement is atomic and idempotent by reservation ID, so this retry
      // cannot double-charge even when the previous write acknowledgement was lost.
      await store.settle(reservation, usage, details);
    }
    quotaSettled = true;
    phase = previousPhase;
  };
  const refund = async (details = {}) => {
    if (!reservation || quotaSettled || terminalReceived) return;
    await store.release(reservation, activityDetails('cancelled', { usage_status: 'not_started', ...details }));
    quotaSettled = true;
  };
  const recordUnknown = async (details = {}) => {
    if (!reservation || quotaSettled) return;
    // No guessed final charge. A missing terminal, invalid usage, or uncertain
    // write is visible as partial accounting until actual usage can reconcile.
    await store.markUnknown?.(reservation, activityDetails('unknown', { usage_status: 'unavailable', ...details }));
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 280_000);
  const abortOnClientDisconnect = () => controller.abort();
  const abortOnResponseClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on?.("aborted", abortOnClientDisconnect);
  res.on?.("close", abortOnResponseClose);
  const keepalive = req.method === "POST" ? startKeepalive(res, { stream: clientStream, intervalMs: keepaliveIntervalMs }) : null;
  let phase = "prepare";
  try {
    const effectiveAuthMode = selectedModel?.authMode || authMode;
    if (!selectedModel || !["authorization", "x-api-key"].includes(effectiveAuthMode)) {
      const error = new Error("Upstream credentials are not configured");
      error.statusCode = 503;
      error.code = "model_unconfigured";
      throw error;
    }
    const url = selectedModel.baseUrl ? `${selectedModel.baseUrl}/responses`
      : `${selectedModel.origin || UPSTREAM_ORIGIN}/v1/responses`;
    // Apply destination-specific limits only after authoritative routing.
    if (new URL(url).origin === "https://sub.omniai.cc") {
      const images = await normalizeInputImages(upstreamPayload);
      upstreamPayload = images.payload;
      if (images.normalizedImages) res.setHeader("x-klyapi-images", String(images.normalizedImages));
    }
    body = JSON.stringify({ ...upstreamPayload, model: selectedModel.upstreamModel || selectedModel.id,
      instructions: upstreamPayload.instructions || "You are a helpful assistant.", stream: true, store: false });
    if (controller.signal.aborted || req.aborted || res.destroyed) {
      throw new Error("Request aborted before provider dispatch");
    }
    phase = "fetch";
    const upstreamStart = performance.now();
    providerStarted = true;
    const upstream = await fetch(url, {
      method: req.method,
      headers: upstreamHeaders(req, selectedModel.apiKey, effectiveAuthMode),
      body,
      redirect: "manual",
      signal: controller.signal,
    });
    providerHttpStatus = upstream.status;
    timing("upstream", upstreamStart);
    if (!upstream.ok) {
      diagnostics("upstream_http", { status: upstream.status });
      const upstreamError = await normalizeProviderError(upstream, { onUsage: settle });
      // Definite admission/authentication denials can release the estimate.
      // A server failure or timeout is not proof of zero provider consumption.
      const definiteRejection = [400, 401, 403, 404, 413, 422, 429].includes(upstream.status);
      const failureDetails = { status: 'error', http_status: res.headersSent ? res.statusCode : upstreamError.status, error_code: 'upstream_http_error' };
      try { if (definiteRejection) await refund(failureDetails); else await recordUnknown(failureDetails); }
      catch { diagnostics(definiteRejection ? "refund" : "accounting_unknown", { reason: "storage_unavailable" }); }
      keepalive?.stop();
      if (!res.headersSent) {
        res.setHeader("x-klyapi-error-source", "upstream");
        if (upstreamError.retryAfter) res.setHeader("retry-after", upstreamError.retryAfter);
        sendJson(res, upstreamError.status, upstreamError.error);
      } else {
        const failure = { error: upstreamError.error };
        if (!clientStream) res.end(JSON.stringify(failure));
        else res.end(format === "messages" ? `event: error\ndata: ${JSON.stringify({ type: "error", ...failure })}\n\n` : `data: ${JSON.stringify(failure)}\n\n`);
      }
    } else if (clientStream) {
      phase = "stream";
      const adapter = format === "chat" ? createChatStream(selectedModel.id, { includeUsage: clientPayload.stream_options?.include_usage === true })
        : format === "messages" ? createMessagesStream(selectedModel.id) : createResponsesStream(clientPayload);
      await streamResponse(upstream, res, format, adapter, { onTerminal: settle });
    } else {
      phase = "collect";
      let result;
      await collectResponse(upstream, { onTerminal: settle, validateTerminal(response) {
        result = format === "chat" ? chatCompletionFromResponse(response, selectedModel.id)
          : format === "messages" ? messageFromResponse(response, selectedModel.id) : publicResponse(response, clientPayload);
      } });
      keepalive?.stop();
      if (!res.headersSent) {
        res.statusCode = 200;
        res.setHeader("content-type", "application/json; charset=utf-8");
        res.setHeader("cache-control", "no-store");
      }
      res.end(JSON.stringify(result));
    }
  } catch (error) {
    keepalive?.stop();
    const invalidUsage = error.code === "invalid_token_usage" || error.code === "conflicting_token_usage";
    const preparationError = !providerStarted && phase === "prepare" && ["invalid_input_image", "model_unconfigured"].includes(error.code);
    const failureStatus = preparationError ? error.statusCode : phase === "settlement" && !invalidUsage ? 503 : 502;
    diagnostics(phase, { reason: controller.signal.aborted ? "aborted" : ["invalid_event", "incomplete_stream", "upstream_generation_failed", "invalid_token_usage", "conflicting_token_usage"].includes(error.code) ? error.code : "upstream_request_failed" });
    const clientGone = req.aborted || res.destroyed;
    const historyFailure = { status: clientGone ? 'cancelled' : 'error',
      http_status: clientGone ? null : res.headersSent ? res.statusCode : failureStatus,
      error_code: clientGone ? 'client_disconnected' : controller.signal.aborted ? 'upstream_timeout'
        : preparationError ? error.code : invalidUsage ? 'invalid_token_usage' : phase === 'settlement' ? 'token_accounting_unavailable'
        : ['invalid_event', 'incomplete_stream', 'upstream_generation_failed'].includes(error.code) ? error.code : 'upstream_request_failed' };
    try { if (providerStarted) await recordUnknown(historyFailure); else await refund(historyFailure); }
    catch { diagnostics("accounting_unknown", { reason: "storage_unavailable" }); }
    if (!res.destroyed && !res.headersSent) {
      res.setHeader("x-klyapi-error-source", preparationError ? "request_preparation" : invalidUsage ? "upstream_usage" : phase === "settlement" ? "quota_storage" : "upstream_transport");
      sendJson(res, failureStatus,
        preparationError ? { code: error.code, message: error.message }
          : invalidUsage ? { code: "invalid_token_usage", message: "Provider did not return valid token usage" }
          : phase === "settlement" ? "Token accounting is temporarily unavailable" : "Upstream request failed");
    }
    else if (!res.destroyed) {
      const failure = { error: { type: "api_error",
        message: invalidUsage ? "Provider did not return valid token usage" : phase === "settlement" ? "Token accounting is temporarily unavailable" : "Upstream generation failed",
        code: invalidUsage ? "invalid_token_usage" : phase === "settlement" ? "token_accounting_unavailable" : "upstream_generation_failed" } };
      res.end(!clientStream ? JSON.stringify(failure) : format === "messages" ? `event: error\ndata: ${JSON.stringify({ type: "error", ...failure })}\n\n` : `data: ${JSON.stringify(failure)}\n\n`);
    }
  } finally {
    keepalive?.stop();
    clearTimeout(timeout);
    req.off?.("aborted", abortOnClientDisconnect);
    res.off?.("close", abortOnResponseClose);
  }
};
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.config = { api: { bodyParser: false } };
