(function expose(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) root.KlyStatusPage = api;
})(typeof window === "object" ? window : globalThis, function createStatusPage(root) {
  "use strict";
  const strings = {
    en: {
      pageTitle: "KlyAPI status", description: "KlyAPI service status and recent request health.", brandStatus: "status",
      consoleLabel: "KlyAPI console", navigation: "Service navigation", language: "Language", components: "Service components",
      footerBrand: "KLYAPI / ROUTED FOR IDEAS",
      console: "Open console", eyebrow: "SERVICE STATUS / LIVE VIEW", title: "KlyAPI systems, at a glance.", intro: "A clear view of gateway reachability, configured models and your recent request health.", notChecked: "Not checked yet", refresh: "Refresh", checking: "Checking systems…", reading: "Reading the public service status.", gateway: "GATEWAY", gatewayTitle: "KlyAPI gateway", checkingShort: "Checking…", gatewayWaiting: "The status endpoint has not replied yet.", models: "MODELS", modelsTitle: "Configured models", images: "IMAGES", imagesTitle: "Image tools", imageDetail: "Configuration is reported without sending a billable image request.", current: "CURRENT VIEW", account: "YOUR ACCOUNT", accountTitle: "Recent request health", accountIntro: "Only your own request metadata is shown here. Prompts and responses are never displayed.", history: "Open history ↗", session: "Checking your session…", sessionDetail: "Loading the latest private health summary.", publicNote: "Public service data is configuration-level; account health is private.", checkingPublic: "Checking public configuration…", gatewayReachable: "Gateway reachable", gatewayUnavailable: "Gateway status unavailable", configOnly: "Configuration reported", noModels: "No text model configured", modelConfigured: "{count} configured", modelUnavailable: "Model configuration unavailable", imageConfigured: "Generation configured", imageUnavailable: "Generation not configured", editUnavailable: "Editing unavailable", accountHealthy: "Recent requests look healthy", accountIssues: "Recent requests need attention", noAccountData: "No recent request data", signIn: "Sign in to view your private request health", accountUnavailable: "Private health is temporarily unavailable", lastSuccess: "Last success", lastError: "Last issue", requests: "Recent requests", success: "Success", error: "Error", unknown: "Unknown", cancelled: "Cancelled", inProgress: "In progress", noRecent: "No recent requests in the retained window.", model: "Model", status: "Status", updated: "Updated {time}" },
    tr: {
      pageTitle: "KlyAPI durumu", description: "KlyAPI hizmet durumu ve son isteklerinin sonuçları.", brandStatus: "durum",
      consoleLabel: "KlyAPI konsolu", navigation: "Hizmet menüsü", language: "Dil", components: "Hizmet bileşenleri",
      footerBrand: "KLYAPI / FİKİRLER İÇİN",
      console: "Konsolu aç", eyebrow: "HİZMET DURUMU / CANLI GÖRÜNÜM", title: "KlyAPI sistemlerini tek bakışta gör.", intro: "Geçidin erişilebilirliği, yapılandırılmış modeller ve son istek sağlığın tek yerde.", notChecked: "Henüz kontrol edilmedi", refresh: "Yenile", checking: "Sistemler kontrol ediliyor…", reading: "Herkese açık hizmet durumu okunuyor.", gateway: "GEÇİT", gatewayTitle: "KlyAPI geçidi", checkingShort: "Kontrol ediliyor…", gatewayWaiting: "Durum uç noktasından henüz yanıt gelmedi.", models: "MODELLER", modelsTitle: "Yapılandırılmış modeller", images: "GÖRSELLER", imagesTitle: "Görsel araçları", imageDetail: "Ücretli bir görsel isteği gönderilmeden yapılandırma gösterilir.", current: "GÜNCEL GÖRÜNÜM", account: "HESABIN", accountTitle: "Son istek sağlığı", accountIntro: "Burada yalnızca kendi istek üst verin gösterilir. İstem ve yanıtlar asla gösterilmez.", history: "Geçmişi aç ↗", session: "Oturumun kontrol ediliyor…", sessionDetail: "En son özel sağlık özeti yükleniyor.", publicNote: "Genel hizmet verileri yapılandırma düzeyindedir; hesap sağlığı özeldir.", checkingPublic: "Genel yapılandırma kontrol ediliyor…", gatewayReachable: "Geçide erişiliyor", gatewayUnavailable: "Geçit durumu alınamadı", configOnly: "Yapılandırma bilgisi", noModels: "Yapılandırılmış metin modeli yok", modelConfigured: "{count} yapılandırıldı", modelUnavailable: "Model yapılandırması alınamadı", imageConfigured: "Üretim yapılandırıldı", imageUnavailable: "Üretim yapılandırılmadı", editUnavailable: "Düzenleme kullanılamıyor", accountHealthy: "Son istekler sağlıklı görünüyor", accountIssues: "Son isteklerde dikkat gerekiyor", noAccountData: "Son istek verisi yok", signIn: "Özel istek sağlığını görmek için giriş yap", accountUnavailable: "Özel sağlık bilgisi geçici olarak alınamıyor", lastSuccess: "Son başarı", lastError: "Son sorun", requests: "Son istekler", success: "Başarılı", error: "Hata", unknown: "Bilinmiyor", cancelled: "İptal edildi", inProgress: "Devam ediyor", noRecent: "Saklama aralığında son istek yok.", model: "Model", status: "Durum", updated: "Güncellendi: {time}" }
  };
  function locale() { try { return root.localStorage?.getItem("klyapi-language") === "tr" ? "tr" : "en"; } catch { return "en"; } }
  function t(key, vars = {}) { let value = (strings[locale()] || strings.en)[key] || strings.en[key] || key; return value.replace(/\{(\w+)\}/g, (_, name) => vars[name] === undefined ? "" : String(vars[name])); }
  function byId(id) { return root.document?.getElementById(id); }
  function text(id, value) { const node = byId(id); if (node) node.textContent = value; }
  function setState(id, state) { const node = byId(id); if (node) { node.dataset.state = state; } }
  let currentPublic = null, currentActivity = null, activityAuthenticated = true, activityLoaded = false;
  let lastUpdated = null;
  function formatTime(value) { const date = value ? new Date(value) : null; if (!date || Number.isNaN(date.getTime())) return "—"; try { return new Intl.DateTimeFormat(locale() === "tr" ? "tr-TR" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(date); } catch { return date.toISOString(); } }
  function normalizePublicStatus(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) || value.name !== "KlyAPI" || !Array.isArray(value.models)) return { gateway: false, models: [], imageGeneration: false, imageEditing: false, providerStatus: "unconfigured" };
    const models = Array.isArray(value?.models) ? value.models.filter(item => item && typeof item.id === "string" && /^[a-z0-9._-]{1,80}$/i.test(item.id)).slice(0, 20).map(item => ({ id: item.id, name: typeof item.name === "string" ? item.name.slice(0, 80) : item.id })) : [];
    return { gateway: true, models, imageGeneration: value?.image_generation_available === true, imageEditing: value?.image_editing_available === true, providerStatus: value?.provider_status === "configured" ? "configured" : "unconfigured" };
  }
  function normalizeActivity(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.items) || !Array.isArray(value.model_health) || !Number.isSafeInteger(value.total) || value.total < 0) return null;
    const rows = Array.isArray(value?.items) ? value.items.slice(0, 5).filter(row => row && typeof row === "object" && typeof row.status === "string") : [];
    const health = Array.isArray(value?.model_health) ? value.model_health.slice(0, 20).filter(row => row && typeof row.model === "string").map(row => ({ model: row.model.slice(0, 80), lastSuccess: row.last_success_at, lastError: row.last_error_at, errorCode: typeof row.last_error_code === "string" ? row.last_error_code.slice(0, 80) : null })) : [];
    return { rows, health, total: Number.isSafeInteger(value?.total) && value.total >= 0 ? value.total : 0 };
  }
  function classifyActivityResponse(status, value) {
    if (status === 401) return { authenticated: false, activity: null };
    return { authenticated: true, activity: status === 200 ? normalizeActivity(value) : null };
  }
  function translateFor(language, key, vars = {}) { let value = (strings[language] || strings.en)[key] || strings.en[key] || key; return value.replace(/\{(\w+)\}/g, (_, name) => vars[name] === undefined ? "" : String(vars[name])); }
  function applyLocale() {
    root.document.documentElement.lang = locale();
    root.document.title = t("pageTitle");
    root.document.querySelector('meta[name="description"]').setAttribute("content", t("description"));
    for (const [selector, key] of [[".status-brand", "consoleLabel"], [".status-nav", "navigation"], [".status-locale", "language"], [".status-grid", "components"]]) {
      root.document.querySelector(selector).setAttribute("aria-label", t(key));
    }
    text("status-brand-label", t("brandStatus"));
    text("status-footer-brand", t("footerBrand"));
    const ids = { "status-console-link":"console", "status-eyebrow":"eyebrow", "status-title":"title", "status-intro":"intro", "status-refresh-label":"refresh", "overall-heading":"current", "gateway-kicker":"gateway", "gateway-title":"gatewayTitle", "models-kicker":"models", "models-title":"modelsTitle", "images-kicker":"images", "images-title":"imagesTitle", "account-kicker":"account", "account-heading":"accountTitle", "account-intro":"accountIntro", "account-history-link":"history", "status-footer-note":"publicNote" };
    for (const [id,key] of Object.entries(ids)) text(id, t(key));
    text("status-updated", lastUpdated ? t("updated", { time: formatTime(lastUpdated) }) : t("notChecked"));
    if (currentPublic) renderPublic(currentPublic); else { text("gateway-state", t("checkingShort")); text("gateway-detail", t("gatewayWaiting")); text("model-state", t("checkingShort")); text("image-state", t("checkingShort")); text("image-detail", t("imageDetail")); }
    if (activityLoaded) renderActivity(currentActivity, activityAuthenticated); else { text("account-state", t("session")); text("account-detail", t("sessionDetail")); }
    if (!currentPublic || byId("status-refresh").disabled) {
      text("overall-state", t("checking"));
      text("overall-detail", t("reading"));
    }
    root.document.querySelectorAll("[data-locale]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.locale === locale())));
  }
  function renderPublic(publicStatus) {
    text("gateway-state", publicStatus.gateway ? t("gatewayReachable") : t("gatewayUnavailable")); text("gateway-detail", publicStatus.gateway ? t("configOnly") : t("gatewayUnavailable")); setState("gateway-state", publicStatus.gateway ? "up" : "down");
    text("model-state", !publicStatus.gateway ? t("modelUnavailable") : publicStatus.models.length ? t("modelConfigured", { count: publicStatus.models.length }) : t("noModels")); const modelList = byId("model-list"); if (modelList) { modelList.replaceChildren(...publicStatus.models.map(model => { const item = root.document.createElement("span"); item.textContent = model.name || model.id; item.title = model.id; return item; })); }
    text("image-state", !publicStatus.gateway ? t("modelUnavailable") : publicStatus.imageGeneration ? t("imageConfigured") : t("imageUnavailable")); text("image-detail", `${!publicStatus.gateway ? t("modelUnavailable") : publicStatus.imageGeneration ? t("imageConfigured") : t("imageUnavailable")} · ${t("editUnavailable")}`); setState("image-state", !publicStatus.gateway ? "down" : publicStatus.imageGeneration ? "up" : "down");
    const overall = publicStatus.gateway ? "up" : "down"; setState("overall-dot", overall); text("overall-state", publicStatus.gateway ? t("gatewayReachable") : t("gatewayUnavailable")); text("overall-detail", publicStatus.gateway ? t("configOnly") : t("gatewayUnavailable"));
  }
  function renderActivity(activity, authenticated = true) {
    const health = byId("account-health-list"), rows = byId("account-request-list");
    if (!authenticated) { setState("account-dot", "down"); text("account-state", t("signIn")); text("account-detail", t("sessionDetail")); health.hidden = true; rows.hidden = true; return; }
    if (!activity) { setState("account-dot", "down"); text("account-state", t("accountUnavailable")); text("account-detail", t("sessionDetail")); health.hidden = true; rows.hidden = true; return; }
    const hasIssues = activity.rows.some(row => ["error", "unknown", "cancelled"].includes(row.status)) || activity.health.some(row => row.lastError && (!row.lastSuccess || row.lastError > row.lastSuccess));
    setState("account-dot", hasIssues ? "down" : activity.total ? "up" : "down"); text("account-state", activity.total ? (hasIssues ? t("accountIssues") : t("accountHealthy")) : t("noAccountData")); text("account-detail", activity.total ? `${activity.total} · ${t("requests")}` : t("noRecent"));
    health.replaceChildren(...activity.health.map(item => { const box = root.document.createElement("div"); const strong = root.document.createElement("strong"); strong.textContent = item.model; const span = root.document.createElement("span"); span.textContent = `${t("lastSuccess")}: ${formatTime(item.lastSuccess)} · ${t("lastError")}: ${formatTime(item.lastError)}`; box.append(strong, span); return box; })); health.hidden = !activity.health.length;
    rows.replaceChildren(...activity.rows.map(row => { const box = root.document.createElement("div"); const strong = root.document.createElement("strong"); strong.textContent = row.model || "—"; const span = root.document.createElement("span"); span.textContent = `${t("status")}: ${t(row.status === "success" ? "success" : row.status === "error" ? "error" : row.status === "cancelled" ? "cancelled" : row.status === "in_progress" ? "inProgress" : "unknown")} · ${formatTime(row.started_at)}`; box.append(strong, span); return box; })); rows.hidden = !activity.rows.length;
  }
  async function json(url) { const response = await root.fetch(url, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }); let body = null; try { body = await response.json(); } catch {} return { response, body }; }
  async function refresh() {
    const button = byId("status-refresh");
    button.disabled = true;
    text("overall-state", t("checking"));
    text("overall-detail", t("reading"));
    const [publicResult, activityResult] = await Promise.all([
      json("/api/status").catch(() => ({ response: null, body: null })),
      json("/api/activity?limit=5").catch(() => ({ response: null, body: null })),
    ]);
    currentPublic = normalizePublicStatus(publicResult.response?.ok ? publicResult.body : null);
    const account = classifyActivityResponse(activityResult.response?.status, activityResult.body);
    currentActivity = account.activity;
    activityAuthenticated = account.authenticated;
    activityLoaded = true;
    lastUpdated = new Date();
    renderPublic(currentPublic);
    renderActivity(currentActivity, activityAuthenticated);
    text("status-updated", t("updated", { time: formatTime(lastUpdated) }));
    button.disabled = false;
  }
  function init() { if (!root.document) return; applyLocale(); root.document.querySelectorAll("[data-locale]").forEach(button => button.addEventListener("click", () => { try { root.localStorage?.setItem("klyapi-language", button.dataset.locale); } catch {} applyLocale(); root.dispatchEvent(new root.CustomEvent("klyapi:languagechange", { detail: { language: button.dataset.locale } })); })); root.addEventListener("klyapi:languagechange", applyLocale); byId("status-refresh")?.addEventListener("click", refresh); refresh(); }
  if (root.document) { if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init, { once: true }); else init(); }
  return { strings, locale, translate: t, translateFor, normalizePublicStatus, normalizeActivity, classifyActivityResponse, formatTime };
});
