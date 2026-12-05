const { decryptKey } = require("./model-registry");
const DEFAULT_MODEL = "gpt-6.1-sol";
const definitions = Object.freeze([
  Object.freeze({ id: DEFAULT_MODEL, name: "GPT 6.1 Sol", env: "XINGCHI_SOL_API_KEY", legacyEnv: "XINGCHI_API_KEY" }),
  Object.freeze({ id: "gpt-6-astra", name: "GPT 6 Astra", env: "OMNIAI_API_KEY", origin: "https://sub.omniai.cc", authMode: "authorization" }),
  Object.freeze({ id: "gpt-6.2-sol", name: "GPT 6.2 Sol", env: "OMNIAI_API_KEY", origin: "https://sub.omniai.cc", authMode: "authorization" }),
  Object.freeze({ id: "gpt-6.2-astra", name: "GPT 6.2 Astra", env: "OMNIAI_API_KEY", origin: "https://sub.omniai.cc", authMode: "authorization" }),
]);

function keyFor(model, env) {
  const value = env[model.env]?.trim() || (model.legacyEnv ? env[model.legacyEnv]?.trim() : "");
  return value || null;
}

function keyForRole(model, env, isAdmin = false) {
  // Omniai is split by account role. An administrator's dedicated
  // credential must never fall back to the regular-user credential.
  if (isAdmin && model.env === "OMNIAI_API_KEY") {
    return env.ADMIN_OMNIAI_API_KEY?.trim() || null;
  }
  return keyFor(model, env);
}

function entries(registry) {
  const models = new Map(definitions.map(model => [model.id, model]));
  for (const [id, record] of Object.entries(registry || {})) {
    if (record.deleted === true) models.delete(id);
    else models.set(id, { ...models.get(id), ...record, id });
  }
  return [...models.values()];
}

function configured(model, env, isAdmin) {
  const field = isAdmin ? "admin_key" : "user_key";
  return Object.hasOwn(model, field) ? Boolean(model[field]) : Boolean(keyForRole(model, env, isAdmin));
}

function modelConfiguredByRole(id, env = process.env, { registry } = {}) {
  const model = entries(registry).find((candidate) => candidate.id === id);
  if (!model) return { user: false, admin: false };
  return { user: configured(model, env, false), admin: configured(model, env, true) };
}

function modelEnabled(id, overrides, registry) {
  return overrides?.[id] !== false && registry?.[id]?.deleted !== true;
}

function modelAccess(overrides, env = process.env, { isAdmin = false, registry } = {}) {
  return entries(registry).map((model) => ({
    id: model.id, name: model.name, enabled: modelEnabled(model.id, overrides, registry), configured: configured(model, env, isAdmin),
  }));
}

// Public catalogs contain only fixed identifiers and names, never credentials or
// the environment variable names used by the server-side routing table.
function availableModels(env = process.env, overrides, { isAdmin = false, registry } = {}) {
  return entries(registry).filter((model) => modelEnabled(model.id, overrides, registry) && configured(model, env, isAdmin))
    .map(({ id, name, context_window, image_input, reasoning_efforts }) => ({ id, name,
      ...(context_window !== undefined ? { context_window } : {}),
      ...(image_input !== undefined ? { image_input } : {}),
      ...(reasoning_efforts !== undefined ? { reasoning_efforts } : {}) }));
}

function resolveModel(id = DEFAULT_MODEL, env = process.env, { isAdmin = false, registry } = {}) {
  const model = entries(registry).find((candidate) => candidate.id === id);
  if (!model) return null;
  const field = isAdmin ? "admin_key" : "user_key";
  const apiKey = Object.hasOwn(model, field) ? (model[field] ? decryptKey(model[field], id, isAdmin ? "admin" : "user", env) : null)
    : keyForRole(model, env, isAdmin);
  return { id: model.id, name: model.name, apiKey, protocol: "responses", authMode: model.auth_mode || model.authMode || null,
    ...(model.origin ? { origin: model.origin } : {}),
    ...(model.base_url ? { baseUrl: model.base_url, upstreamModel: model.upstream_model } : {}) };
}

function modelCatalog(env = process.env, overrides, options) {
  return { object: "list", data: availableModels(env, overrides, options).map(({ id, name, context_window, image_input, reasoning_efforts }) => ({ id, object: "model", created: 0, owned_by: "klyapi",
    ...(options?.registry?.[id] && !options.registry[id].deleted ? { name,
      ...(context_window !== undefined ? { context_window } : {}),
      ...(image_input !== undefined ? { image_input } : {}),
      ...(reasoning_efforts !== undefined ? { reasoning_efforts } : {}) } : {}) })) };
}

function modelDefinition(id, registry, env = process.env) {
  const model = entries(registry).find(candidate => candidate.id === id);
  if (!model) return null;
  return { name: model.name, base_url: model.base_url || `${model.origin || "https://api.xingchiapi.com"}/v1`,
    upstream_model: model.upstream_model || id, auth_mode: model.auth_mode || model.authMode || env.UPSTREAM_AUTH_MODE || "authorization",
    ...Object.fromEntries(["context_window", "image_input", "reasoning_efforts", "admin_key", "user_key"]
      .filter(field => Object.hasOwn(model, field)).map(field => [field, model[field]])) };
}

function adminModels(registry, overrides, env = process.env) {
  return entries(registry).map(model => {
    const { admin_key, user_key, ...safe } = modelDefinition(model.id, registry, env);
    const roles = modelConfiguredByRole(model.id, env, { registry });
    return { id: model.id, ...safe, admin_configured: roles.admin, user_configured: roles.user,
      builtin: definitions.some(item => item.id === model.id), enabled: modelEnabled(model.id, overrides, registry) };
  });
}

function builtinModel(id) { return definitions.some(model => model.id === id); }

function serviceInfo(overrides, env = process.env, options) {
  const models = availableModels(env, overrides, options);
  return {
    model: DEFAULT_MODEL,
    models,
    generation_available: models.length > 0,
    message: models.length ? `${models.length} modele erişim açık.` : "Şu anda erişime açık metin modeli yok.",
  };
}

module.exports = { DEFAULT_MODEL, availableModels, resolveModel, modelCatalog, modelAccess, modelEnabled, modelConfiguredByRole, serviceInfo,
  modelDefinition, adminModels, builtinModel };
