const crypto = require("node:crypto");
const net = require("node:net");
const { error, assertFields } = require("./http");

const MAX_MODELS = 100;
const EFFORTS = Object.freeze(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
const FIELDS = ["id", "name", "base_url", "upstream_model", "auth_mode", "context_window", "image_input", "reasoning_efforts",
  "admin_api_key", "user_api_key", "clear_admin_key", "clear_user_key"];
const CIPHER = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,5462}$/;

function validId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(id)
    && !["__proto__", "constructor", "prototype", "default"].includes(id.toLowerCase());
}

function publicHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  // Provider routes are public DNS names. IP literals and local names are not
  // accepted, including URL parser's normalized decimal/hex IPv4 forms.
  return !net.isIP(host) && host.includes(".") && host.length <= 253
    && !host.endsWith(".") && !/(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|arpa)$/.test(host)
    && host.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part));
}

function normalizeBaseUrl(value) {
  if (typeof value !== "string" || value.length > 512 || /[\s\\]/.test(value)) {
    throw error(400, "invalid_base_url", "Geçerli bir HTTPS sağlayıcı adresi gerekli.");
  }
  let url;
  try { url = new URL(value); } catch { throw error(400, "invalid_base_url", "Geçerli bir HTTPS sağlayıcı adresi gerekli."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port
    || !publicHost(url.hostname) || /%|\/\//.test(url.pathname)) {
    throw error(400, "invalid_base_url", "Sağlayıcı adresi herkese açık bir HTTPS adresi olmalı; port, kullanıcı bilgisi veya sorgu içeremez.");
  }
  let path = url.pathname.replace(/\/+$/, "").replace(/\/responses$/, "");
  if (!path) path = "/v1";
  return url.origin + path;
}

function secretKey(env = process.env) {
  const secret = env.MODEL_PROVIDER_KEY_SECRET || env.KEY_HASH_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    throw error(503, "storage_unavailable", "Model anahtar servisine ulaşılamıyor.");
  }
  return crypto.createHmac("sha256", secret).update("klyapi:model-provider-keys:v1").digest();
}

function encryptKey(value, id, role, env = process.env) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secretKey(env), iv);
  cipher.setAAD(Buffer.from(`klyapi:model:${id}:${role}:v1`));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptKey(value, id, role, env = process.env) {
  if (value === null) return null;
  try {
    if (!CIPHER.test(value)) throw new Error("Invalid credential envelope");
    const [, iv, tag, ciphertext] = value.split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", secretKey(env), Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(`klyapi:model:${id}:${role}:v1`));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
  } catch { throw error(503, "storage_unavailable", "Model anahtar servisine ulaşılamıyor."); }
}

// Normalize and encrypt outside the synchronous compare-and-swap callback.
// Missing or blank credentials preserve the previous role's credential.
function prepareModel(body, { partial = false, env = process.env } = {}) {
  assertFields(body, FIELDS);
  if (!validId(body.id)) throw error(400, "invalid_model", "Model kimliği 1–100 harf, rakam, nokta, alt çizgi veya tire içermeli.");
  const patch = {};
  for (const field of ["name", "upstream_model"]) {
    if (body[field] === undefined && partial) continue;
    const value = typeof body[field] === "string" ? body[field].trim() : "";
    if (!value || value.length > (field === "name" ? 120 : 200) || /[\x00-\x1f\x7f]/.test(value)) {
      throw error(400, "invalid_model", "Model adı ve sağlayıcı model kimliği gerekli.");
    }
    patch[field] = value;
  }
  if (body.base_url !== undefined || !partial) patch.base_url = normalizeBaseUrl(body.base_url);
  if (body.auth_mode !== undefined || !partial) {
    if (body.auth_mode !== undefined && !["authorization", "x-api-key"].includes(body.auth_mode)) {
      throw error(400, "invalid_auth_mode", "Desteklenmeyen sağlayıcı kimlik doğrulaması.");
    }
    patch.auth_mode = body.auth_mode || "authorization";
  }
  if (body.context_window !== undefined) {
    if (!Number.isSafeInteger(body.context_window) || body.context_window < 1024 || body.context_window > 10000000) {
      throw error(400, "invalid_context_window", "Bağlam penceresi 1024–10000000 arasında olmalı.");
    }
    patch.context_window = body.context_window;
  }
  if (body.image_input !== undefined) {
    if (typeof body.image_input !== "boolean") throw error(400, "invalid_image_input", "Görsel giriş değeri boolean olmalı.");
    patch.image_input = body.image_input;
  }
  if (body.reasoning_efforts !== undefined) {
    if (!Array.isArray(body.reasoning_efforts) || body.reasoning_efforts.length > EFFORTS.length
      || body.reasoning_efforts.some(value => !EFFORTS.includes(value))
      || new Set(body.reasoning_efforts).size !== body.reasoning_efforts.length) {
      throw error(400, "invalid_reasoning_efforts", "Desteklenmeyen düşünme seviyesi.");
    }
    patch.reasoning_efforts = EFFORTS.filter(value => body.reasoning_efforts.includes(value));
  }
  for (const role of ["admin", "user"]) {
    const value = body[`${role}_api_key`];
    const clear = body[`clear_${role}_key`];
    if (clear !== undefined && typeof clear !== "boolean") throw error(400, "invalid_api_key", "Anahtar kaldırma değeri boolean olmalı.");
    if (value !== undefined && (typeof value !== "string" || value.length > 4096 || /[^\x20-\x7e]/.test(value))) {
      throw error(400, "invalid_api_key", "API anahtarı en fazla 4096 yazdırılabilir karakter içermeli.");
    }
    if (clear === true && value?.trim()) throw error(400, "invalid_api_key", "Anahtar aynı anda eklenemez ve kaldırılamaz.");
    if (clear === true) patch[`${role}_key`] = null;
    else if (value?.trim()) patch[`${role}_key`] = encryptKey(value.trim(), body.id, role, env);
  }
  if (!partial) {
    patch.context_window ??= 128000;
    patch.image_input ??= false;
    patch.reasoning_efforts ??= ["low", "medium", "high"];
    patch.admin_key ??= null;
    patch.user_key ??= null;
  }
  if (partial && !Object.keys(patch).length) throw error(400, "empty_update", "Güncellenecek alan gerekli.");
  return { id: body.id, patch };
}

function validRegistry(registry) {
  if (!registry || typeof registry !== "object" || Array.isArray(registry) || Object.keys(registry).length > MAX_MODELS) return false;
  return Object.entries(registry).every(([id, record]) => {
    if (!validId(id) || !record || typeof record !== "object" || Array.isArray(record)) return false;
    if (record.deleted === true) return Object.keys(record).length === 1;
    const allowed = ["name", "base_url", "upstream_model", "auth_mode", "context_window", "image_input", "reasoning_efforts", "admin_key", "user_key"];
    if (Object.keys(record).some(key => !allowed.includes(key))) return false;
    try {
      const { admin_key, user_key, ...publicFields } = record;
      const checked = prepareModel({ id, ...publicFields }, { partial: true });
      if (!["name", "base_url", "upstream_model", "auth_mode"].every(field => Object.hasOwn(checked.patch, field))) return false;
      return [admin_key, user_key].every(value => value === undefined || value === null || (typeof value === "string" && CIPHER.test(value)));
    } catch { return false; }
  });
}

module.exports = { MAX_MODELS, validId, normalizeBaseUrl, prepareModel, validRegistry, decryptKey };
