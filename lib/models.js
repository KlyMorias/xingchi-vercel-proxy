const DEFAULT_MODEL = "gpt-6.1-sol";
const definitions = Object.freeze([
  Object.freeze({ id: DEFAULT_MODEL, name: "GPT 6.1 Sol", env: "XINGCHI_SOL_API_KEY", legacyEnv: "XINGCHI_API_KEY" }),
  Object.freeze({ id: "gpt-6-astra", name: "GPT 6 Astra", env: "XINGCHI_ASTRA_API_KEY" }),
  Object.freeze({ id: "gpt-6.2-sol", name: "GPT 6.2 Sol", env: "OMNIAI_API_KEY", origin: "https://sub.omniai.cc", authMode: "authorization" }),
  Object.freeze({ id: "gpt-6.2-astra", name: "GPT 6.2 Astra", env: "OMNIAI_API_KEY", origin: "https://sub.omniai.cc", authMode: "authorization" }),
]);

function keyFor(model, env) {
  const value = env[model.env]?.trim() || (model.legacyEnv ? env[model.legacyEnv]?.trim() : "");
  return value || null;
}

function keyForRole(model, env, isAdmin = false) {
  // The 6.2 provider is split by account role. An administrator's dedicated
  // credential must never fall back to the regular-user credential.
  if (isAdmin && (model.id === "gpt-6.2-sol" || model.id === "gpt-6.2-astra")) {
    return env.ADMIN_OMNIAI_API_KEY?.trim() || null;
  }
  return keyFor(model, env);
}

function modelConfiguredByRole(id, env = process.env) {
  const model = definitions.find((candidate) => candidate.id === id);
  if (!model) return { user: false, admin: false };
  return { user: Boolean(keyForRole(model, env, false)), admin: Boolean(keyForRole(model, env, true)) };
}

function modelEnabled(id, overrides) {
  return overrides?.[id] !== false;
}

function modelAccess(overrides, env = process.env, { isAdmin = false } = {}) {
  return definitions.map((model) => ({
    id: model.id, name: model.name, enabled: modelEnabled(model.id, overrides), configured: Boolean(keyForRole(model, env, isAdmin)),
  }));
}

// Public catalogs contain only fixed identifiers and names, never credentials or
// the environment variable names used by the server-side routing table.
function availableModels(env = process.env, overrides, { isAdmin = false } = {}) {
  return definitions.filter((model) => modelEnabled(model.id, overrides) && keyForRole(model, env, isAdmin)).map(({ id, name }) => ({ id, name,
    ...(id === "gpt-6-astra" && env.XINGCHI_ASTRA_BALANCE_REQUIRED === "true"
      ? { availability: "balance_required", note: "Son üretim testinde sağlayıcı bu model grubu için yetersiz bakiye bildirdi. Bakiye eklendikten sonra yeniden deneyebilirsin." }
      : {}) }));
}

function resolveModel(id = DEFAULT_MODEL, env = process.env, { isAdmin = false } = {}) {
  const model = definitions.find((candidate) => candidate.id === id);
  if (!model) return null;
  return { id: model.id, name: model.name, apiKey: keyForRole(model, env, isAdmin), protocol: "responses", authMode: model.authMode || null,
    ...(model.origin ? { origin: model.origin } : {}) };
}

function modelCatalog(env = process.env, overrides, options) {
  return { object: "list", data: availableModels(env, overrides, options).map(({ id, api_format, supported_endpoint }) => ({ id, object: "model", created: 0, owned_by: "klyapi",
    ...(api_format ? { api_format, supported_endpoint } : {}) })) };
}

function serviceInfo(overrides, env = process.env, options) {
  const models = availableModels(env, overrides, options);
  return {
    model: DEFAULT_MODEL,
    models,
    generation_available: models.length > 0,
    message: models.length ? `${models.length} modele erişim açık.` : "Şu anda erişime açık metin modeli yok.",
  };
}

module.exports = { DEFAULT_MODEL, availableModels, resolveModel, modelCatalog, modelAccess, modelEnabled, modelConfiguredByRole, serviceInfo };
