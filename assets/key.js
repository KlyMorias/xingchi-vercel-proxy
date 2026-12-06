(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const state = { user: null, users: [], key: null, keys: [], keyEditId: null, secret: null, revealed: false, busy: false, daily: null, unlimited: false, minute: null, model: "gpt-6.1-sol", exampleLanguage: "curl", loaded: false, snapshot: null, userMode: "create", view: "overview", usersLoadedAt: 0, lastRefreshAt: 0, lastRefreshAttempt: 0, stale: false, clockOffset: 0, resets: {}, remaining: {}, usageStatus: "unavailable" };
  let toastTimeout;
  let refreshPromise;
  let usersPromise;
  let refreshTimer;
  let countdownTimer;
  let commandIndex = 0;
  let playground;
  let activity;
  let playgroundPromise;
  let suspended = false;
  let lifecycleRevision = 0;
  let identityRevision = 0;
  let authenticationPromise;
  let authenticationRevision = 0;
  let usersRequestRevision = 0;
  const requestControllers = new Set();
  const AUTO_REFRESH_MS = 60000;
  const USER_CACHE_MS = 30000;
  const MODEL_NAMES = Object.freeze({ "gpt-6.1-sol": "GPT 6.1 Sol", "gpt-6-astra": "GPT 6 Astra", "gpt-6.2-sol": "GPT 6.2 Sol", "gpt-6.2-astra": "GPT 6.2 Astra" });
  // Keep this guide deliberately conservative: these are the routes exposed by
  // this console. Image generation is a separate GPT Image 2.6 tool, and image
  // editing is not enabled because the configured provider rejected that route.
  const MODEL_CAPABILITIES = Object.freeze({
    textRoutes: "/api/v1/responses · /api/v1/chat/completions · /api/v1/messages",
    textModes: "Responses · Chat Completions · Messages",
    imageGeneration: "GPT Image 2.6 · ayrı araç",
    imageEditing: "Şu an desteklenmiyor",
  });
  let modelCatalogSignature = "";
  let modelCatalog = [];
  let modelHealth;
  let modelAccess = null;
  let modelAccessRequest = null;
  let modelAccessMessage = "";
  let modelAccessError = false;
  let adminModels = null;
  let adminModelsRequest = null;
  let adminModelsMessage = "";
  let adminModelsError = false;
  let editingModelId = null;
  let adminModelEditorOpen = false;
  let adminModelInitialValues = null;
  const validModelId = (id) => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id)
    && !["__proto__", "constructor", "prototype", "default"].includes(id.toLowerCase());
  const REASONING_EFFORTS = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
  const NO_TEXT_MODELS = "Şu anda kullanılabilir metin modeli yok.";

  const localeTag = () => window.KlyI18n?.localeTag?.() || "tr-TR";
  const translate = (value) => window.KlyI18n?.translate?.(value) || value;
  const interpolate = (template, values) => Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{{${key}}}`, String(value)), translate(template));
  const formattedNumber = (number) => new Intl.NumberFormat(localeTag()).format(number);
  const tokenCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const countLabel = (value) => value === null ? "—" : formattedNumber(value);
  const timestamp = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && new Date(parsed).toISOString().replace(".000Z", "Z") === value.replace(".000Z", "Z") ? parsed : NaN;
  };
  const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  function usageCounts(value, suffix = "") {
    if (!record(value)) return null;
    const input = tokenCount(value[`input_tokens${suffix}`]);
    const output = tokenCount(value[`output_tokens${suffix}`]);
    const total = tokenCount(value[`total_tokens${suffix}`]);
    return input !== null && output !== null && total !== null && Number.isSafeInteger(input + output)
      && total === input + output ? { input, output, total } : null;
  }
  function accountingRecord(value) {
    if (!record(value) || value.source !== "provider_usage" || !["complete", "partial"].includes(value.status)
      || value.quota_scope !== "application_daily" || value.provider_balance !== null
      || value.provider_balance_status !== "not_exposed" || value.reserved_kind !== "admission_estimate"
      || tokenCount(value.unknown_requests_today) === null || typeof value.legacy_usage_unknown !== "boolean"
      || (value.status === "complete" && (value.unknown_requests_today > 0 || value.legacy_usage_unknown))) return null;
    if (value.last_settlement !== null) {
      const receipt = value.last_settlement;
      if (!record(receipt) || !usageCounts(receipt) || !Number.isFinite(timestamp(receipt.recorded_at))
        || !(receipt.response_id === null || typeof receipt.response_id === "string")
        || !(receipt.model === null || typeof receipt.model === "string")) return null;
    }
    return value;
  }
  const dateLabel = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat(localeTag(), { day: "numeric", month: "long", year: "numeric" }).format(date);
  };

  function clearSensitiveKey() {
    state.secret = null;
    state.revealed = false;
    renderSecret();
    playground?.clearKey?.();
  }

  function canAdminister(user = state.user) {
    return user?.can_administer === true;
  }

  function synchronizeUser(user) {
    if (!user || typeof user.username !== "string") return;
    const changed = state.user && (state.user.username.toLowerCase() !== user.username.toLowerCase()
      || state.user.role !== user.role || canAdminister(state.user) !== canAdminister(user));
    if (changed) {
      identityRevision++;
      playground?.clear?.();
      clearSensitiveKey();
      activity?.clear();
      state.keys = [];
      state.key = null;
      byId("project-key-list").replaceChildren();
      state.users = [];
      state.usersLoadedAt = 0;
      byId("user-list").replaceChildren();
      byId("users-count").textContent = "—";
      byId("user-match-count").textContent = "";
      for (const id of ["user-dialog", "password-dialog", "command-dialog", "project-keys-dialog"]) {
        if (byId(id).open) byId(id).close();
      }
    }
    state.user = user;
    if (changed) {
      clearModelAccess();
      clearAdminModels();
      if (state.view === "models") { loadModelAccess(); loadAdminModels(); }
    }
    for (const id of ["sidebar-user", "account-name"]) {
      byId(id).dataset.noTranslate = "";
      byId(id).textContent = user.username;
    }
    for (const id of ["sidebar-avatar", "account-avatar"]) byId(id).textContent = user.username.slice(0, 1).toUpperCase();
    byId("sidebar-role").textContent = translate(user.role === "admin" ? "Yönetici" : "Kullanıcı");
    byId("nav-users").hidden = !canAdminister(user);
    if (state.view === "users" && !canAdminister(user)) selectView("overview", { historyMode: "replace", focus: false });
  }

  function announce(message, success = false) {
    const box = byId("message-box");
    box.textContent = translate(message);
    box.classList.toggle("success", success);
    box.setAttribute("role", success ? "status" : "alert");
    box.hidden = false;
    if (state.view !== "overview") toast(message);
  }

  function clearMessage() {
    byId("message-box").hidden = true;
    byId("message-box").textContent = "";
  }

  function toast(message) {
    clearTimeout(toastTimeout);
    const box = byId("toast");
    box.querySelector("span").textContent = translate(message);
    box.hidden = false;
    toastTimeout = setTimeout(() => { box.hidden = true; }, 2500);
  }

  function setBusy(value) {
    state.busy = value;
    for (const id of ["create-key", "rotate-key", "revoke-key"]) byId(id).disabled = value || !state.loaded;
    byId("retry-keys").disabled = value;
    byId("key-active").setAttribute("aria-busy", String(value));
    for (const id of ["access-manage-keys", "manage-project-keys", "next-manage-keys", "save-project-key", "project-key-select"]) byId(id).disabled = value || !state.loaded;
    byId("project-key-list").querySelectorAll("button").forEach(button => { button.disabled = value || button.dataset.current === "true"; });
  }

  function updateExample() {
    const key = state.secret && state.revealed ? state.secret : "YOUR_KEY";
    const unavailable = translate(NO_TEXT_MODELS);
    byId("code-example").textContent = state.model ? exampleFor(key) : unavailable;
    if (byId("overview-code")) byId("overview-code").textContent = state.model ? exampleFor(key, state.exampleLanguage) : unavailable;
    const language = { curl: ["cURL", "quickstart.sh"], javascript: ["JavaScript", "quickstart.mjs"], python: ["Python", "quickstart.py"] }[state.exampleLanguage];
    if (byId("example-language-tag")) byId("example-language-tag").textContent = language[0];
    const file = byId("example-file");
    if (file) {
      const icon = file.querySelector("svg");
      file.replaceChildren(...(icon ? [icon] : []), document.createTextNode(language[1]));
    }
    document.querySelectorAll("[data-example-language]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.exampleLanguage === state.exampleLanguage)));
    // The one-time secret is already present in memory immediately after a
    // successful key creation. Show it in the generated config without
    // requiring a second "reveal" click; the surrounding setup panel warns
    // that this file contains the personal key. Keep request examples masked
    // until the user explicitly reveals the key.
    if (byId("codex-config")) byId("codex-config").textContent = state.model ? codexConfig() : unavailable;
    for (const id of ["copy-example", "copy-overview-code", "copy-codex-config", "download-codex-config", "save-large-profile", "download-large-profile", "copy-model-id"]) {
      if (byId(id)) byId(id).disabled = !state.model;
    }
  }

  function exampleFor(key, language = "curl") {
    const greeting = (window.KlyI18n?.locale?.() || "tr") === "tr" ? "Merhaba!" : "Hello!";
    if (language === "javascript") return [
      'const response = await fetch("https://klyapi.vercel.app/api/v1/responses", {',
      '  method: "POST",',
      '  headers: {',
      `    Authorization: "Bearer ${key}",`,
      '    "Content-Type": "application/json",',
      '  },',
      '  body: JSON.stringify({',
      `    model: "${state.model}",`,
      `    input: ${JSON.stringify(greeting)},`,
      '    max_output_tokens: 256,',
      '  }),',
      '});',
      'if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);',
      'console.log(await response.json());',
    ].join("\n");
    if (language === "python") return [
      'import json',
      'import urllib.request',
      '',
      'payload = {',
      `    "model": "${state.model}",`,
      `    "input": ${JSON.stringify(greeting)},`,
      '    "max_output_tokens": 256,',
      '}',
      'request = urllib.request.Request(',
      '    "https://klyapi.vercel.app/api/v1/responses",',
      '    data=json.dumps(payload).encode("utf-8"),',
      '    headers={',
      `        "Authorization": "Bearer ${key}",`,
      '        "Content-Type": "application/json",',
      '    },',
      '    method="POST",',
      ')',
      'with urllib.request.urlopen(request) as response:',
      '    print(json.dumps(json.load(response), ensure_ascii=False, indent=2))',
    ].join("\n");
    return [
      "curl https://klyapi.vercel.app/api/v1/responses \\",
      `  -H "Authorization: Bearer ${key}" \\`,
      '  -H "Content-Type: application/json" \\',
      "  -d '{",
      `    "model": "${state.model}",`,
      `    "input": ${JSON.stringify(greeting)},`,
      '    "max_output_tokens": 256',
      "  }'",
    ].join("\n");
  }

  function renderSecret() {
    const keyValue = byId("key-value");
    keyValue.textContent = state.secret && state.revealed ? state.secret : `${state.key?.prefix || "kly_"}••••••••••••••••••••••••••••`;
    keyValue.classList.toggle("revealed", Boolean(state.secret && state.revealed));
    byId("reveal-key").hidden = !state.secret;
    byId("copy-key").hidden = !state.secret;
    byId("reveal-key").setAttribute("aria-pressed", String(state.revealed));
    byId("reveal-key").setAttribute("aria-label", translate(state.revealed ? "Anahtarı gizle" : "Anahtarı göster"));
    byId("reveal-key").title = translate(state.revealed ? "Anahtarı gizle" : "Anahtarı göster");
    byId("key-setup-link").hidden = !state.secret;
    byId("key-help").classList.toggle("new-key", Boolean(state.secret));
    byId("key-help").querySelector("span").textContent = state.secret
      ? "Anahtarını şimdi kopyalayıp kaydet. Sayfadan ayrılınca tamamı tekrar gösterilmez."
      : "Anahtarın tamamı tekrar gösterilemez. Kaybettiysen yeni bir anahtar oluşturabilirsin.";
    updateExample();
  }

  function renderService(service) {
    const available = service?.generation_available === true;
    byId("service-notice").classList.toggle("available", available);
    byId("service-title").textContent = translate(available ? "API bağlantısı yapılandırıldı" : "Sunucu ayarı bekleniyor");
    byId("service-message").textContent = translate(service?.message || "Model yanıtını deneme alanından kontrol edebilirsin.");
    byId("service-tag").textContent = translate(available ? "Tanımlı" : "Bekleniyor");
  }

  function renderModels(service) {
    const offered = Array.isArray(service?.models) ? service.models : [{ id: service?.model || "gpt-6.1-sol" }];
    const ids = [...new Set(offered.map((model) => model?.id).filter(validModelId))];
    modelCatalog = ids.map((id) => {
      const item = offered.find((model) => model?.id === id);
      const name = typeof item?.name === "string" && item.name.trim() && !/[\u0000-\u001f\u007f]/.test(item.name)
        ? item.name.trim().slice(0, 120) : MODEL_NAMES[id] || id;
      return { id, name, availability: item?.availability === "balance_required" ? "balance_required" : "configured",
        note: typeof item?.note === "string" ? item.note.slice(0, 300) : "" };
    });
    if (!ids.includes(state.model)) state.model = ids[0] || "";
    const signature = JSON.stringify([localeTag(), modelCatalog]);
    if (modelCatalogSignature !== signature || !byId("model-catalog").dataset.loaded) {
      modelCatalogSignature = signature;
      const catalog = byId("model-catalog");
      catalog.dataset.loaded = "true";
      catalog.replaceChildren();
      byId("setup-model").replaceChildren();
      for (const id of ids) {
        const item = modelCatalog.find((model) => model.id === id);
        const displayName = item.name || id;
        const needsBalance = item.availability === "balance_required";
        const card = element("article", "model-catalog-card panel");
        const heading = element("div", "model-catalog-heading");
        heading.append(element("span", "model-catalog-icon", "G"));
        const identity = element("div");
        identity.append(element("span", "model-status", "API kataloğu"), element("h2", "", displayName), element("p", "", id, true));
        heading.append(identity, element("span", `outline-badge ${needsBalance ? "warning" : "active"}`, needsBalance ? "Bakiye gerekli" : "Sunuluyor"));
        const details = element("div", "model-catalog-meta");
        for (const [label, value] of [["API yolları", MODEL_CAPABILITIES.textRoutes], ["Metin", MODEL_CAPABILITIES.textModes],
          ["Görsel üretimi", MODEL_CAPABILITIES.imageGeneration], ["Görsel düzenleme", MODEL_CAPABILITIES.imageEditing]]) {
          const item = element("div");
          item.append(element("span", "", label), element("code", "", value));
          details.append(item);
        }
        const use = element("button", "button subtle", "Bu modelle kur");
        use.type = "button";
        const footer = element("div", "model-catalog-note");
        const option = element("option", "", needsBalance ? `${displayName} · ${translate("Bakiye gerekli")}` : displayName, true);
        option.value = id;
        byId("setup-model").append(option);
        use.addEventListener("click", () => { setModel(id); selectView("setup"); });
        const tryModel = element("button", "button subtle", "Modeli dene");
        tryModel.type = "button";
        tryModel.addEventListener("click", () => { setModel(id); selectView("playground"); });
        footer.append(element("span", "", translate(item.note || "Metin API’leri hazır. Görsel üretimi ayrı araçla sunulur; görsel düzenleme şu an desteklenmiyor.")), use, tryModel);
        const observed = element("p", "model-observed", "Hesabındaki son kullanım kontrol ediliyor…");
        observed.dataset.model = id;
        card.append(heading, details, observed, footer);
        catalog.append(card);
      }
      if (!ids.length) catalog.append(element("p", "users-empty", NO_TEXT_MODELS));
      if (modelHealth !== undefined) renderModelHealth(modelHealth);
    }
    byId("setup-model").disabled = !ids.length;
    byId("setup-model").value = ids.includes(state.model) ? state.model : "";
    byId("active-model-count").textContent = `${formattedNumber(ids.length)} model sunuluyor`;
    byId("setup-selected-model").dataset.noTranslate = "";
    byId("setup-selected-model").textContent = state.model || "—";
    byId("model-id").value = state.model;
    updateModelNote();
    playground?.setModels?.(modelCatalog);
  }

  function updateModelNote() {
    const selected = modelCatalog.find((model) => model.id === state.model);
    const needsBalance = selected?.availability === "balance_required";
    byId("setup-model-note").textContent = !selected ? translate(NO_TEXT_MODELS)
      : needsBalance ? translate(selected.note || "Bu model için sağlayıcı hesabında özel bakiye gerekiyor.")
        : translate("Seçimin yapılandırma dosyasına ve istek örneklerine uygulanır.");
    byId("setup-model-note").classList.toggle("warning", needsBalance);
  }

  function renderModelAccess() {
    const panel = byId("model-access-panel");
    const list = byId("model-access-list");
    const reload = byId("refresh-model-access");
    const status = byId("model-access-status");
    const visible = !suspended && canAdminister();
    panel.hidden = !visible;
    status.textContent = visible ? translate(modelAccessMessage) : "";
    status.classList.toggle("warning", visible && modelAccessError);
    reload.setAttribute("aria-disabled", String(Boolean(modelAccessRequest)));
    list.setAttribute("aria-busy", String(Boolean(modelAccessRequest)));
    const focused = document.activeElement?.dataset?.accessModel;
    list.replaceChildren();
    if (!visible) return;
    for (const model of modelAccess || []) {
      const row = element("li", "model-access-row");
      const identity = element("div", "model-access-identity");
      identity.append(element("strong", "", model.name, true), element("code", "", model.id, true));
      const availability = element("div", "model-access-availability");
      availability.append(
        element("span", `outline-badge${model.enabled ? " active" : ""}`, model.enabled ? "Erişim açık" : "Erişim kapalı"),
        element("span", "model-access-provider", model.configured ? "Sağlayıcı tanımlı" : "Sağlayıcı ayarı eksik"),
      );
      const label = model.enabled ? "Erişimi kapat" : "Erişimi aç";
      const button = actionButton(label, () => loadModelAccess({ model: model.id, enabled: !model.enabled }));
      button.dataset.accessModel = model.id;
      button.setAttribute("aria-label", interpolate(model.enabled ? "{{model}} erişimini kapat" : "{{model}} erişimini aç", { model: model.name }));
      button.setAttribute("aria-disabled", String(Boolean(modelAccessRequest)));
      row.append(identity, availability, button);
      list.append(row);
      if (focused === model.id) button.focus({ preventScroll: true });
    }
  }

  function clearModelAccess() {
    modelAccess = null;
    modelAccessRequest = null;
    modelAccessMessage = "";
    modelAccessError = false;
    renderModelAccess();
  }

  async function loadModelAccess(change) {
    if (suspended || !canAdminister() || modelAccessRequest) return;
    const request = {};
    modelAccessRequest = request;
    modelAccessMessage = change ? "Model erişimi kaydediliyor…" : "Model erişimi alınıyor…";
    modelAccessError = false;
    renderModelAccess();
    try {
      const data = await api("/api/model-access", change ? "PATCH" : "GET", change);
      if (modelAccessRequest !== request) return;
      if (!Array.isArray(data?.models) || !data.models.every((model) => model && typeof model.id === "string"
        && typeof model.name === "string" && typeof model.enabled === "boolean" && typeof model.configured === "boolean")) {
        throw new Error("Model erişimi verisi geçersiz.");
      }
      modelAccess = data.models;
      if (change) {
        if (refreshPromise) await refreshPromise;
        if (modelAccessRequest !== request) return;
        const service = state.snapshot?.service;
        if (Array.isArray(service?.models)) {
          const disabled = new Set(modelAccess.filter((model) => !model.enabled).map((model) => model.id));
          state.snapshot = { ...state.snapshot, service: { ...service, models: service.models.filter((model) => !disabled.has(model.id)) } };
          renderModels(state.snapshot.service);
          updateExample();
        }
        await refresh({ background: true, allowBusy: true });
        if (modelAccessRequest !== request) return;
      }
      modelAccessMessage = change ? "Model erişimi güncellendi." : "";
    } catch (error) {
      if (modelAccessRequest !== request) return;
      modelAccessMessage = change ? "Model erişimi kaydedilemedi. Yenileyip tekrar dene." : "Model erişimi alınamadı. Tekrar dene.";
      modelAccessError = true;
    } finally {
      if (modelAccessRequest === request) {
        modelAccessRequest = null;
        renderModelAccess();
      }
    }
  }

  const adminModelFields = ["id", "name", "base-url", "upstream", "admin-key", "user-key", "clear-admin-key", "clear-user-key", "auth-mode", "context-window", "reasoning", "image-input"];

  function resetAdminModelEditor() {
    editingModelId = null;
    adminModelEditorOpen = false;
    adminModelInitialValues = null;
    for (const field of adminModelFields) {
      const input = byId(`admin-model-${field}`);
      input.value = "";
      input.checked = false;
    }
    byId("admin-model-id").readOnly = false;
    byId("admin-model-form").hidden = true;
    byId("admin-model-form-message").textContent = "";
    byId("admin-model-form-message").hidden = true;
  }

  function clearAdminModels() {
    adminModels = null;
    adminModelsRequest = null;
    adminModelsMessage = "";
    adminModelsError = false;
    resetAdminModelEditor();
    renderAdminModels();
  }

  function renderAdminModels() {
    const visible = !suspended && canAdminister() && state.view === "models";
    const busy = Boolean(adminModelsRequest);
    byId("admin-models-panel").hidden = !visible;
    byId("admin-models-status").textContent = visible ? translate(adminModelsMessage) : "";
    byId("admin-models-status").classList.toggle("warning", visible && adminModelsError);
    byId("admin-model-form").hidden = !visible || !adminModelEditorOpen;
    for (const id of ["refresh-admin-models", "add-admin-model", "save-admin-model"]) byId(id).disabled = busy;
    for (const field of adminModelFields) byId(`admin-model-${field}`).disabled = busy;
    const list = byId("admin-model-list");
    list.setAttribute("aria-busy", String(busy));
    list.replaceChildren();
    if (!visible) return;
    if (adminModels && !adminModels.length) list.append(element("li", "admin-model-empty", "Henüz model yok."));
    for (const model of adminModels || []) {
      const row = element("li", "admin-model-row");
      const identity = element("div", "model-access-identity");
      identity.append(element("strong", "", model.name, true), element("code", "", model.id, true), element("span", "admin-model-url", model.base_url, true));
      const details = element("div", "admin-model-details");
      details.append(element("span", "outline-badge", model.builtin ? "Yerleşik" : "Özel"),
        element("span", "", model.admin_configured ? "Owner anahtarı tanımlı" : "Owner anahtarı eksik"),
        element("span", "", model.user_configured ? "User anahtarı tanımlı" : "User anahtarı eksik"));
      const actions = element("div", "admin-model-actions");
      const edit = actionButton("Düzenle", () => openAdminModelEditor(model), busy);
      edit.setAttribute("aria-label", interpolate("{{model}} modelini düzenle", { model: model.name }));
      const remove = actionButton("Sil", () => deleteAdminModel(model), busy);
      remove.setAttribute("aria-label", interpolate("{{model}} modelini sil", { model: model.name }));
      actions.append(edit, remove);
      row.append(identity, details, actions);
      list.append(row);
    }
  }

  function openAdminModelEditor(model) {
    if (suspended || !canAdminister() || state.view !== "models" || adminModelsRequest) return;
    resetAdminModelEditor();
    editingModelId = model?.id || null;
    adminModelEditorOpen = true;
    byId("admin-model-editor-title").textContent = translate(model ? "Modeli düzenle" : "Model ekle");
    const values = { id: model?.id || "", name: model?.name || "", "base-url": model?.base_url || "", upstream: model?.upstream_model || "",
      "auth-mode": model?.auth_mode || "authorization", "context-window": String(model?.context_window || 128000),
      reasoning: (model?.reasoning_efforts || ["low", "medium", "high"]).join(", ") };
    for (const [field, value] of Object.entries(values)) byId(`admin-model-${field}`).value = value;
    byId("admin-model-id").readOnly = Boolean(model);
    byId("admin-model-image-input").checked = model?.image_input === true;
    adminModelInitialValues = { context_window: values["context-window"], reasoning_efforts: values.reasoning, image_input: byId("admin-model-image-input").checked };
    byId("admin-model-admin-key-status").textContent = translate(model?.admin_configured ? "Tanımlı; boş bırakırsan korunur." : "Henüz tanımlı değil.");
    byId("admin-model-user-key-status").textContent = translate(model?.user_configured ? "Tanımlı; boş bırakırsan korunur." : "Henüz tanımlı değil.");
    renderAdminModels();
    byId(model ? "admin-model-name" : "admin-model-id").focus();
  }

  function safeAdminModels(data) {
    if (!Array.isArray(data?.models) || data.models.length > 100) throw new Error("Invalid model metadata");
    return data.models.map(model => {
      if (!record(model) || !validModelId(model.id) || typeof model.name !== "string" || model.name.length > 120
        || typeof model.base_url !== "string" || model.base_url.length > 512 || typeof model.upstream_model !== "string"
        || typeof model.admin_configured !== "boolean" || typeof model.user_configured !== "boolean") throw new Error("Invalid model metadata");
      const safe = { id: model.id, name: model.name || model.id, base_url: model.base_url, upstream_model: model.upstream_model,
        auth_mode: model.auth_mode === "x-api-key" ? "x-api-key" : "authorization", admin_configured: model.admin_configured,
        user_configured: model.user_configured, builtin: model.builtin === true, enabled: model.enabled === true };
      if (Number.isSafeInteger(model.context_window) && model.context_window >= 1024 && model.context_window <= 10000000) safe.context_window = model.context_window;
      if (typeof model.image_input === "boolean") safe.image_input = model.image_input;
      if (Array.isArray(model.reasoning_efforts) && model.reasoning_efforts.every(value => REASONING_EFFORTS.has(value))) safe.reasoning_efforts = [...new Set(model.reasoning_efforts)];
      return safe;
    });
  }

  async function loadAdminModels(method = "GET", payload) {
    if (suspended || !canAdminister() || state.view !== "models" || adminModelsRequest) return;
    const request = {};
    adminModelsRequest = request;
    adminModelsMessage = method === "GET" ? "Model yapılandırması alınıyor…" : method === "DELETE" ? "Model siliniyor…" : "Model kaydediliyor…";
    adminModelsError = false;
    renderAdminModels();
    try {
      const data = await api("/api/admin-models", method, payload);
      if (adminModelsRequest !== request) return;
      adminModels = safeAdminModels(data);
      if (method !== "GET") {
        resetAdminModelEditor();
        if (refreshPromise) await refreshPromise;
        if (adminModelsRequest !== request) return;
        await refresh({ background: true, allowBusy: true });
        if (adminModelsRequest !== request) return;
        clearModelAccess();
        await loadModelAccess();
        if (adminModelsRequest !== request) return;
      }
      adminModelsMessage = method === "GET" ? "" : method === "POST" ? "Model eklendi." : method === "DELETE" ? "Model silindi." : "Model güncellendi.";
    } catch {
      if (adminModelsRequest !== request) return;
      adminModelsMessage = method === "GET" ? "Model yapılandırması alınamadı. Tekrar dene." : method === "DELETE" ? "Model silinemedi. Yenileyip tekrar dene." : "Model kaydedilemedi. Alanları kontrol edip tekrar dene.";
      adminModelsError = true;
    } finally {
      if (adminModelsRequest === request) {
        adminModelsRequest = null;
        renderAdminModels();
      }
    }
  }

  async function saveAdminModel(event) {
    event.preventDefault();
    if (suspended || !canAdminister() || state.view !== "models" || adminModelsRequest || !adminModelEditorOpen) {
      byId("admin-model-admin-key").value = "";
      byId("admin-model-user-key").value = "";
      return;
    }
    const adminKey = byId("admin-model-admin-key").value.trim();
    const userKey = byId("admin-model-user-key").value.trim();
    const value = field => byId(`admin-model-${field}`).value.trim();
    const payload = { id: editingModelId || value("id"), name: value("name"), base_url: value("base-url"), upstream_model: value("upstream"), auth_mode: value("auth-mode") };
    const contextRaw = value("context-window");
    const context = Number(contextRaw);
    const reasoningRaw = value("reasoning");
    const reasoning = [...new Set(reasoningRaw.split(",").map(part => part.trim()).filter(Boolean))];
    const image = byId("admin-model-image-input").checked;
    let error = "";
    if (!validModelId(payload.id) || !payload.name || payload.name.length > 120 || !payload.upstream_model || payload.upstream_model.length > 200
      || /[\x00-\x1f\x7f]/.test(payload.name + payload.upstream_model) || !/^https:\/\/[^\s\\]+$/i.test(payload.base_url) || payload.base_url.length > 512
      || !["authorization", "x-api-key"].includes(payload.auth_mode) || !Number.isSafeInteger(context) || context < 1024 || context > 10000000
      || !reasoning.every(level => REASONING_EFFORTS.has(level))) error = "Model alanlarını kontrol et.";
    if ((adminKey && byId("admin-model-clear-admin-key").checked) || (userKey && byId("admin-model-clear-user-key").checked)) error = "Anahtarı aynı anda değiştirip silemezsin.";
    if ([adminKey, userKey].some(key => key.length > 4096 || /[^\x20-\x7e]/.test(key))) error = "Sağlayıcı anahtarı geçersiz.";
    if (error) { showFormMessage("admin-model-form-message", translate(error)); return; }
    byId("admin-model-admin-key").value = "";
    byId("admin-model-user-key").value = "";
    byId("admin-model-form-message").hidden = true;
    if (adminKey) payload.admin_api_key = adminKey;
    if (userKey) payload.user_api_key = userKey;
    if (byId("admin-model-clear-admin-key").checked) payload.clear_admin_key = true;
    if (byId("admin-model-clear-user-key").checked) payload.clear_user_key = true;
    if (!editingModelId || contextRaw !== adminModelInitialValues?.context_window) payload.context_window = context;
    if (!editingModelId || reasoningRaw !== adminModelInitialValues?.reasoning_efforts) payload.reasoning_efforts = reasoning;
    if (!editingModelId || image !== adminModelInitialValues?.image_input) payload.image_input = image;
    await loadAdminModels(editingModelId ? "PATCH" : "POST", payload);
  }

  async function deleteAdminModel(model) {
    if (suspended || !canAdminister() || state.view !== "models" || adminModelsRequest) return;
    if (!window.confirm(interpolate("{{model}} modelini kalıcı olarak silmek istiyor musun?", { model: model.name }))) return;
    resetAdminModelEditor();
    await loadAdminModels("DELETE", { id: model.id });
  }

  function renderModelHealth(health) {
    modelHealth = health;
    document.querySelectorAll(".model-observed").forEach(node => {
      const item = Array.isArray(health) ? health.find(item => item.model === node.dataset.model) : null;
      const time = value => new Intl.DateTimeFormat(localeTag(), {dateStyle:"short",timeStyle:"short"}).format(new Date(value));
      const lines = [];
      if (item?.last_success_at && Number.isFinite(Date.parse(item.last_success_at))) lines.push(`Hesabında son başarılı yanıt: ${time(item.last_success_at)}`);
      if (item?.last_error_at && Number.isFinite(Date.parse(item.last_error_at))) lines.push(`Son hata: ${time(item.last_error_at)}${item.last_error_code ? ` · ${item.last_error_code}` : ""}`);
      node.textContent = health === null ? translate("Son kullanım bilgisi alınamadı. Geçmişten yeniden deneyebilirsin.") : lines.length ? lines.map(translate).join(". ") : translate("Saklanan geçmişte bu modelle doğrulanmış bir yanıtın henüz yok.");
    });
  }

  function setModel(model) {
    if (![...byId("setup-model").options].some((option) => option.value === model)) return;
    state.model = model;
    byId("setup-model").value = model;
    byId("setup-selected-model").dataset.noTranslate = "";
    byId("setup-selected-model").textContent = model;
    byId("model-id").value = model;
    updateModelNote();
    updateExample();
    playground?.setSelectedModel?.(model);
  }

  function renderUsage(usage) {
    const accounting = accountingRecord(usage?.accounting);
    const counts = accounting && usageCounts(usage, "_today");
    const reserved = tokenCount(usage?.reserved_tokens_today);
    const valid = Boolean(counts && reserved !== null && Number.isSafeInteger(counts.total + reserved));
    state.usageStatus = valid ? accounting.status : "unavailable";
    const partial = state.usageStatus === "partial";
    const lowerBound = (value) => valid ? `${partial ? "En az " : ""}${formattedNumber(value)}` : "—";
    const reportedRemaining = tokenCount(usage?.remaining_tokens_today);
    const remaining = valid && !partial && state.daily !== null && reportedRemaining !== null
      && reportedRemaining === Math.max(0, state.daily - counts.total - reserved) ? reportedRemaining : null;
    state.remaining = { day: remaining };

    byId("usage-count").textContent = lowerBound(counts?.total);
    byId("input-token-count").textContent = lowerBound(counts?.input);
    byId("output-token-count").textContent = lowerBound(counts?.output);
    byId("remaining-token-count").textContent = state.unlimited ? translate("Sınırsız") : countLabel(remaining);
    byId("usage-source").textContent = valid ? "Bugün · sağlayıcının bildirdiği tokenlar" : "Kullanım kaynağı doğrulanamadı";
    byId("usage-status").textContent = partial ? "Kısmi kayıt · en az" : valid ? "Sağlayıcı kaydı doğrulandı" : "Kullanım doğrulanamadı";
    byId("usage-status").dataset.state = state.usageStatus;
    const coverage = [];
    if (!valid) coverage.push("Token kayıtları eksik veya geçersiz; kullanım sıfır kabul edilmedi.");
    else if (partial) {
      if (accounting.unknown_requests_today > 0) coverage.push(`${formattedNumber(accounting.unknown_requests_today)} isteğin token kullanımı doğrulanamadı.`);
      if (accounting.legacy_usage_unknown) coverage.push("Önceki isteklerin token ayrıntıları bilinmiyor.");
      coverage.push("Sayılar kaydedilen en az kullanımdır; kalan kota doğrulanamıyor.");
    } else if (!state.unlimited && remaining === null) coverage.push("Kaydedilen kullanım doğrulandı; kullanılabilir günlük kota doğrulanamadı.");
    byId("usage-coverage").textContent = coverage.map(translate).join(" ");
    byId("usage-coverage").hidden = !coverage.length;
    byId("usage-history-link").hidden = !partial;
    const meter = byId("usage-progress");
    meter.hidden = !valid || partial || state.daily === null || state.daily < 1 || remaining === null;
    if (meter.hidden) meter.removeAttribute("value");
    else { meter.max = state.daily; meter.value = counts.total; }
    byId("reserved-token-note").textContent = valid && reserved > 0
      ? `${formattedNumber(reserved)} token tahmini geçici rezervasyon. Gerçek kullanım değildir; tamamlanan isteklerin sağlayıcı sayılarıyla değiştirilir.` : "";
    byId("reserved-token-note").hidden = !valid || reserved === 0;
    for (const [period, field] of [["hour", "used_this_hour"], ["day", "used_today"], ["week", "used_this_week"]]) {
      byId(`usage-requests-${period}`).textContent = countLabel(tokenCount(usage?.[field]));
    }

    const composition = byId("usage-composition");
    composition.hidden = !valid || counts.total === 0;
    const inputShare = composition.hidden ? null : counts.input / counts.total * 100;
    const outputShare = composition.hidden ? null : counts.output / counts.total * 100;
    byId("usage-input-share").style.width = inputShare === null ? "" : `${inputShare}%`;
    byId("usage-output-share").style.width = outputShare === null ? "" : `${outputShare}%`;
    const compositionLabel = composition.hidden ? "Dağılım için doğrulanmış token kaydı yok."
      : `Kaydedilen kullanım: ${formattedNumber(counts.input)} giriş + ${formattedNumber(counts.output)} çıkış = ${formattedNumber(counts.total)} token.`;
    composition.setAttribute("aria-label", compositionLabel);
    byId("usage-composition-label").textContent = compositionLabel;

    const receipt = valid ? accounting.last_settlement : null;
    byId("usage-receipt").hidden = !receipt;
    for (const id of ["receipt-time", "receipt-model", "receipt-response", "receipt-input", "receipt-output", "receipt-total"]) byId(id).textContent = "—";
    byId("receipt-time").removeAttribute("datetime");
    if (receipt) {
      byId("receipt-time").textContent = new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" }).format(new Date(receipt.recorded_at)) + " UTC";
      byId("receipt-time").setAttribute("datetime", receipt.recorded_at);
      byId("receipt-model").dataset.noTranslate = "";
      byId("receipt-response").dataset.noTranslate = "";
      byId("receipt-model").textContent = receipt.model || translate("Bildirilmedi");
      byId("receipt-response").textContent = receipt.response_id || translate("Bildirilmedi");
      byId("receipt-input").textContent = formattedNumber(receipt.input_tokens);
      byId("receipt-output").textContent = formattedNumber(receipt.output_tokens);
      byId("receipt-total").textContent = formattedNumber(receipt.total_tokens);
    }
  }

  function render(data, { localeOnly = false } = {}) {
    if (!localeOnly) state.snapshot = data;
    synchronizeUser(data.user);
    state.keys = Array.isArray(data.keys) ? data.keys : data.key ? [data.key] : [];
    const preferred = data.api_key ? data.key?.id : state.key?.id;
    const selected = state.keys.find(key => key.id === preferred) || state.keys[0] || null;
    if (data.api_key && !localeOnly) { clearSensitiveKey(); state.key = null; state.secret = data.api_key; state.revealed = false; }
    const keyChanged = state.key && selected && ["id", "prefix", "created_at", "expires_at"]
      .some((field) => state.key[field] !== selected[field]);
    const secretMismatch = state.secret && selected && (typeof selected.prefix !== "string"
      || !state.secret.startsWith(selected.prefix));
    if (!selected || keyChanged || secretMismatch) clearSensitiveKey();
    state.key = selected;
    state.unlimited = data.limits?.tokens_unlimited === true;
    state.daily = tokenCount(data.limits?.daily_tokens);
    state.minute = tokenCount(data.limits?.requests_per_minute);
    renderModels(data.service);
    state.loaded = true;
    const serverTime = timestamp(data.usage?.server_time || data.server_time);
    state.clockOffset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0;
    state.resets = { day: timestamp(data.usage?.day_resets_at) };
    if (!localeOnly) {
      state.lastRefreshAt = Date.now();
      state.lastRefreshAttempt = state.lastRefreshAt;
      state.stale = false;
    }

    byId("daily-limit").textContent = state.unlimited ? translate("Sınırsız") : countLabel(state.daily);
    byId("daily-token-credit").textContent = state.unlimited ? translate("Sınırsız") : state.daily === 1000000000 ? "1 milyar" : countLabel(state.daily);
    byId("empty-daily-limit").textContent = state.unlimited ? translate("Sınırsız") : countLabel(state.daily);
    byId("minute-limit").textContent = countLabel(state.minute);
    byId("model-id").value = state.model;
    renderUsage(data.usage);
    byId("key-loading").hidden = true;
    byId("key-error").hidden = true;
    byId("key-empty").hidden = Boolean(state.key);
    byId("key-active").hidden = !state.key;
    byId("key-badge").textContent = state.key ? `${state.keys.length} aktif anahtar` : "Henüz anahtar yok";
    byId("key-badge").classList.toggle("active", Boolean(state.key));

    if (state.key) {
      const keyName = byId("selected-key-name");
      if (state.key.name) { keyName.dataset.noTranslate = ""; keyName.textContent = state.key.name; }
      else { delete keyName.dataset.noTranslate; keyName.textContent = translate("Kişisel erişim anahtarı"); }
      const created = dateLabel(state.key.created_at);
      byId("key-created").textContent = translate(created ? `${created} tarihinde oluşturuldu` : "Kişisel erişim anahtarı");
      const expires = dateLabel(state.key.expires_at);
      byId("key-expiry").textContent = translate(expires ? `Geçerlilik: ${expires}` : "30 gün geçerli");
      renderSecret();
    } else {
      state.secret = null;
      state.revealed = false;
      updateExample();
    }

    renderProjectKeys();
    const accessKeyName = byId("access-key-name");
    if (state.key?.name) { accessKeyName.dataset.noTranslate = ""; accessKeyName.textContent = state.key.name; }
    else { delete accessKeyName.dataset.noTranslate; accessKeyName.textContent = translate(state.key ? "Kişisel proje" : "İlk projenle başla"); }
    byId("access-key-count").textContent = translate(state.keys.length ? `${state.keys.length} aktif anahtar · Tek hesap kotası` : "Adlandırılmış anahtarını oluştur, uygulamanı bağla");

    renderService(data.service);
    renderAdminModels();
    updateUsageClock();
    scheduleRefresh();
    setBusy(state.busy);
  }

  function durationLabel(milliseconds) {
    const minutes = Math.max(0, Math.ceil(milliseconds / 60000));
    if (minutes < 60) return `${minutes} dk`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours < 24) return `${hours} sa${rest ? ` ${rest} dk` : ""}`;
    return `${Math.floor(hours / 24)} gün${hours % 24 ? ` ${hours % 24} sa` : ""}`;
  }

  function updateUsageClock() {
    if (!state.loaded) return;
    const age = Date.now() - state.lastRefreshAt;
    byId("usage-updated").textContent = state.stale ? "Yenilenemedi · Son alınan veriler gösteriliyor" : age < 60000 ? "Az önce güncellendi" : `${Math.floor(age / 60000)} dk önce güncellendi`;
    byId("usage-updated").classList.toggle("stale", state.stale);
    const now = Date.now() + state.clockOffset;
    const reset = state.resets.day;
    const when = Number.isFinite(reset) ? reset <= now ? "Yenilenme zamanı geldi" : `${durationLabel(reset - now)} sonra yenilenir` : "Yenilenme zamanı bildirilmedi";
    byId("remaining-label").textContent = state.usageStatus === "partial" ? "Kayıt kısmi · Kullanılabilir günlük kota doğrulanamıyor"
      : state.remaining.day === null ? "Kullanılabilir günlük kota doğrulanamadı"
        : `${formattedNumber(state.remaining.day)} token uygulama kotası kaldı · ${when}`;
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    clearInterval(countdownTimer);
    if (suspended || document.hidden || state.view !== "overview" || !state.user || !state.loaded) return;
    countdownTimer = setInterval(updateUsageClock, 15000);
    const delay = Math.max(1000, AUTO_REFRESH_MS - (Date.now() - state.lastRefreshAttempt));
    refreshTimer = setTimeout(() => refresh({ background: true }), delay);
  }

  async function request(method, payload) {
    return api("/api/keys", method, method === "GET" ? undefined : payload || {});
  }

  async function api(url, method = "GET", payload, { responseType = "json" } = {}) {
    if (suspended) throw Object.assign(new Error("Sayfa artık etkin değil."), { code: "page_inactive" });
    const revision = lifecycleRevision;
    const identity = identityRevision;
    const controller = new AbortController();
    requestControllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
      headers: method === "GET" ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    if (revision !== lifecycleRevision || identity !== identityRevision) throw Object.assign(new Error("Oturum değişti."), { code: "page_inactive" });
    if (response.status === 401 && url !== "/api/auth") {
      state.user = null;
      identityRevision++;
      clearModelAccess();
      clearAdminModels();
      clearSensitiveKey();
      activity?.clear();
      state.users = [];
      state.usersLoadedAt = 0;
      byId("user-list").replaceChildren();
      if (state.key) renderSecret();
      updateExample();
      scheduleRefresh();
      window.location.replace("/login");
      throw Object.assign(new Error("Oturumun sona erdi. Yeniden giriş yap."), { status: 401 });
    }
    if (response.status === 204) return null;
    if (response.ok && responseType === "text") return await response.text();
    let body;
    try { body = await response.json(); } catch { throw new Error("Sunucudan geçerli bir yanıt alınamadı. Biraz sonra yeniden dene."); }
    if (revision !== lifecycleRevision || identity !== identityRevision) throw Object.assign(new Error("Oturum değişti."), { code: "page_inactive" });
    if (!response.ok) {
      const detail = typeof body.error === "string" ? body.error : body.error?.message;
      const retryAfter = Number(response.headers.get("Retry-After"));
      const suffix = response.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0 ? ` ${retryAfter} saniye sonra yeniden deneyebilirsin.` : "";
      throw Object.assign(new Error((detail || "İşlem tamamlanamadı. Biraz sonra yeniden dene.") + suffix), {
        status: response.status,
        code: typeof body.error === "object" ? body.error?.code : undefined,
      });
    }
    return body;
    } catch (error) {
      if (suspended || revision !== lifecycleRevision) throw Object.assign(new Error("İşlem sayfadan ayrıldığın için durduruldu."), { code: "page_inactive" });
      if (controller.signal.aborted) throw new Error("Sunucu yanıtı gecikti. Yeniden deneyebilirsin.");
      throw error;
    } finally { clearTimeout(timeout); requestControllers.delete(controller); }
  }

  async function refresh({ background = false, allowBusy = false } = {}) {
    if (suspended) return;
    if (refreshPromise) return refreshPromise;
    if (state.busy && !allowBusy) { scheduleRefresh(); return; }
    state.lastRefreshAttempt = Date.now();
    if (!background) clearMessage();
    byId("refresh-usage").disabled = true;
    byId("refresh-usage").setAttribute("aria-busy", "true");
    refreshPromise = (async () => {
    try {
      const data = await api("/api/account");
      render(data);
    } catch (error) {
      if (error.code === "page_inactive") return;
      if (state.loaded) {
        state.stale = true;
        updateUsageClock();
        if (!background) toast("Kullanım yenilenemedi. Son veriler gösteriliyor.");
        return;
      }
      state.loaded = false;
      const storageUnavailable = error.status === 503 && error.code === "storage_unavailable";
      byId("key-loading").hidden = true;
      byId("key-empty").hidden = true;
      byId("key-active").hidden = true;
      byId("key-error").hidden = false;
      byId("key-badge").textContent = storageUnavailable ? "Servis hazırlanıyor" : "Bağlantı kurulamadı";
      byId("key-badge").classList.remove("active");
      byId("key-error-title").textContent = storageUnavailable ? "Anahtar servisi henüz hazır değil" : "Anahtar bilgileri alınamadı";
      byId("key-error-description").textContent = storageUnavailable
        ? "Anahtar oluşturma şu anda kullanılamıyor. Biraz sonra yeniden deneyebilirsin."
        : "Bağlantını kontrol edip yeniden deneyebilirsin.";
      byId("remaining-label").textContent = "Kullanım bilgisi şu anda alınamıyor";
      byId("usage-updated").textContent = "Kullanım bilgisi alınamadı";
      renderUsage(undefined);
    } finally {
      byId("refresh-usage").disabled = false;
      byId("refresh-usage").setAttribute("aria-busy", "false");
      refreshPromise = null;
      setBusy(state.busy);
      scheduleRefresh();
    }
    })();
    return refreshPromise;
  }

  async function createKey(name) {
    if (refreshPromise) await refreshPromise;
    if (suspended || !state.user || state.busy || !state.loaded) return;
    clearMessage();
    setBusy(true);
    try {
      const data = await request("POST", { name });
      render(data);
      byId("project-keys-dialog").close();
      announce("Anahtarın oluşturuldu. Tam anahtarını aşağıdaki kopyalama düğmesiyle kaydet.", true);
    } catch (error) {
      if (error.code !== "page_inactive") {
        if (byId("project-keys-dialog").open) showFormMessage("project-key-message", error.message);
        else announce(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function revokeKey(target = state.key) {
    if (refreshPromise) await refreshPromise;
    if (suspended || !state.user || state.busy || !target) return;
    const prompt = interpolate("“{{name}}” anahtarı iptal edilecek. Bu anahtarı kullanan uygulamalar erişimini kaybeder; diğer proje anahtarları çalışmaya devam eder. Devam edilsin mi?", {
      name: target.name || translate("Kişisel proje"),
    });
    if (!window.confirm(prompt)) return;
    clearMessage();
    setBusy(true);
    try {
      await request("DELETE", target.id ? { id: target.id } : {});
      if (target.id === state.key?.id) { state.key = null; clearSensitiveKey(); updateExample(); }
      render(await request("GET"));
      announce("Yalnızca seçtiğin proje anahtarı iptal edildi.", true);
      if (byId("project-keys-dialog").open) showFormMessage("project-key-message", "Seçtiğin anahtar iptal edildi; diğer projelerin erişimi korunuyor.");
    } catch (error) {
      if (error.code === "page_inactive") return;
      await refresh({ allowBusy: true });
      announce(error.message);
      if (byId("project-keys-dialog").open) showFormMessage("project-key-message", error.message);
    } finally {
      setBusy(false);
    }
  }

  function resetKeyEditor() {
    state.keyEditId = null;
    byId("project-key-name").value = "";
    byId("project-key-name-label").textContent = "Yeni projenin adı";
    byId("save-project-key").textContent = "Anahtar oluştur";
    byId("cancel-key-rename").hidden = true;
    byId("project-key-form-note").textContent = "Tam anahtar yalnızca oluşturulduğunda gösterilir; güvenli bir yerde sakla.";
  }

  function openProjectKeys({ replacement = false } = {}) {
    if (!state.loaded || !state.user) return;
    resetKeyEditor();
    byId("project-key-message").hidden = true;
    if (replacement && state.key) {
      byId("project-key-name").value = `${(state.key.name || translate("Kişisel proje")).slice(0,41).trimEnd()} - ${translate("yeni")}`;
      byId("project-key-form-note").textContent = "Yeni anahtar önce oluşturulur. Uygulamanı taşıdıktan sonra eski anahtarı ayrıca iptal edebilirsin; şimdi iptal edilmeyecek.";
    }
    renderProjectKeys();
    if (!byId("project-keys-dialog").open) byId("project-keys-dialog").showModal();
    byId("project-key-name").focus();
  }

  function selectProjectKey(key) {
    if (state.key?.id !== key.id) clearSensitiveKey();
    state.key = key;
    const selectedKeyName = byId("selected-key-name");
    if (key.name) { selectedKeyName.dataset.noTranslate = ""; selectedKeyName.textContent = key.name; }
    else { delete selectedKeyName.dataset.noTranslate; selectedKeyName.textContent = translate("Kişisel erişim anahtarı"); }
    byId("key-created").textContent = `${dateLabel(key.created_at)} tarihinde oluşturuldu`;
    byId("key-expiry").textContent = `Geçerlilik: ${dateLabel(key.expires_at)}`;
    const accessKeyName = byId("access-key-name");
    if (key.name) { accessKeyName.dataset.noTranslate = ""; accessKeyName.textContent = key.name; }
    else { delete accessKeyName.dataset.noTranslate; accessKeyName.textContent = translate("Kişisel proje"); }
    renderSecret();
    renderProjectKeys();
    if (byId("project-keys-dialog").open) byId("project-keys-dialog").close();
  }

  function renderProjectKeys() {
    const select = byId("project-key-select");
    select.replaceChildren();
    for (const key of state.keys) {
      const option = element("option", "", key.name || "Kişisel proje", Boolean(key.name));
      option.value = key.id || "legacy";
      select.append(option);
    }
    select.value = state.key?.id || "legacy";
    select.hidden = state.keys.length < 2;
    const list = byId("project-key-list");
    list.replaceChildren();
    if (!state.keys.length) list.append(element("p", "users-empty", "Henüz bir proje anahtarın yok. İlk projenin adını yazıp oluşturabilirsin."));
    for (const key of state.keys) {
      const row = element("article", "project-key-row");
      const identity = element("div", "project-key-identity");
      identity.append(element("strong", "", key.name || "Kişisel proje", Boolean(key.name)), element("code", "", `${key.prefix}••••••••`, true), element("small", "", `Geçerlilik: ${dateLabel(key.expires_at) || "—"}`));
      const usage = element("div", "project-key-usage");
      const known = usageCounts(key, "_today");
      const partial = key.accounting?.status === "partial";
      usage.append(element("span", "", "Bugün kaydedilen"), element("strong", "", known ? `${partial ? "En az " : ""}${formattedNumber(known.total)} token` : "Doğrulanmış kayıt yok"));
      if (known) usage.append(element("small", "", `${formattedNumber(known.input)} giriş · ${formattedNumber(known.output)} çıkış`));
      if (key.accounting?.legacy_usage_unknown || key.accounting?.historical_usage_unknown) usage.append(element("small", "project-key-warning", "İzleme öncesindeki kullanım bu anahtara atanamaz."));
      const actions = element("div", "project-key-actions");
      const selected = actionButton(state.key?.id === key.id ? "Seçili" : "Seç", () => selectProjectKey(key), state.key?.id === key.id);
      selected.dataset.current = String(state.key?.id === key.id);
      actions.append(selected);
      const rename = actionButton("Adını düzenle", () => {
        state.keyEditId = key.id;
        byId("project-key-name").value = key.name || translate("Kişisel proje");
        byId("project-key-name-label").textContent = "Projenin yeni adı";
        byId("save-project-key").textContent = "Adı kaydet";
        byId("cancel-key-rename").hidden = false;
        byId("project-key-form-note").textContent = "Yalnızca adı değişir; API anahtarı ve bağlı uygulamalar etkilenmez.";
        byId("project-key-name").focus();
      });
      actions.append(rename, actionButton("İptal et", () => revokeKey(key)));
      row.append(identity, usage, actions);
      list.append(row);
    }
    byId("project-keys-title").textContent = `Proje anahtarların (${state.keys.length}/10)`;
  }

  async function saveProjectKey(event) {
    event.preventDefault();
    if (state.busy || !byId("project-key-form").reportValidity()) return;
    const name = byId("project-key-name").value.normalize("NFC").trim().replace(/ {2,}/g, " ");
    if (!/^[\p{L}\p{M}\p{N} _().-]{1,48}$/u.test(name) || /(?:kly_[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{12,})/.test(name)) { showFormMessage("project-key-message", "Proje adı 1–48 harf, rakam, boşluk veya . _ ( ) - içermeli; anahtarın kendisini yazma."); return; }
    byId("project-key-message").hidden = true;
    if (!state.keyEditId) { await createKey(name); return; }
    setBusy(true);
    try {
      const data = await request("PATCH", { id: state.keyEditId, name });
      render(data);
      resetKeyEditor();
      toast("Projenin adı güncellendi");
    } catch (error) { if (error.code !== "page_inactive") showFormMessage("project-key-message", error.message); }
    finally { setBusy(false); }
  }

  async function copy(text, successMessage) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      toast(successMessage);
    } catch {
      announce("Otomatik kopyalama kullanılamadı. Anahtarı veya alanı gösterip elle seçerek kopyalayabilirsin.");
    }
  }

  function codexConfig() {
    return window.KlyCodexConfig.buildConfig(state.secret || undefined, state.model);
  }

  function largeCodexProfile() {
    return window.KlyCodexConfig.buildLargeProfileConfig(state.secret || undefined, state.model);
  }

  function configNotice(action) {
    return translate(state.secret ? `Codex ayarları ${action}` : `Örnek ayarlar ${action}. YOUR_KLYAPI_API_KEY yerine kendi anahtarını ekle.`);
  }

  const downloadUrls = new Set();
  function downloadCodexConfig() {
    if (!state.model) return;
    let url;
    let link;
    try {
      url = URL.createObjectURL(new Blob([codexConfig()], { type: "application/toml;charset=utf-8" }));
      downloadUrls.add(url);
      link = document.createElement("a");
      link.href = url;
      link.download = "config.toml";
      link.hidden = true;
      document.body.append(link);
      link.click();
      toast(configNotice("indirildi"));
    } catch {
      announce("Ayar dosyası indirilemedi. Kopyala düğmesini kullanıp config.toml dosyana ekleyebilirsin.");
    } finally {
      link?.remove();
      if (url) setTimeout(() => { URL.revokeObjectURL(url); downloadUrls.delete(url); }, 1000);
    }
  }

  function downloadLargeCodexProfile() {
    if (!state.model) return;
    let url;
    let link;
    try {
      url = URL.createObjectURL(new Blob([largeCodexProfile()], { type: "application/toml;charset=utf-8" }));
      downloadUrls.add(url);
      link = document.createElement("a");
      link.href = url;
      link.download = "klyapi-large.config.toml";
      link.hidden = true;
      document.body.append(link);
      link.click();
      toast(state.secret ? "Büyük istek profili indirildi" : "Örnek profil indirildi; kendi anahtarını ekle");
    } catch {
      announce("Profil indirilemedi. Kopyalama veya normal yapılandırma indirme düğmesini kullan.");
    } finally {
      link?.remove();
      if (url) setTimeout(() => { URL.revokeObjectURL(url); downloadUrls.delete(url); }, 1000);
    }
  }

  async function saveLargeCodexProfile() {
    if (!state.model) return;
    if (!/^kly_[A-Za-z0-9_-]{43}$/.test(String(state.secret || ""))) {
      announce("Profili kaydetmek için önce yeni bir kişisel API anahtarı oluştur; tam anahtar yalnızca oluşturulduğu oturumda kullanılabilir.");
      return;
    }
    if (typeof window.showDirectoryPicker !== "function") {
      announce("Tarayıcın güvenli klasör kaydını desteklemiyor. Profil dosyasını indirip .codex klasörüne taşı.");
      return;
    }
    try {
      const directory = await window.showDirectoryPicker({ mode: "readwrite", id: "klyapi-codex-profile" });
      if (!state.model) return;
      const profile = largeCodexProfile();
      if (directory.name !== ".codex") {
        announce("Codex’in kullanıcı .codex klasörünü seç. Özel CODEX_HOME kullanıyorsan profil dosyasını indirip o klasöre taşı.");
        return;
      }
      const filename = "klyapi-large.config.toml";
      const handle = await directory.getFileHandle(filename, { create: true });
      const previous = await (await handle.getFile()).text();
      const marker = window.KlyCodexConfig.LARGE_PROFILE_MARKER;
      if (previous && !previous.startsWith(marker)) {
        announce(`${filename} zaten var ve bu panelin profili değil; mevcut dosyayı korudum. Başka adla indir.`);
        return;
      }
      if (previous) {
        const backup = await directory.getFileHandle(`${filename}.backup-${Date.now()}`, { create: true });
        const backupWriter = await backup.createWritable();
        await backupWriter.write(previous);
        await backupWriter.close();
      }
      const writer = await handle.createWritable();
      await writer.write(profile);
      await writer.close();
      announce("Profil kaydedildi; büyük geçidi şimdi uyandırıyorum. Hazır olduğunda CLI’de `codex --profile klyapi-large` ile aç.", true);
      void wakeLargeGateway();
    } catch (error) {
      if (error?.name === "AbortError") return;
      announce("Profil dosyası kaydedilemedi. İndirme düğmesini kullanıp dosyayı elle taşı.");
    }
  }

  async function wakeLargeGateway() {
    const button = byId("wake-large-gateway");
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch("https://klyapi-large-requests.onrender.com/healthz", {
        method: "GET", mode: "cors", credentials: "omit", cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal,
      });
      const health = response.ok ? await response.json() : null;
      if (!health || health.ok !== true) throw new Error("Gateway is unavailable");
      announce("Büyük geçit hazır. CLI’de `codex --profile klyapi-large` ile kullan; 15 dakika boşta kalırsa uyuyabilir.", true);
    } catch {
      announce("Profil kaydedildi; büyük geçit henüz hazır değil. Biraz sonra `codex --profile klyapi-large` ile yeniden dene.");
    } finally {
      clearTimeout(timeout);
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }

  function showFormMessage(id, message) {
    byId(id).textContent = translate(message);
    byId(id).hidden = false;
  }

  function viewFromHash() {
    const hash = window.location.hash.toLowerCase();
    if (hash === "#models") return "models";
    if (hash === "#playground") return "playground";
    if (hash === "#users") return "users";
    if (hash === "#activity") return "activity";
    if (["#setup", "#codex-setup", "#baslarken"].includes(hash)) return "setup";
    return "overview";
  }

  function selectView(view, { historyMode = "push", focus = true } = {}) {
    if (!["overview", "models", "setup", "users", "playground", "activity"].includes(view)) view = "overview";
    if (view === "users" && !canAdminister()) view = "overview";
    const changed = state.view !== view;
    state.view = view;
    if (changed && view !== "models") clearAdminModels();
    else renderAdminModels();
    const users = view === "users";
    const models = view === "models";
    const setup = view === "setup";
    const testing = view === "playground";
    const history = view === "activity";
    byId("overview-view").hidden = users || models || setup || testing || history;
    byId("activity-view").hidden = !history;
    byId("models-view").hidden = !models;
    byId("users-view").hidden = !users;
    byId("setup-view").hidden = !setup;
    if (byId("playground-view")) byId("playground-view").hidden = !testing;
    byId("nav-overview").classList.toggle("current", view === "overview");
    byId("nav-activity").classList.toggle("current", history);
    byId("nav-models").classList.toggle("current", models);
    byId("nav-start").classList.toggle("current", setup);
    byId("nav-users").classList.toggle("current", users);
    byId("nav-playground")?.classList.toggle("current", testing);
    for (const [id, active] of [["nav-overview", view === "overview"], ["nav-models", models], ["nav-start", setup], ["nav-users", users], ["nav-playground", testing], ["nav-activity", history]]) {
      if (!byId(id)) continue;
      if (active) byId(id).setAttribute("aria-current", "page");
      else byId(id).removeAttribute("aria-current");
    }
    byId("breadcrumb-page").textContent = translate(users ? "Kullanıcılar" : models ? "Modeller" : setup ? "Kurulum" : testing ? "Deneme alanı" : history ? "İstek geçmişi" : "Genel bakış");
    document.title = translate(`${byId("breadcrumb-page").textContent} · KlyAPI`);
    const hash = `#${view}`;
    if (historyMode !== "none" && window.location.hash !== hash) window.history[historyMode === "replace" ? "replaceState" : "pushState"](null, "", hash);
    if (changed && focus) {
      const heading = byId(users ? "users-title" : models ? "models-title" : setup ? "start-heading" : testing ? "playground-title" : history ? "activity-title" : "page-title");
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    if (users) loadUsers();
    if (testing) ensurePlayground();
    if (history) activity?.load();
    if (models) {
      activity?.loadHealth();
      loadModelAccess();
      loadAdminModels();
    }
    scheduleRefresh();
  }

  function ensurePlayground() {
    if (playground || playgroundPromise || suspended) return;
    const initialize = () => {
      if (suspended || playground) return;
      playground = window.KlyPlayground?.init?.({ getKey: () => state.secret, getModels: () => modelCatalog,
        onComplete: () => { activity?.invalidate(); if (!suspended && state.user) refresh({ background: true }); }, onAnnounce: toast });
      playground?.setModels?.(modelCatalog);
      playground?.setSelectedModel?.(state.model);
    };
    if (window.KlyPlayground?.init) { initialize(); return; }
    const moduleSource = byId("playground-view")?.dataset.module;
    if (!moduleSource) return;
    byId("playground-send").disabled = true;
    byId("playground-status").textContent = "Deneme alanı yükleniyor…";
    playgroundPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = moduleSource;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error("Deneme alanı yüklenemedi. Sekmeyi yeniden açarak deneyebilirsin.")); };
      document.head.append(script);
    }).then(initialize).catch((error) => {
      if (suspended) return;
      byId("playground-status").textContent = "Yüklenemedi";
      byId("playground-error").textContent = error.message;
      byId("playground-error").hidden = false;
    }).finally(() => { playgroundPromise = null; });
  }

  async function authenticate() {
    if (authenticationPromise && authenticationRevision === lifecycleRevision) return authenticationPromise;
    byId("retry-auth").hidden = true;
    authenticationRevision = lifecycleRevision;
    const pending = (async () => {
    try {
      const data = await api("/api/account");
      if (!data.user) { window.location.replace("/login"); return; }
      byId("auth-cover").hidden = true;
      document.body.classList.remove("auth-pending");
      render(data);
      selectView(viewFromHash(), { historyMode: "replace", focus: false });
    } catch (error) {
      if (error.code === "page_inactive") return;
      if (error.status === 401) { window.location.replace("/login"); return; }
      byId("auth-status").textContent = "Oturum bilgisi alınamadı. Yeniden deneyebilirsin.";
      byId("retry-auth").hidden = false;
    } finally { if (authenticationPromise === pending) authenticationPromise = null; }
    })();
    authenticationPromise = pending;
    return pending;
  }

  function element(tag, className, text, noTranslate = false) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (noTranslate) node.dataset.noTranslate = "";
    if (text !== undefined) node.textContent = noTranslate ? text : translate(text);
    return node;
  }

  function actionButton(label, action, disabled = false, username) {
    const button = element("button", "button subtle", label);
    button.type = "button";
    button.disabled = disabled;
    if (username) button.setAttribute("aria-label", translate(label));
    button.addEventListener("click", action);
    return button;
  }

  function renderUsers() {
    byId("users-count").textContent = formattedNumber(state.users.length);
    const list = byId("user-list");
    list.replaceChildren();
    const query = byId("user-search").value.trim().toLocaleLowerCase(localeTag());
    const filter = byId("user-filter").value;
    const matches = state.users.filter((user) => user.username.toLocaleLowerCase(localeTag()).includes(query)
      && (filter === "all" || (filter === "active" ? user.enabled : !user.enabled)));
    byId("user-match-count").textContent = `${formattedNumber(matches.length)} / ${formattedNumber(state.users.length)} kullanıcı`;
    if (!matches.length) { list.append(element("p", "users-empty", state.users.length ? "Aramana uygun kullanıcı bulunamadı." : "Henüz kullanıcı bulunmuyor.")); return; }
    const fragment = document.createDocumentFragment();
    for (const user of matches) {
      const row = element("article", "user-row");
      const identity = element("div", "user-identity");
      identity.append(element("span", "user-avatar", user.username.slice(0, 1).toUpperCase()));
      const info = element("div");
      const name = element("strong", "user-name", user.username, true);
      if (user.role === "admin") name.append(element("span", "user-role", "YÖNETİCİ"));
      info.append(name, element("span", "user-created", dateLabel(user.created_at) || "Hesap oluşturuldu"));
      identity.append(info);
      const limits = element("div", "user-limits");
      limits.append(element("span", "", user.tokens_unlimited ? "Sınırsız token kotası" : `${countLabel(tokenCount(user.daily_tokens))} token / gün · uygulama kotası`), element("span", "", `${countLabel(tokenCount(user.requests_per_minute))} istek / dakika`));
      const status = element("span", `user-state${user.enabled ? "" : " disabled"}`);
      status.append(element("span"), document.createTextNode(translate(user.enabled ? "Aktif" : "Kapalı")));
      const own = user.username.toLowerCase() === state.user.username.toLowerCase();
      const actions = element("div", "user-actions");
      actions.append(actionButton("Hız sınırı", () => openUserDialog("quota", user), false, user.username),
        actionButton("Şifre sıfırla", () => openUserDialog("password", user), own, user.username),
        actionButton(user.enabled ? "Erişimi kapat" : "Erişimi aç", () => toggleUser(user), user.role === "admin" || own, user.username));
      row.append(identity, limits, status, actions);
      fragment.append(row);
    }
    list.append(fragment);
  }

  async function loadUsers({ force = false } = {}) {
    if (suspended || !canAdminister()) return;
    if (usersPromise) {
      const revision = usersRequestRevision;
      await usersPromise;
      if (suspended || !canAdminister()) return;
      if (!force && revision === identityRevision) return;
    }
    if (!force && state.usersLoadedAt && Date.now() - state.usersLoadedAt < USER_CACHE_MS) { renderUsers(); return; }
    byId("users-message").hidden = true;
    byId("users-loading").hidden = Boolean(state.usersLoadedAt);
    byId("refresh-users").disabled = true;
    const revision = identityRevision;
    usersRequestRevision = revision;
    usersPromise = (async () => {
    try {
      const data = await api("/api/users");
      if (suspended || revision !== identityRevision || !canAdminister()) return;
      state.users = Array.isArray(data.users) ? data.users : [];
      state.usersLoadedAt = Date.now();
      renderUsers();
    } catch (error) { if (error.code !== "page_inactive" && revision === identityRevision) showFormMessage("users-message", error.message); }
    finally { byId("users-loading").hidden = true; byId("refresh-users").disabled = false; usersPromise = null; }
    })();
    return usersPromise;
  }

  function openUserDialog(mode, user) {
    if (suspended || !canAdminister()) return;
    state.userMode = mode;
    byId("user-form").reset();
    byId("user-form-message").hidden = true;
    byId("user-username").value = user?.username || "";
    byId("user-username").readOnly = mode !== "create";
    byId("user-password-group").hidden = mode === "quota";
    byId("user-password").required = mode !== "quota";
    byId("user-password").disabled = mode === "quota";
    byId("user-quota-group").hidden = mode === "password";
    byId("user-minute").disabled = mode === "password";
    byId("user-minute").value = user?.requests_per_minute ?? 5;
    if (byId("user-unlimited")) {
      byId("user-unlimited").disabled = mode === "password";
      byId("user-unlimited").checked = user?.tokens_unlimited === true;
    }
    byId("user-dialog-title").textContent = mode === "create" ? "Kullanıcı ekle" : mode === "quota" ? "Anlık hız sınırı" : "Şifreyi sıfırla";
    byId("user-dialog-description").textContent = mode === "create" ? "Kullanıcı adı ve şifre belirle. Her hesaba günlük 1 milyar token uygulama kotası uygulanır; bu sağlayıcı bakiyesi değildir." : mode === "quota" ? "Dakikalık istek hızını güncelle. Günlük 1 milyar token uygulama kotası tüm hesaplar için aynıdır." : "Kullanıcının eski şifresi geçersiz olacak. Yeni şifreyi güvenli bir kanaldan ilet.";
    byId("save-user").textContent = mode === "create" ? "Kullanıcı oluştur" : "Değişiklikleri kaydet";
    byId("user-dialog").showModal();
    if (mode === "password") byId("user-password").focus();
  }

  async function saveUser(event) {
    event.preventDefault();
    if (suspended || !canAdminister()) {
      byId("user-password").value = "";
      return;
    }
    const form = byId("user-form");
    if (!form.reportValidity()) return;
    const mode = state.userMode;
    const payload = { username: byId("user-username").value.trim() };
    if (mode !== "quota") payload.password = byId("user-password").value;
    if (mode !== "password") {
      payload.requests_per_minute = Number(byId("user-minute").value);
      if (byId("user-unlimited") && (mode === "quota" || byId("user-unlimited").checked)) {
        payload.tokens_unlimited = byId("user-unlimited").checked;
      }
    }
    byId("save-user").disabled = true;
    byId("user-form-message").hidden = true;
    form.setAttribute("aria-busy", "true");
    try {
      await api("/api/users", mode === "create" ? "POST" : "PATCH", payload);
      byId("user-dialog").close();
      byId("user-password").value = "";
      toast(mode === "create" ? "Kullanıcı oluşturuldu" : "Değişiklikler kaydedildi");
      await loadUsers({ force: true });
      if (payload.username.toLowerCase() === state.user.username.toLowerCase()) refresh();
    } catch (error) { showFormMessage("user-form-message", error.message); }
    finally { form.setAttribute("aria-busy", "false"); byId("save-user").disabled = false; }
  }

  async function toggleUser(user) {
    if (suspended || !canAdminister()) return;
    if (user.role === "admin" || user.username.toLowerCase() === state.user.username.toLowerCase()) return;
    if (user.enabled && !window.confirm(interpolate("{{username}} hesabının erişimi kapatılacak. Kullanıcı giriş yapamayacak ve API anahtarını kullanamayacak. Devam edilsin mi?", { username: user.username }))) return;
    try {
      await api("/api/users", "PATCH", { username: user.username, enabled: !user.enabled });
      toast(user.enabled ? "Kullanıcı erişimi kapatıldı" : "Kullanıcı erişimi açıldı");
      await loadUsers({ force: true });
    } catch (error) { showFormMessage("users-message", error.message); }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = byId("password-form");
    if (!form.reportValidity()) return;
    byId("password-form-message").hidden = true;
    if (byId("new-password").value !== byId("confirm-password").value) {
      showFormMessage("password-form-message", "Yeni şifreler eşleşmiyor."); return;
    }
    byId("save-password").disabled = true;
    try {
      await api("/api/auth", "POST", { action: "password", current_password: byId("current-password").value, new_password: byId("new-password").value });
      byId("password-dialog").close();
      form.reset();
      toast("Şifren güncellendi");
    } catch (error) { showFormMessage("password-form-message", error.message); }
    finally { byId("save-password").disabled = false; }
  }

  async function logout() {
    byId("logout").disabled = true;
    clearAdminModels();
    try {
      await api("/api/auth", "POST", { action: "logout" });
      state.user = null;
      identityRevision++;
      clearModelAccess();
      clearSensitiveKey();
      activity?.clear();
      state.users = [];
      state.usersLoadedAt = 0;
      byId("user-list").replaceChildren();
      if (state.key) renderSecret();
      updateExample();
      scheduleRefresh();
      window.location.replace("/login");
    } catch (error) { announce(error.message); byId("logout").disabled = false; }
  }

  const commandViews = [
    { view: "overview", label: "Genel bakış", description: "API anahtarı ve kullanım", icon: "i-key" },
    { view: "models", label: "Modeller", description: "Kullanılabilir model bilgileri", icon: "i-code" },
    { view: "playground", label: "Deneme alanı", description: "API bağlantısını ve model yanıtını dene", icon: "i-bolt" },
    { view: "setup", label: "Kurulum", description: "Codex yapılandırması ve API bağlantısı", icon: "i-desktop" },
    { view: "activity", label: "İstek geçmişi", description: "Proje, model, süre, hata ve token kayıtları", icon: "i-clock" },
    { view: "users", label: "Kullanıcılar", description: "Hesap ve kota yönetimi", icon: "i-users", admin: true },
  ];

  function filteredCommands() {
    const query = byId("command-search").value.trim().toLocaleLowerCase(localeTag());
    return commandViews.filter((item) => (!item.admin || canAdminister())
      && `${translate(item.label)} ${translate(item.description)}`.toLocaleLowerCase(localeTag()).includes(query));
  }

  function runCommand(view) {
    byId("command-dialog").close();
    selectView(view);
  }

  function renderCommands() {
    const items = filteredCommands();
    commandIndex = Math.max(0, Math.min(commandIndex, items.length - 1));
    const list = byId("command-results");
    list.replaceChildren();
    if (!items.length) { list.append(element("p", "command-empty", "Eşleşen bölüm yok.")); return; }
    items.forEach((item, index) => {
      const row = element("div");
      row.setAttribute("role", "listitem");
      const button = element("button", `command-item${index === commandIndex ? " selected" : ""}`);
      button.type = "button";
      button.dataset.view = item.view;
      const label = element("span", "command-item-text");
      label.append(element("strong", "", item.label), element("small", "", item.description));
      button.append(label, element("span", "command-arrow", "↵"));
      button.addEventListener("click", () => runCommand(item.view));
      button.addEventListener("focus", () => {
        commandIndex = index;
        list.querySelectorAll(".command-item").forEach((node, buttonIndex) => node.classList.toggle("selected", buttonIndex === index));
      });
      row.append(button);
      list.append(row);
    });
  }

  function openCommands() {
    if (!state.user || byId("command-dialog").open || document.querySelector("dialog[open]")) return;
    commandIndex = 0;
    byId("command-search").value = "";
    renderCommands();
    byId("command-dialog").showModal();
    byId("command-search").focus();
  }

  byId("nav-overview").addEventListener("click", () => selectView("overview"));
  byId("nav-models").addEventListener("click", () => selectView("models"));
  byId("nav-users").addEventListener("click", () => selectView("users"));
  byId("nav-playground")?.addEventListener("click", () => selectView("playground"));
  byId("nav-activity").addEventListener("click", () => selectView("activity"));
  byId("access-try-model").addEventListener("click", () => selectView("playground"));
  byId("key-setup-link").addEventListener("click", (event) => {
    event.preventDefault();
    selectView("setup");
  });
  byId("next-activity").addEventListener("click", () => selectView("activity"));
  byId("usage-history-link").addEventListener("click", () => selectView("activity"));
  byId("setup-model").addEventListener("change", (event) => setModel(event.target.value));
  byId("refresh-model-access").addEventListener("click", () => loadModelAccess());
  byId("refresh-admin-models").addEventListener("click", () => loadAdminModels());
  byId("add-admin-model").addEventListener("click", () => openAdminModelEditor());
  byId("cancel-admin-model").addEventListener("click", () => { resetAdminModelEditor(); renderAdminModels(); });
  byId("admin-model-form").addEventListener("submit", saveAdminModel);
  byId("aside-model-link").addEventListener("click", () => selectView("models"));
  byId("footer-key-link").addEventListener("click", (event) => {
    event.preventDefault();
    selectView("overview");
    requestAnimationFrame(() => byId("anahtar").scrollIntoView({ behavior: "smooth", block: "start" }));
  });
  document.querySelectorAll('a[href="#codex-setup"]').forEach((link) => link.addEventListener("click", (event) => { event.preventDefault(); selectView("setup"); }));
  byId("refresh-users").addEventListener("click", () => loadUsers({ force: true }));
  byId("user-search").addEventListener("input", renderUsers);
  byId("user-filter").addEventListener("change", renderUsers);
  byId("refresh-usage").addEventListener("click", () => refresh());
  byId("open-command").addEventListener("click", openCommands);
  byId("command-search").addEventListener("input", () => { commandIndex = 0; renderCommands(); });
  byId("command-dialog").addEventListener("keydown", (event) => {
    if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      const buttons = [...byId("command-results").querySelectorAll(".command-item")];
      if (!buttons.length) return;
      event.preventDefault();
      if (document.activeElement === byId("command-search")) commandIndex = event.key === "ArrowDown" ? 0 : buttons.length - 1;
      else commandIndex = (commandIndex + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[commandIndex].focus();
    } else if (event.key === "Enter" && document.activeElement === byId("command-search")) {
      const item = filteredCommands()[commandIndex];
      if (item) { event.preventDefault(); runCommand(item.view); }
    }
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openCommands();
    }
  });
  window.addEventListener("hashchange", () => { if (state.user) selectView(viewFromHash(), { historyMode: "none" }); });
  window.addEventListener("popstate", () => { if (state.user) selectView(viewFromHash(), { historyMode: "none" }); });
  document.addEventListener("visibilitychange", scheduleRefresh);
  byId("add-user").addEventListener("click", () => openUserDialog("create"));
  byId("user-form").addEventListener("submit", saveUser);
  byId("password-form").addEventListener("submit", changePassword);
  byId("change-password").addEventListener("click", () => { byId("password-form").reset(); byId("password-form-message").hidden = true; byId("password-dialog").showModal(); });
  byId("logout").addEventListener("click", logout);
  byId("retry-auth").addEventListener("click", authenticate);
  document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => byId(button.dataset.closeDialog).close()));
  for (const id of ["user-dialog", "password-dialog"]) byId(id).addEventListener("close", () => byId(id).querySelectorAll('input[type="password"]').forEach((input) => { input.value = ""; }));

  byId("create-key").addEventListener("click", () => openProjectKeys());
  byId("access-manage-keys").addEventListener("click", () => openProjectKeys());
  byId("manage-project-keys").addEventListener("click", () => openProjectKeys());
  byId("next-manage-keys").addEventListener("click", () => openProjectKeys());
  byId("project-key-form").addEventListener("submit", saveProjectKey);
  byId("cancel-key-rename").addEventListener("click", resetKeyEditor);
  byId("project-key-select").addEventListener("change", event => { const key = state.keys.find(key => (key.id || "legacy") === event.target.value); if (key) selectProjectKey(key); });
  byId("retry-keys").addEventListener("click", refresh);
  byId("rotate-key").addEventListener("click", () => openProjectKeys({ replacement: true }));
  byId("revoke-key").addEventListener("click", () => revokeKey());
  byId("reveal-key").addEventListener("click", () => { state.revealed = !state.revealed; renderSecret(); });
  byId("copy-key").addEventListener("click", () => { if (state.secret) copy(state.secret, "API anahtarın kopyalandı"); });
  document.querySelectorAll("[data-example-language]").forEach((button) => button.addEventListener("click", () => {
    if (!["curl", "javascript", "python"].includes(button.dataset.exampleLanguage)) return;
    state.exampleLanguage = button.dataset.exampleLanguage;
    updateExample();
  }));
  byId("copy-example").addEventListener("click", () => { if (state.model) return copy(exampleFor(state.secret && state.revealed ? state.secret : "YOUR_KEY"), "İstek örneği kopyalandı"); });
  if (byId("copy-overview-code")) byId("copy-overview-code").addEventListener("click", () => { if (state.model) return copy(exampleFor(state.secret && state.revealed ? state.secret : "YOUR_KEY", state.exampleLanguage), "İstek örneği kopyalandı"); });
  byId("copy-codex-config")?.addEventListener("click", () => { if (state.model) return copy(codexConfig(), configNotice("kopyalandı")); });
  byId("download-codex-config")?.addEventListener("click", downloadCodexConfig);
  byId("save-large-profile")?.addEventListener("click", saveLargeCodexProfile);
  byId("download-large-profile")?.addEventListener("click", downloadLargeCodexProfile);
  byId("wake-large-gateway")?.addEventListener("click", wakeLargeGateway);
  document.querySelectorAll("[data-copy-target]").forEach((button) => button.addEventListener("click", () => {
    const value = byId(button.dataset.copyTarget).value;
    if (value) return copy(value, "Kopyalandı");
  }));
  window.addEventListener("pagehide", (event) => {
    suspended = true;
    lifecycleRevision++;
    identityRevision++;
    clearTimeout(refreshTimer);
    clearInterval(countdownTimer);
    clearTimeout(toastTimeout);
    byId("toast").hidden = true;
    for (const controller of requestControllers) controller.abort();
    for (const url of downloadUrls) URL.revokeObjectURL(url);
    downloadUrls.clear();
    clearModelAccess();
    clearAdminModels();
    clearSensitiveKey();
    activity?.clear();
    if (byId("project-keys-dialog").open) byId("project-keys-dialog").close();
    for (const input of document.querySelectorAll('input[type="password"]')) input.value = "";
    if (state.key) renderSecret();
    else updateExample();
    if (!event.persisted) playground?.dispose?.();
  });
  window.addEventListener("pageshow", (event) => {
    suspended = false;
    if (event.persisted) {
      document.body.classList.add("auth-pending");
      byId("auth-cover").hidden = false;
      byId("auth-status").textContent = "Oturum yeniden kontrol ediliyor…";
      authenticate();
    } else scheduleRefresh();
  });
  activity = window.KlyActivity?.init?.({ api, onTry: () => selectView("playground"), onHealth: renderModelHealth });
  window.addEventListener("klyapi:languagechange", () => {
    if (state.snapshot) render(state.snapshot, { localeOnly: true });
    if (canAdminister() && state.view === "users") renderUsers();
    if (byId("command-dialog").open) renderCommands();
    renderModelAccess();
    renderAdminModels();
    activity?.refreshLocale?.();
    playground?.refreshLocale?.();
    updateExample();
  });
  setBusy(false);
  authenticate();
})();
