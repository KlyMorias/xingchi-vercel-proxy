const { EventEmitter } = require("node:events");
const keyStore = require("../lib/key-store");
const { readJsonBody } = require("../lib/request-body");
const { createHandler: createImagesHandler } = require("./images");
const { prepareMcpImage, MAX_MCP_IMAGE_BYTES, MAX_MCP_RESPONSE_BYTES, MAX_INPUT_PIXELS } = require("../lib/mcp-image-output");

const SERVER_INFO = Object.freeze({ name: "klyapi-image-tools", version: "1.0.1" });
const DISPLAY_GUIDANCE = "Display the returned image in your reply. Do not answer only that it is ready, and do not print the JSON or base64. When using functions.exec, forward each image block with image(block) so it appears in the conversation.";
const SERVER_INSTRUCTIONS = `Use generate_image for image creation. ${DISPLAY_GUIDANCE} On an error, check request history before retrying; do not automatically repeat a paid generation.`;
const MAX_MCP_BODY_BYTES = 96 * 1024;
const MAX_PROVIDER_RESPONSE_BYTES = 3_500_000;
const MAX_PROMPT_CHARS = 16_000;
const TOOL = Object.freeze({ name: "generate_image",
  description: `Generate one image from a text description using GPT Image 2.6 Sunburst. Returns a native inline image; display it in the conversation. Uses the caller's shared KlyAPI quota. ${DISPLAY_GUIDANCE}`,
  inputSchema: { type: "object", properties: { prompt: { type: "string", minLength: 1, maxLength: MAX_PROMPT_CHARS, description: "Describe the image to create." } }, required: ["prompt"], additionalProperties: false } });

function json(res, status, body) {
  if (res.writableEnded || res.destroyed) return;
  if (!res.headersSent) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
  }
  res.end(JSON.stringify(body));
}
function rpcError(id, code, message) { return { jsonrpc: "2.0", id, error: { code, message } }; }
function personalCredential(req) {
  const authorization = req.headers.authorization;
  const token = typeof authorization === "string" ? authorization.match(/^Bearer\s+(.+)$/i)?.[1] : undefined;
  return typeof token === "string" && /^kly_[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
function parseEnvelope(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.jsonrpc !== "2.0" || typeof value.method !== "string") return null;
  if (value.id !== undefined && !(typeof value.id === "string" || (typeof value.id === "number" && Number.isSafeInteger(value.id)))) return null;
  if (value.params !== undefined && (!value.params || typeof value.params !== "object" || Array.isArray(value.params))) return null;
  return value;
}
function safeImageError(status, code) {
  if (code === "image_provider_rate_limited") return "Image provider rate limit reached. Wait before trying again.";
  if (code === "image_provider_access_denied") return "Image provider access was denied. Contact the service administrator.";
  if (code === "image_provider_http_error") return "Image provider could not complete the request. Check request history before retrying.";
  if (status === 429) return "KlyAPI rate limit reached. Please wait and try again.";
  if (status === 401) return "The KlyAPI key is invalid, expired, or revoked.";
  if (status === 413 || code === "image_response_too_large") return "The generated image is too large to return from this endpoint. Try a simpler prompt.";
  if (status === 503 && code === "image_accounting_unavailable") return "Image usage could not be recorded, so the image was not returned. Check request history before retrying.";
  if (status === 503) return "Image generation is temporarily unavailable or not configured.";
  if (status >= 400 && status < 500) return "The image request was rejected. Check the prompt and try again.";
  return "Image generation failed. Check request history before retrying.";
}
function makeInternalRequest(token, prompt, outerReq, outerRes) {
  const req = Object.assign(new EventEmitter(), { method: "POST", query: { path: "generations" },
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ model: "gpt-image-2.6-sunburst", prompt, n: 1,
        size: "1024x1024", quality: "medium", output_format: "webp", output_compression: 80, background: "opaque" }));
    } });
  const onAbort = () => { req.aborted = true; req.emit("aborted"); };
  const onClose = () => { if (!outerRes.writableEnded) response.emit("close"); };
  outerReq.on?.("aborted", onAbort);
  outerRes.on?.("close", onClose);
  const response = Object.assign(new EventEmitter(), { headers: {}, chunks: [], statusCode: 200, headersSent: false, writableEnded: false, destroyed: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = String(value); },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    write(chunk) { this.headersSent = true; this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); return true; },
    end(chunk) {
      if (chunk !== undefined && chunk !== null) this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      this.body = Buffer.concat(this.chunks).toString("utf8"); this.writableEnded = true; this.emit("finish");
    },
    detach() { outerReq.off?.("aborted", onAbort); outerRes.off?.("close", onClose); } });
  return { req, res: response };
}

function createHandler(store = keyStore, { imagesHandler, imageOptions = {}, maxProviderResponseBytes = MAX_PROVIDER_RESPONSE_BYTES } = {}) {
  const generateImage = imagesHandler || createImagesHandler(store, { keepaliveIntervalMs: 0,
    maxResponseBytes: Math.min(maxProviderResponseBytes, MAX_PROVIDER_RESPONSE_BYTES), ...imageOptions });
  return async function handler(req, res) {
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    if (req.method !== "POST") { res.setHeader("allow", "POST"); json(res, 405, { error: "Streamable HTTP MCP uses POST." }); return; }
    if (!/^application\/json(?:\s*;|\s*$)/i.test(req.headers["content-type"] || "")) { json(res, 415, { error: "Content-Type must be application/json." }); return; }
    const token = personalCredential(req);
    if (!token) {
      res.setHeader("www-authenticate", 'Bearer realm="klyapi-mcp"');
      json(res, 401, { error: "A KlyAPI Bearer key is required." }); return;
    }
    if (!store.isConfigured()) { json(res, 503, { error: "Key service is not configured." }); return; }
    try {
      const auth = await store.authenticate(token);
      if (!auth.ok) { res.setHeader("www-authenticate", 'Bearer realm="klyapi-mcp"'); json(res, 401, { error: "The KlyAPI key is invalid, expired, or revoked." }); return; }
    } catch { json(res, 503, { error: "Key service is temporarily unavailable." }); return; }
    let message;
    try { message = await readJsonBody(req, { maxWireBytes: MAX_MCP_BODY_BYTES, maxDecodedBytes: MAX_MCP_BODY_BYTES, maxDepth: 12, maxStructureTokens: 128 }); }
    catch (error) { json(res, error.statusCode || 400, { error: error.statusCode === 413 ? "MCP request body is too large." : "MCP request body must be a JSON object." }); return; }
    const envelope = parseEnvelope(message);
    if (!envelope) { json(res, 400, { error: "Invalid JSON-RPC 2.0 request." }); return; }
    const { id = null, method, params = {} } = envelope;
    const notification = id === null && method.startsWith("notifications/");
    if (method.startsWith("notifications/") && !notification) {
      json(res, 200, rpcError(id, -32600, "Notifications must not include an id.")); return;
    }
    if (notification) { res.statusCode = 202; res.end(); return; }
    if (id === null) { json(res, 200, rpcError(null, -32600, "A request id is required.")); return; }
    if (method === "initialize") {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-03-26";
      json(res, 200, { jsonrpc: "2.0", id, result: { protocolVersion: requested, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: SERVER_INSTRUCTIONS } }); return;
    }
    if (method === "ping") { json(res, 200, { jsonrpc: "2.0", id, result: {} }); return; }
    if (method === "tools/list") { json(res, 200, { jsonrpc: "2.0", id, result: { tools: [TOOL] } }); return; }
    if (method !== "tools/call") { json(res, 200, rpcError(id, -32601, "Method not found.")); return; }
    if (params.name !== TOOL.name) { json(res, 200, rpcError(id, -32602, "Unknown tool.")); return; }
    const args = params.arguments;
    if (!args || typeof args !== "object" || Array.isArray(args) || Object.keys(args).some(key => key !== "prompt")
      || typeof args.prompt !== "string" || !args.prompt.trim() || args.prompt.length > MAX_PROMPT_CHARS) {
      json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `prompt must contain 1–${MAX_PROMPT_CHARS} characters.` }] } }); return;
    }
    const internal = makeInternalRequest(token, args.prompt, req, res);
    try {
      await generateImage(internal.req, internal.res);
      if (req.aborted || res.destroyed) return;
      let image;
      try { image = JSON.parse(internal.res.body); } catch { image = null; }
      if (internal.res.statusCode !== 200 || image?.error) {
        json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: safeImageError(internal.res.statusCode, image?.error?.code) }] } }); return;
      }
      const encoded = image?.data?.[0]?.b64_json;
      const format = image?.output_format;
      if (typeof encoded !== "string" || !["png", "webp", "jpeg"].includes(format)) {
        json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "Image provider returned an invalid result. Check request history." }] } }); return;
      }
      if (Buffer.byteLength(encoded, "ascii") > MAX_PROVIDER_RESPONSE_BYTES - 8192) {
        json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "The generated image exceeded this endpoint's response-size limit. Try a simpler prompt." }] } }); return;
      }
      let inlineImage;
      try { inlineImage = await prepareMcpImage({ encoded, format }); }
      catch {
        json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "The generated image could not be prepared for display. Check request history before retrying." }] } }); return;
      }
      if (req.aborted || res.destroyed) return;
      const packet = { jsonrpc: "2.0", id, result: { content: [inlineImage, { type: "text", text: DISPLAY_GUIDANCE }], isError: false } };
      if (Buffer.byteLength(JSON.stringify(packet), "utf8") > MAX_MCP_RESPONSE_BYTES) {
        json(res, 200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "The generated image exceeded the chat response-size limit. Check request history before retrying." }] } }); return;
      }
      json(res, 200, packet);
    } finally { internal.res.detach(); }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.config = { api: { bodyParser: false } };
module.exports.constants = { MAX_MCP_BODY_BYTES, MAX_PROVIDER_RESPONSE_BYTES, MAX_PROMPT_CHARS, MAX_MCP_IMAGE_BYTES, MAX_MCP_RESPONSE_BYTES, MAX_INPUT_PIXELS, SERVER_INFO, TOOL, DISPLAY_GUIDANCE, SERVER_INSTRUCTIONS };
