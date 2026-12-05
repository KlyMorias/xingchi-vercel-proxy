const keyStore = require("../lib/key-store");
const { readJsonBody } = require("../lib/request-body");
const { normalizeTokenUsage } = require("../lib/token-usage");
const { startKeepalive } = require("../lib/client-keepalive");

const PROVIDER_URL = "https://gateway.hexide.fun/v1/images/generations";
const MODEL = "gpt-image-2.6-sunburst";
const LEGACY_MODEL = "gpt-image-2";
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
const MAX_PROMPT_CHARS = 32000;
const OUTPUT_ESTIMATE = 32768;
const REJECTED_STATUSES = new Set([400, 401, 403, 404, 413, 415, 422, 429]);
const REQUEST_FIELDS = new Set(["model", "prompt", "n", "size", "quality", "background", "output_format", "output_compression", "moderation", "response_format", "stream"]);

function failure(statusCode, code, message) { return Object.assign(new Error(message), { statusCode, code }); }
function sendJson(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  if (!res.headersSent) { res.statusCode = status; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); }
  res.end(JSON.stringify(body));
}
function sendError(res, status, code, message) { sendJson(res, status, { error: { code, message, type: "image_generation_error" } }); }
function personalCredential(req) {
  const authorization = req.headers.authorization;
  return [typeof authorization === "string" ? authorization.match(/^Bearer\s+(.+)$/i)?.[1] : undefined,
    req.headers["x-api-key"], req.headers["x-proxy-key"]].find(value => typeof value === "string" && /^kly_[A-Za-z0-9_-]{43}$/.test(value));
}
function validateRequest(payload) {
  if (Object.keys(payload).some(field => !REQUEST_FIELDS.has(field))) throw failure(400, "invalid_request", "Unsupported image generation parameter.");
  if (payload.model !== undefined && payload.model !== MODEL && payload.model !== LEGACY_MODEL) throw failure(400, "invalid_model", "Only gpt-image-2.6-sunburst is supported for image generation (gpt-image-2 remains a compatibility alias).");
  if (typeof payload.prompt !== "string" || !payload.prompt.trim() || payload.prompt.length > MAX_PROMPT_CHARS) throw failure(400, "invalid_prompt", "prompt must contain 1–32000 characters.");
  if (payload.n !== undefined && payload.n !== 1) throw failure(400, "invalid_request", "Only one image per request is supported.");
  if (payload.stream !== undefined && payload.stream !== false) throw failure(400, "unsupported_stream", "Image generation returns a complete JSON response; streaming is not supported.");
  const choices = { quality: ["auto", "low", "medium", "high"], background: ["auto", "opaque", "transparent"],
    output_format: ["png", "webp", "jpeg"], moderation: ["auto", "low"], response_format: ["b64_json"] };
  for (const [name, allowed] of Object.entries(choices)) if (payload[name] !== undefined && !allowed.includes(payload[name])) throw failure(400, "invalid_request", `Unsupported ${name}.`);
  if (payload.size !== undefined && (typeof payload.size !== "string" || !/^(auto|\d{2,4}x\d{2,4})$/.test(payload.size))) throw failure(400, "invalid_request", "size must be auto or WIDTHxHEIGHT.");
  if (payload.size && payload.size !== "auto") {
    const [width, height] = payload.size.split("x").map(Number);
    if (width < 256 || height < 256 || width > 4096 || height > 4096 || width * height > 16777216) throw failure(400, "invalid_request", "Image dimensions must be between 256 and 4096 pixels.");
  }
  if (payload.output_compression !== undefined && (!Number.isInteger(payload.output_compression) || payload.output_compression < 0 || payload.output_compression > 100)) throw failure(400, "invalid_request", "output_compression must be an integer from 0 to 100.");
  if (payload.background === "transparent" && payload.output_format === "jpeg") throw failure(400, "invalid_request", "Transparent images require png or webp output.");
  // Build a fresh allowlisted body. Caller headers, URLs and credentials never
  // reach the image provider, and the text model is not called for generation.
  const body = { model: MODEL, prompt: payload.prompt, n: 1, response_format: "b64_json" };
  for (const name of ["size", "quality", "background", "output_format", "output_compression", "moderation"]) if (payload[name] !== undefined) body[name] = payload[name];
  return body;
}
async function boundedJson(upstream, maxBytes) {
  const declared = upstream.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    try { Promise.resolve(upstream.body?.cancel()).catch(() => {}); } catch { /* Best effort cleanup. */ }
    throw failure(502, "image_response_too_large", "Image provider response exceeds the gateway limit.");
  }
  if (!upstream.body) throw failure(502, "invalid_image_response", "Image provider returned no response body.");
  const reader = upstream.body.getReader();
  let bytes = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw failure(502, "image_response_too_large", "Image provider response exceeds the gateway limit.");
      chunks.push(Buffer.from(value));
    }
    const body = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, bytes);
    try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
    catch { throw failure(502, "invalid_image_response", "Image provider returned invalid JSON."); }
  } finally {
    try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* Best effort cleanup. */ }
    reader.releaseLock();
  }
}
function normalizedResponse(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.data) || payload.data.length !== 1) throw failure(502, "invalid_image_response", "Image provider did not return exactly one image.");
  const image = payload.data[0];
  // Never retrieve URLs supplied by users or the upstream response. Native
  // Codex consumes b64_json directly and no secondary authenticated fetch is
  // needed. This also prevents redirects or provider diagnostics leaking data.
  if (!image || typeof image.b64_json !== "string" || image.b64_json.length < 4 || image.b64_json.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(image.b64_json)) throw failure(502, "invalid_image_response", "Image provider did not return base64 image data.");
  const bytes = Buffer.from(image.b64_json, "base64");
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  if (!png && !jpeg && !webp) throw failure(502, "invalid_image_response", "Image provider returned an unsupported image format.");
  const result = { created: Number.isSafeInteger(payload.created) && payload.created >= 0 ? payload.created : Math.floor(Date.now() / 1000), data: [{ b64_json: image.b64_json }] };
  const actualFormat = png ? "png" : jpeg ? "jpeg" : "webp";
  result.output_format = actualFormat;
  if (["auto", "opaque", "transparent"].includes(payload.background)) result.background = payload.background;
  if (["auto", "low", "medium", "high"].includes(payload.quality)) result.quality = payload.quality;
  if (typeof payload.size === "string" && /^(auto|\d{2,4}x\d{2,4})$/.test(payload.size)) result.size = payload.size;
  return result;
}

function createHandler(store = keyStore, { bodyLimits, timeoutMs = 280000, keepaliveIntervalMs = 8000, maxResponseBytes = MAX_RESPONSE_BYTES } = {}) {
  return async function handler(req, res) {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "POST, OPTIONS");
    res.setHeader("access-control-allow-headers", "authorization, content-type, content-encoding, x-api-key, x-proxy-key, x-codex-image-turn-id, originator, x-codex-turn-metadata");
    res.setHeader("access-control-expose-headers", "retry-after, x-klyapi-image-usage");
    if (req.method === "OPTIONS") { res.statusCode = 204; res.end(); return; }
    const route = req.query?.path;
    if (req.method !== "POST" || (route !== undefined && route !== "generations" && route !== "v1/images/generations")) { sendError(res, 404, "route_not_supported", "Image route not supported."); return; }
    const personalToken = personalCredential(req);
    if (!personalToken) { sendError(res, 401, "unauthorized", "Unauthorized."); return; }
    if (!store.isConfigured()) { sendError(res, 503, "storage_unavailable", "Key service is not configured."); return; }
    const providerKey = process.env.HEXIDE_API_KEY?.trim();
    if (!providerKey) { sendError(res, 503, "images_not_configured", "Image generation is not configured."); return; }
    if (!(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) { sendError(res, 415, "invalid_content_type", "Content-Type must be application/json."); return; }
    let payload;
    try {
      payload = validateRequest(await readJsonBody(req, { maxWireBytes: Math.min(bodyLimits?.maxWireBytes || 262144, 262144), maxDecodedBytes: Math.min(bodyLimits?.maxDecodedBytes || 524288, 524288), maxDepth: 8, maxStructureTokens: 128 }));
    } catch (error) { sendError(res, error.statusCode || 400, error.code || "invalid_request", error.message); return; }
    const startedAt = new Date().toISOString(), startedClock = performance.now();
    const activity = (status, fields = {}) => ({ activity: { status, completed_at: new Date().toISOString(), latency_ms: Math.max(0, Math.round(performance.now() - startedClock)), ...fields } });
    let reservation;
    try {
      const access = await store.reserve(personalToken, { consumeDaily: true, estimatedTokens: Buffer.byteLength(payload.prompt, "utf8") + OUTPUT_ESTIMATE,
        request: { model: MODEL, endpoint: "v1/images/generations", started_at: startedAt } });
      if (!access.ok) {
        if (access.retryAfter) res.setHeader("retry-after", String(access.retryAfter));
        sendError(res, access.status || 401, "image_admission_denied", access.message || "Unauthorized."); return;
      }
      reservation = access.reservation;
    } catch { sendError(res, 503, "storage_unavailable", "Key service is temporarily unavailable."); return; }
    if (req.aborted || res.destroyed) {
      try { await store.release(reservation, activity("cancelled", { usage_status: "not_started", error_code: "client_disconnected" })); } catch { /* Existing reservation expiry preserves uncertainty. */ }
      return;
    }
    const controller = new AbortController();
    const disconnect = () => controller.abort();
    const closed = () => { if (!res.writableEnded) controller.abort(); };
    req.on?.("aborted", disconnect); res.on?.("close", closed);
    const timer = setTimeout(disconnect, timeoutMs);
    const keepalive = keepaliveIntervalMs > 0 ? startKeepalive(res, { intervalMs: keepaliveIntervalMs }) : null;
    let providerStarted = false, accounted = false, terminalUsage, phase = "fetch";
    const account = async (status, fields = {}, responseId) => {
      if (accounted) return;
      const details = { ...activity(status, fields), model: MODEL, ...(responseId ? { response_id: responseId } : {}) };
      phase = "accounting";
      if (terminalUsage) {
        // Retry only the same idempotent usage settlement, never generation.
        try { await store.settle(reservation, terminalUsage, details); } catch { await store.settle(reservation, terminalUsage, details); }
      } else await store.markUnknown(reservation, details);
      accounted = true;
    };
    try {
      providerStarted = true;
      const upstream = await fetch(PROVIDER_URL, { method: "POST", headers: { authorization: `Bearer ${providerKey}`, "content-type": "application/json", accept: "application/json", "accept-encoding": "identity" }, body: JSON.stringify(payload), signal: controller.signal, redirect: "manual" });
      if (!upstream.ok) {
        try { const rejected = await boundedJson(upstream, Math.min(maxResponseBytes, 65536)); terminalUsage = normalizeTokenUsage(rejected.usage); } catch { /* Error diagnostics are never forwarded or persisted. */ }
        const clientStatus = upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502;
        const code = upstream.status === 429 ? "image_provider_rate_limited"
          : upstream.status === 401 || upstream.status === 403 ? "image_provider_access_denied" : "image_provider_http_error";
        const message = code === "image_provider_rate_limited" ? "Image provider rate limit reached. Wait before trying again."
          : code === "image_provider_access_denied" ? "Image provider access was denied. Contact the service administrator."
          : "Image provider could not complete the request.";
        const details = { http_status: res.headersSent ? res.statusCode : clientStatus, error_code: code };
        phase = "accounting";
        if (!terminalUsage && REJECTED_STATUSES.has(upstream.status)) { await store.release(reservation, activity("error", { usage_status: "not_started", ...details })); accounted = true; }
        else await account("error", details);
        keepalive?.stop();
        const retryAfter = upstream.headers.get("retry-after");
        if (upstream.status === 429 && !res.headersSent && /^\d{1,9}$/.test(retryAfter || "")) res.setHeader("retry-after", String(Number(retryAfter)));
        sendError(res, clientStatus, code, message); return;
      }
      phase = "response";
      const raw = await boundedJson(upstream, maxResponseBytes);
      try { terminalUsage = normalizeTokenUsage(raw?.usage); } catch { /* A valid image can arrive without verified token accounting. */ }
      const result = normalizedResponse(raw);
      await account("success", { http_status: res.headersSent ? res.statusCode : 200, error_code: null }, typeof raw.id === "string" && /^[A-Za-z0-9_.:/-]{1,160}$/.test(raw.id) ? raw.id : undefined);
      if (terminalUsage) result.usage = terminalUsage;
      keepalive?.stop();
      if (!res.headersSent) res.setHeader("x-klyapi-image-usage", terminalUsage ? "verified" : "unavailable");
      sendJson(res, 200, result);
    } catch (error) {
      keepalive?.stop();
      const gone = req.aborted || res.destroyed;
      const status = phase === "accounting" ? 503 : 502;
      const accountingFailure = phase === "accounting";
      const code = gone ? "client_disconnected" : phase === "accounting" ? "image_accounting_unavailable" : controller.signal.aborted ? "image_provider_timeout" : ["image_response_too_large", "invalid_image_response"].includes(error.code) ? error.code : "image_provider_unavailable";
      if (!accounted) {
        try {
          const details = { http_status: gone ? null : res.headersSent ? res.statusCode : status, error_code: code };
          if (accountingFailure) await store.markUnknown(reservation, activity(gone ? "cancelled" : "error", details));
          else if (providerStarted) await account(gone ? "cancelled" : "error", details);
          else { await store.release(reservation, activity("error", { usage_status: "not_started", http_status: status, error_code: code })); accounted = true; }
        } catch { /* No guessed usage charge; unresolved tickets remain visible. */ }
      }
      if (!gone) sendError(res, status, code, accountingFailure ? "Image usage could not be recorded. Retry later." : "Image generation could not be completed.");
    } finally {
      clearTimeout(timer); keepalive?.stop(); req.off?.("aborted", disconnect); res.off?.("close", closed);
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.config = { api: { bodyParser: false } };
