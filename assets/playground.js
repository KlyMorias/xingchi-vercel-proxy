(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KlyPlayground = api;
})(typeof window === "object" ? window : globalThis, function playgroundModule() {
  "use strict";

  const MODEL_IDS = Object.freeze(["gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
  const MODEL_NAMES = Object.freeze({ "gpt-6.1-sol": "GPT 6.1 Sol", "gpt-6-astra": "GPT 6 Astra", "gpt-6.2-sol": "GPT 6.2 Sol", "gpt-6.2-astra": "GPT 6.2 Astra" });
  const validModelId = (id) => typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(id)
    && !["__proto__", "constructor", "prototype", "default"].includes(id.toLowerCase());
  function modelDisplayName(model) {
    const supplied = typeof model.name === "string" ? model.name.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 120) : "";
    const name = supplied || (Object.hasOwn(MODEL_NAMES, model.id) ? MODEL_NAMES[model.id] : model.id);
    return MODEL_IDS.includes(model.id) ? name.replace(/^gpt[\s-]+/i, "") : name;
  }
  const localeTag = () => window.KlyI18n?.localeTag?.() || "tr-TR";
  const translate = (value) => typeof window === "object" ? (window.KlyI18n?.translate?.(value) ?? value) : value;
  const PROMPT_STARTERS = Object.freeze({
    idea: Object.freeze({ tr: "Yeni bir uygulama fikrini; hedef kullanıcı, temel özellikler ve ilk sürüm adımlarıyla geliştir.", en: "Develop a new app idea with its target users, core features, and first release steps." }),
    code: Object.freeze({ tr: "JavaScript ile bir API isteği gönderen, hata yönetimi içeren kısa bir örnek yaz.", en: "Write a short JavaScript example that sends an API request and handles errors." }),
    edit: Object.freeze({ tr: "Aşağıdaki metni daha açık ve akıcı hale getir:\n\n", en: "Make the following text clearer and more fluent:\n\n" }),
  });
  const MAX_EVENT_LENGTH = 2_000_000;
  const MAX_RESPONSE_LENGTH = 8_000_000;
  const MAX_IMAGE_RESPONSE_LENGTH = 20 * 1024 * 1024;
  // Allow the API's 300-second execution window plus time to deliver its response.
  const IDLE_TIMEOUT_MS = 310_000;
  const keyPattern = /^kly_[A-Za-z0-9_-]{43}$/;

  function fail(message, code = "invalid_response") {
    return Object.assign(new Error(message), { code });
  }

  function safeMessage(message) {
    return String(message || "API isteği tamamlanamadı.").slice(0, 800)
      .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|kly_[A-Za-z0-9_-]{12,})(?![A-Za-z0-9_-])/g, "[anahtar gizlendi]");
  }

  function apiError(value, status) {
    const detail = typeof value?.error === "string" ? value.error
      : value?.error?.message || value?.message;
    const prefix = status ? `HTTP ${status} · ` : "";
    if (detail) return fail(prefix + safeMessage(detail), "api_error");
    const generic = status === 401 ? "API anahtarı geçersiz veya iptal edilmiş."
      : status === 403 ? "Sağlayıcı bu isteğe izin vermedi."
        : status === 413 ? "İstek gövdesi çok büyük. Daha kısa bir istemle tekrar dene."
          : status === 429 ? "Kullanım sınırına ulaşıldı. Kotanın yenilenmesini bekle."
            : status >= 500 ? "API şu anda yanıt veremiyor. Biraz sonra yeniden dene."
              : "API isteği tamamlanamadı.";
    return fail(prefix + generic, "api_error");
  }

  function validateInput({ key, model, prompt, maxOutputTokens }, offeredModels = MODEL_IDS) {
    if (typeof key !== "string" || !keyPattern.test(key)) {
      throw fail("Panelden oluşturduğun kişisel kly_ anahtarını kullan. Kaynak sağlayıcı anahtarını buraya girme.", "invalid_key");
    }
    if (!validModelId(model) || !Array.isArray(offeredModels) || !offeredModels.includes(model)) {
      throw fail("Katalogdan kullanılabilir bir model seç.", "invalid_model");
    }
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 8000) {
      throw fail("İstem 1–8000 karakter olmalı.", "invalid_prompt");
    }
    if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 64 || maxOutputTokens > 4096) {
      throw fail("Çıktı sınırı 64–4096 arasında bir tam sayı olmalı.", "invalid_limit");
    }
    return { model, input: prompt.trim(), max_output_tokens: maxOutputTokens, stream: true, store: false };
  }

  function validateImageInput({ key, prompt, size = "1024x1024", quality = "medium" }) {
    if (typeof key !== "string" || !keyPattern.test(key)) {
      throw fail("Panelden oluşturduğun kişisel kly_ anahtarını kullan. Kaynak sağlayıcı anahtarını buraya girme.", "invalid_key");
    }
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 32000) {
      throw fail("Görsel istemi 1–32000 karakter olmalı.", "invalid_prompt");
    }
    if (!["1024x1024", "1536x1024", "1024x1536"].includes(size)) {
      throw fail("Geçerli bir görsel tuvali seç.", "invalid_image_size");
    }
    if (!["low", "medium", "high"].includes(quality)) {
      throw fail("Geçerli bir görsel kalitesi seç.", "invalid_image_quality");
    }
    return { model: "gpt-image-2.6-sunburst", prompt: prompt.trim(), n: 1, size, quality, output_format: "webp", output_compression: 80, background: "opaque" };
  }

  function parseImageResponse(value, status = 200) {
    if (status < 200 || status >= 300 || value?.error) throw apiError(value, status);
    const encoded = value?.data?.length === 1 ? value.data[0]?.b64_json : null;
    const format = value?.output_format;
    if (typeof encoded !== "string" || encoded.length < 16 || encoded.length > MAX_IMAGE_RESPONSE_LENGTH
      || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)
      || !["png", "jpeg", "webp"].includes(format)) {
      throw fail("API geçerli bir görsel döndürmedi.", "invalid_image_response");
    }
    const usage = providerUsage(value.usage);
    return { source: `data:image/${format};base64,${encoded}`, format, usage };
  }

  // Incremental SSE line parsing keeps split UTF-8 characters and CRLF pairs
  // intact. The caller decides which Responses events are meaningful.
  function createSseParser(onEvent) {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let buffer = "";
    let data = [];
    let eventName = "";
    let blockLength = 0;
    let closed = false;
    let halted = false;
    function dispatch() {
      const raw = data.join("\n");
      data = [];
      blockLength = 0;
      const name = eventName;
      eventName = "";
      if (!raw || raw === "[DONE]") return;
      let event;
      try { event = JSON.parse(raw); }
      catch { throw fail("API akışında geçersiz bir olay alındı.", "invalid_event"); }
      if (!event || typeof event !== "object" || Array.isArray(event)) {
        throw fail("API akışında geçersiz bir olay alındı.", "invalid_event");
      }
      if (onEvent(event.type || !name ? event : { ...event, type: name }) === false) halted = true;
    }
    function line(value) {
      if (!value) { dispatch(); return; }
      if (value.startsWith(":")) return;
      const colon = value.indexOf(":");
      const field = colon < 0 ? value : value.slice(0, colon);
      let text = colon < 0 ? "" : value.slice(colon + 1);
      if (text.startsWith(" ")) text = text.slice(1);
      if (field === "data") {
        blockLength += text.length;
        if (blockLength > MAX_EVENT_LENGTH) throw fail("API olayı görüntülenemeyecek kadar büyük.", "response_too_large");
        data.push(text);
      } else if (field === "event") eventName = text;
    }
    function drain(final) {
      while (!halted) {
        const index = buffer.search(/[\r\n]/);
        if (index < 0 || (!final && index === buffer.length - 1 && buffer[index] === "\r")) break;
        const width = buffer[index] === "\r" && buffer[index + 1] === "\n" ? 2 : 1;
        line(buffer.slice(0, index));
        buffer = buffer.slice(index + width);
      }
      if (halted) { buffer = ""; return; }
      if (buffer.length > MAX_EVENT_LENGTH) throw fail("API olayı görüntülenemeyecek kadar büyük.", "response_too_large");
      if (final) {
        if (buffer) line(buffer);
        buffer = "";
        if (data.length) dispatch();
      }
    }
    return {
      push(chunk) {
        if (halted) return;
        if (closed) throw fail("Akış ayrıştırıcısı zaten kapalı.", "parser_closed");
        try { buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true }); }
        catch { throw fail("API akışı geçerli UTF-8 içermiyor.", "invalid_event"); }
        drain(false);
      },
      end() {
        if (closed) return;
        closed = true;
        try { buffer += decoder.decode(); }
        catch { throw fail("API akışı yarım bir UTF-8 karakteriyle kesildi.", "invalid_event"); }
        drain(true);
      },
    };
  }

  function responseText(response) {
    return response.output.filter((item) => item?.type === "message")
      .map((item) => (Array.isArray(item.content) ? item.content : []).map((part) =>
        part?.type === "output_text" && typeof part.text === "string" ? part.text
          : part?.type === "refusal" && typeof part.refusal === "string" ? part.refusal : "").join(""))
      .filter(Boolean).join("\n\n");
  }

  function providerUsage(value) {
    const count = (number) => Number.isSafeInteger(number) && number >= 0;
    if (!value || typeof value !== "object" || Array.isArray(value)
      || ![value.input_tokens, value.output_tokens, value.total_tokens].every(count)
      || !Number.isSafeInteger(value.input_tokens + value.output_tokens)
      || value.total_tokens !== value.input_tokens + value.output_tokens) return null;
    // Token detail counters are subsets, not additional token charges. Other
    // provider detail fields may contain structured extension metadata.
    for (const [name, ceiling] of [["input_tokens_details", value.input_tokens], ["output_tokens_details", value.output_tokens]]) {
      if (value[name] === undefined || value[name] === null) continue;
      const details = value[name];
      if (!details || typeof details !== "object" || Array.isArray(details)
        || !Object.entries(details).every(([field, number]) => !field.endsWith("_tokens") || (count(number) && number <= ceiling))) return null;
    }
    return { inputTokens: value.input_tokens, outputTokens: value.output_tokens, totalTokens: value.total_tokens };
  }

  function createResponseAccumulator() {
    const parts = new Map();
    let text = "";
    let status = "in_progress";
    let outputTokens = null;
    let inputTokens = null;
    let totalTokens = null;
    let usageStatus = "pending";
    let incompleteReason = "";
    let terminal = false;
    function partKey(event) {
      const output = Number.isSafeInteger(event.output_index) && event.output_index >= 0 ? event.output_index : 0;
      const content = Number.isSafeInteger(event.content_index) && event.content_index >= 0 ? event.content_index : 0;
      return `${output}:${content}`;
    }
    function updateText() {
      text = [...parts.entries()].sort(([a], [b]) => {
        const ai = a.split(":").map(Number), bi = b.split(":").map(Number);
        return ai[0] - bi[0] || ai[1] - bi[1];
      }).map(([, value]) => value).join("");
      if (text.length > MAX_RESPONSE_LENGTH) throw fail("Yanıt görüntülenemeyecek kadar büyük.", "response_too_large");
    }
    function snapshot() { return { text, status, inputTokens, outputTokens, totalTokens, usageStatus, incompleteReason, terminal }; }
    function accept(event) {
      if (terminal) return snapshot();
      if (event.error || ["error", "response.failed", "response.cancelled"].includes(event.type)) {
        throw apiError(event.response?.error ? { error: event.response.error } : event);
      }
      if (["response.output_text.delta", "response.refusal.delta"].includes(event.type)) {
        if (typeof event.delta !== "string") throw fail("API metin olayı geçersiz.", "invalid_event");
        const key = partKey(event);
        parts.set(key, (parts.get(key) || "") + event.delta);
        updateText();
      } else if (["response.output_text.done", "response.refusal.done"].includes(event.type)) {
        const value = event.type === "response.refusal.done" ? event.refusal : event.text;
        if (typeof value !== "string") throw fail("API metin olayı geçersiz.", "invalid_event");
        parts.set(partKey(event), value);
        updateText();
      } else if (["response.completed", "response.incomplete"].includes(event.type)) {
        const response = event.response;
        const expected = event.type === "response.completed" ? "completed" : "incomplete";
        if (!response || response.object !== "response" || response.status !== expected || !Array.isArray(response.output)) {
          throw fail("API yanıtı geçerli bir tamamlanma olayı içermiyor.", "invalid_response");
        }
        if (response.error) throw apiError(response);
        text = responseText(response);
        if (text.length > MAX_RESPONSE_LENGTH) throw fail("Yanıt görüntülenemeyecek kadar büyük.", "response_too_large");
        const measured = providerUsage(response.usage);
        inputTokens = measured?.inputTokens ?? null;
        outputTokens = measured?.outputTokens ?? null;
        totalTokens = measured?.totalTokens ?? null;
        usageStatus = measured ? "reported" : response.usage === undefined || response.usage === null ? "unavailable" : "invalid";
        status = expected;
        incompleteReason = typeof response.incomplete_details?.reason === "string" ? response.incomplete_details.reason : "";
        terminal = true;
      }
      return snapshot();
    }
    return { accept, snapshot, finish() {
      if (!terminal) throw fail("Yanıt tamamlanmadan bağlantı kesildi. Görünen metin kısmi olabilir.", "incomplete_stream");
      return snapshot();
    } };
  }

  async function readText(response, maximum = MAX_EVENT_LENGTH, onActivity) {
    if (!response.body?.getReader) {
      const text = await response.text();
      if (text.length > maximum) throw fail("API yanıtı çok büyük.", "response_too_large");
      return text;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (value?.byteLength) onActivity?.();
        text += done ? decoder.decode() : decoder.decode(value, { stream: true });
        if (text.length > maximum) throw fail("API yanıtı çok büyük.", "response_too_large");
        if (done) return text;
      }
    } finally {
      try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* Best effort. */ }
      reader.releaseLock();
    }
  }

  async function consumeResponse(response, { onUpdate = () => {}, onActivity, signal } = {}) {
    const accumulator = createResponseAccumulator();
    if (!(response.headers.get("content-type") || "").toLowerCase().includes("text/event-stream")) {
      const raw = await readText(response, response.ok ? MAX_RESPONSE_LENGTH : 32_000, onActivity);
      let value;
      try { value = JSON.parse(raw); }
      catch { throw response.ok ? fail("API geçerli bir JSON yanıtı döndürmedi.") : apiError(null, response.status); }
      if (!response.ok || value?.error) throw apiError(value, response.status);
      const snapshot = accumulator.accept({ type: value?.status === "incomplete" ? "response.incomplete" : "response.completed", response: value });
      onUpdate(snapshot);
      return accumulator.finish();
    }
    if (!response.ok) {
      const raw = await readText(response, 32_000, onActivity);
      let value;
      try { value = JSON.parse(raw); } catch { /* Use a safe HTTP error. */ }
      throw apiError(value, response.status);
    }
    if (!response.body?.getReader) throw fail("Tarayıcı yanıt akışını okuyamıyor.");
    const reader = response.body.getReader();
    let terminal = false;
    let totalBytes = 0;
    const parser = createSseParser((event) => {
      const snapshot = accumulator.accept(event);
      terminal = snapshot.terminal;
      onUpdate(snapshot);
      return !terminal;
    });
    try {
      while (!terminal) {
        if (signal?.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" });
        const { value, done } = await reader.read();
        if (done) { parser.end(); break; }
        if (value.byteLength) onActivity?.();
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_LENGTH) throw fail("API yanıtı çok büyük.", "response_too_large");
        parser.push(value);
      }
      return accumulator.finish();
    } finally {
      try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* Never wait on a provider after a terminal event. */ }
      reader.releaseLock();
    }
  }

  function init({ getKey = () => null, getModels = () => [], onComplete = () => {}, onAnnounce = () => {} } = {}) {
    const ids = ["form", "key", "key-note", "model", "model-note", "prompt", "limit", "send", "stop", "output", "empty", "status", "elapsed", "first-token", "first-token-label", "input-tokens", "tokens", "total-tokens", "usage-source", "error", "copy", "clear"];
    const ui = Object.fromEntries(ids.map((id) => [id, document.getElementById(`playground-${id}`)]));
    if (ids.some((id) => !ui[id])) throw new Error("Playground markup is incomplete");
    const imageUi = {
      modeText: document.getElementById("playground-mode-text"),
      modeImage: document.getElementById("playground-mode-image"),
      imageOptions: document.getElementById("playground-image-options"),
      imageSize: document.getElementById("playground-image-size"),
      imageQuality: document.getElementById("playground-image-quality"),
      imageResult: document.getElementById("playground-image-result"),
      imagePreview: document.getElementById("playground-image-preview"),
      imageDownload: document.getElementById("playground-image-download"),
      formTitle: document.getElementById("playground-form-title"),
      formNote: document.getElementById("playground-form-note"),
      sendLabel: document.getElementById("playground-send-label"),
      submitNote: document.getElementById("playground-submit-note"),
      responseTitle: document.getElementById("playground-response-title"),
      emptyTitle: document.getElementById("playground-empty-title"),
      emptyNote: document.getElementById("playground-empty-note"),
    };
    const toggle = document.getElementById("playground-key-toggle");
    const starters = [...ui.form.querySelectorAll("button[data-playground-prompt]")];
    const listeners = [];
    let models = [];
    let busy = false;
    let controller;
    let timeout;
    let ticker;
    let animation;
    let started = 0;
    let elapsed = 0;
    let firstToken = null;
    let abortReason = "";
    let output = "";
    let tokens = null;
    let inputTokens = null;
    let totalTokens = null;
    let usageStatus = "idle";
    let mode = "text";
    let imageSource = "";
    let imageFormat = "webp";
    let disposed = false;
    let statusMessage = "Hazır";
    let statusKind = "idle";
    let errorMessage = "";
    const now = () => performance.now();
    function resetIdleTimeout() {
      clearTimeout(timeout);
      if (controller.signal.aborted) return;
      timeout = setTimeout(() => {
        if (controller.signal.aborted) return;
        abortReason = "timeout";
        controller.abort();
      }, IDLE_TIMEOUT_MS);
    }
    function listen(node, event, listener) { node.addEventListener(event, listener); listeners.push(() => node.removeEventListener(event, listener)); }
    function status(label, kind = "idle") { statusMessage = label; statusKind = kind; ui.status.textContent = translate(label); ui.status.dataset.state = kind; }
    function renderMetrics() {
      const seconds = localeTag() === "tr-TR" ? "sn" : "sec";
      ui.elapsed.textContent = started ? `${((busy ? now() - started : elapsed) / 1000).toFixed(1)} ${seconds}` : "—";
      ui["first-token"].textContent = firstToken === null ? "—" : `${(firstToken / 1000).toFixed(2)} ${seconds}`;
      ui.tokens.textContent = tokens === null ? "—" : new Intl.NumberFormat(localeTag()).format(tokens);
      ui["input-tokens"].textContent = inputTokens === null ? "—" : new Intl.NumberFormat(localeTag()).format(inputTokens);
      ui["total-tokens"].textContent = totalTokens === null ? "—" : new Intl.NumberFormat(localeTag()).format(totalTokens);
      ui["usage-source"].dataset.state = usageStatus;
      ui["usage-source"].textContent = translate(usageStatus === "reported" ? "Kaynak: sağlayıcı yanıtı · Giriş + çıkış toplamı doğrulandı."
        : usageStatus === "pending" ? "Sağlayıcının kullanım verisi bekleniyor; akış parçaları token sayısı değildir."
          : usageStatus === "invalid" ? "Sağlayıcının token verisi geçersiz; sayılar gösterilmedi."
            : usageStatus === "unavailable" ? "Sağlayıcının token verisi alınamadı; kullanım sıfır kabul edilmedi."
              : "Token sayıları yalnızca sağlayıcının doğrulanmış kullanım verisinden gösterilir.");
    }
    function renderOutput() {
      animation = undefined;
      ui.output.textContent = output;
      ui.empty.hidden = mode === "image" ? Boolean(imageSource) : Boolean(output);
      ui.output.hidden = mode === "image" || !output;
      ui.copy.disabled = mode === "image" || !output;
      if (imageUi.imageResult) imageUi.imageResult.hidden = mode !== "image" || !imageSource;
      if (imageUi.imagePreview) imageUi.imagePreview.src = imageSource || "";
      if (imageUi.imageDownload) {
        imageUi.imageDownload.hidden = mode !== "image" || !imageSource;
        imageUi.imageDownload.href = imageSource || "#";
        imageUi.imageDownload.download = `klyapi-image.${imageFormat}`;
      }
      renderMetrics();
    }
    function scheduleOutput() { if (animation === undefined) animation = requestAnimationFrame(renderOutput); }
    function setBusy(value) {
      busy = value;
      ui.send.disabled = value || (mode === "text" && !models.length);
      ui.stop.disabled = !value;
      ui.stop.hidden = !value;
      for (const name of ["key", "prompt", "limit", "clear"]) ui[name].disabled = value;
      ui.model.disabled = value || !models.length;
      for (const starter of starters) starter.disabled = value;
      if (toggle) toggle.disabled = value;
      ui.form.setAttribute("aria-busy", String(value));
    }
    function renderModeLabels() {
      const isImage = mode === "image";
      if (imageUi.formTitle) imageUi.formTitle.textContent = translate(isImage ? "Görsel oluştur" : "İstek oluştur");
      if (imageUi.formNote) imageUi.formNote.textContent = translate(isImage ? "GPT Image 2.6 ile tek bir görsel üret." : "Kullanım, giriş ve çıkış tokenlarıyla hesaplanır.");
      if (imageUi.sendLabel) imageUi.sendLabel.textContent = translate(isImage ? "Görsel oluştur" : "İstek gönder");
      if (imageUi.submitNote) imageUi.submitNote.textContent = translate(isImage ? "Görsel sağlayıcısı sunucuda güvenli biçimde çağrılır." : "İstekler aynı KlyAPI bağlantısından geçer.");
      imageUi.submitNote?.classList.toggle("playground-submit-note-image", isImage);
      if (imageUi.responseTitle) imageUi.responseTitle.textContent = translate(isImage ? "Üretilen görsel" : "Model yanıtı");
      if (imageUi.imagePreview) imageUi.imagePreview.alt = translate("Üretilen görsel");
      if (ui["first-token-label"]) ui["first-token-label"].textContent = translate(isImage ? "İlk görsel" : "İlk metin");
      if (imageUi.emptyTitle) imageUi.emptyTitle.textContent = translate(isImage ? "Bir fikirle başla" : "Bir mesajla başla");
      if (imageUi.emptyNote) imageUi.emptyNote.innerHTML = translate(isImage ? "İstemi yaz, ölçü ve kaliteyi seç.<br>Görsel burada görünecek." : "Gerçek yanıt burada akış halinde görünecek.<br>Hazır olduğunda ilk isteğini gönder.");
      ui.prompt.maxLength = isImage ? 32000 : 8000;
      ui.prompt.placeholder = translate(isImage ? "Örn. Siyah beyaz, sinematik ışıkta uçakta uçan bir kedi…" : "Bir fikir, bir soru, bir başlangıç…");
    }
    function setMode(next) {
      if (busy || !["text", "image"].includes(next)) return;
      const changed = mode !== next;
      mode = next;
      const isImage = mode === "image";
      imageUi.modeText?.classList.toggle("active", !isImage);
      imageUi.modeImage?.classList.toggle("active", isImage);
      imageUi.modeText?.setAttribute("aria-selected", String(!isImage));
      imageUi.modeImage?.setAttribute("aria-selected", String(isImage));
      imageUi.imageOptions && (imageUi.imageOptions.hidden = !isImage);
      if (document.querySelectorAll) document.querySelectorAll("[data-playground-text-only]").forEach((node) => { node.hidden = isImage; });
      renderModeLabels();
      if (changed) clearResult();
      if (!isImage) ui.prompt.value = ui.prompt.value || translate("Merhaba! Tek cümleyle kendini tanıt.");
      status(isImage ? "Görsel hazır" : "Hazır", "idle");
      renderOutput();
      setBusy(false);
    }
    function showError(message) {
      errorMessage = safeMessage(message);
      ui.error.textContent = translate(errorMessage).replaceAll("[anahtar gizlendi]", translate("[anahtar gizlendi]"));
      ui.error.hidden = false;
    }
    function updateKeyNote() {
      const available = keyPattern.test(String(getKey() || ""));
      ui["key-note"].textContent = translate(ui.key.value.trim() ? "Bu anahtar yalnızca bu sayfa açıkken bellekte tutulur."
        : available ? "Yeni oluşturduğun kişisel anahtar bu oturumda otomatik kullanılabilir."
          : "Tam anahtarın tekrar gösterilmez; kaydettiğin kişisel kly_ anahtarını gir.");
    }
    function updateModelNote() {
      const selected = models.find((model) => model.id === ui.model.value);
      const warning = selected?.availability === "balance_required";
      ui["model-note"].textContent = !models.length ? translate("Şu anda kullanılabilir metin modeli yok.")
        : warning ? translate(selected.note || "Son testte sağlayıcı bu model grubu için yetersiz bakiye bildirdi.")
          : translate("Gönderdiğin her test, hesabının kullanım kotasından düşer.");
      ui["model-note"].classList.toggle("warning", Boolean(warning));
    }
    function setModels(offered = getModels()) {
      const selected = ui.model.value;
      const seen = new Set();
      models = (Array.isArray(offered) ? offered : []).filter((model) => validModelId(model?.id)
        && !seen.has(model.id) && seen.add(model.id)).map((model) => ({ id: model.id,
        name: modelDisplayName(model),
        availability: model.availability === "balance_required" ? "balance_required" : "configured",
        note: typeof model.note === "string" ? model.note.slice(0, 300) : "" }));
      ui.model.replaceChildren();
      for (const model of models) {
        const option = document.createElement("option");
        option.value = model.id;
        option.textContent = model.name + (model.availability === "balance_required" ? ` · ${translate("Bakiye gerekli")}` : "");
        option.dataset.noTranslate = "";
        ui.model.append(option);
      }
      if (models.some((model) => model.id === selected)) ui.model.value = selected;
      ui.send.disabled = busy || (mode === "text" && !models.length);
      ui.model.disabled = busy || !models.length;
      updateKeyNote();
      updateModelNote();
    }
    function setSelectedModel(model) {
      if (busy || !models.some((item) => item.id === model)) return false;
      ui.model.value = model;
      updateModelNote();
      return true;
    }
    function clearKey() {
      if (controller && busy) { abortReason = "user"; controller.abort(); }
      ui.key.value = "";
      ui.key.type = "password";
      if (toggle) { toggle.setAttribute("aria-pressed", "false"); toggle.setAttribute("aria-label", translate("Anahtarı göster")); }
      updateKeyNote();
    }
    function clearResult() {
      if (busy && controller) { abortReason = "user"; controller.abort(); }
      output = "";
      imageSource = "";
      imageFormat = "webp";
      tokens = null;
      inputTokens = null;
      totalTokens = null;
      usageStatus = "idle";
      firstToken = null;
      started = 0;
      elapsed = 0;
      ui.error.hidden = true;
      ui.error.textContent = "";
      errorMessage = "";
      status("Hazır", "idle");
      renderOutput();
    }
    async function runImage(event) {
      event.preventDefault();
      if (busy || disposed) return;
      ui.error.hidden = true; ui.error.textContent = ""; errorMessage = "";
      const key = ui.key.value.trim() || String(getKey() || "");
      let payload;
      try { payload = validateImageInput({ key, prompt: ui.prompt.value, size: imageUi.imageSize?.value || "1024x1024", quality: imageUi.imageQuality?.value || "medium" }); }
      catch (error) { showError(error.message); status("Bilgilerini kontrol et", "error"); return; }
      controller = new AbortController(); abortReason = ""; output = ""; imageSource = ""; imageFormat = "webp";
      tokens = null; inputTokens = null; totalTokens = null; usageStatus = "pending"; firstToken = null; elapsed = 0; started = now();
      ui.empty.textContent = translate("Görsel hazırlanıyor…"); setBusy(true); status("Görsel hazırlanıyor…", "loading"); renderOutput();
      ticker = setInterval(renderMetrics, 250);
      resetIdleTimeout();
      let outcome = "error";
      try {
        const response = await fetch("/api/v1/images/generations", { method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload), signal: controller.signal });
        resetIdleTimeout();
        const raw = await readText(response, response.ok ? MAX_IMAGE_RESPONSE_LENGTH : 32_000, resetIdleTimeout);
        let value; try { value = JSON.parse(raw); } catch { throw response.ok ? fail("API geçerli bir JSON görsel yanıtı döndürmedi.", "invalid_image_response") : apiError(null, response.status); }
        const result = parseImageResponse(value, response.status); imageSource = result.source; imageFormat = result.format;
        if (result.usage) { inputTokens = result.usage.inputTokens; tokens = result.usage.outputTokens; totalTokens = result.usage.totalTokens; usageStatus = "reported"; } else usageStatus = "unavailable";
        firstToken = now() - started; outcome = "completed"; status("Görsel hazır", "complete");
      } catch (error) {
        if (controller.signal.aborted) { outcome = abortReason === "timeout" ? "timeout" : "cancelled"; status(abortReason === "timeout" ? "Zaman aşımı" : "Durduruldu", "warning"); if (abortReason === "timeout") showError("Sunucudan uzun süre veri gelmedi. Yeniden deneyebilirsin."); }
        else { status("Görsel oluşturulamadı", "error"); showError(error.code ? error.message : "Görsel API bağlantısı kesildi veya kurulamadı."); }
      } finally {
        clearTimeout(timeout); clearInterval(ticker); elapsed = now() - started; setBusy(false); if (usageStatus === "pending") usageStatus = "unavailable";
        if (!imageSource) ui.empty.textContent = translate(outcome === "cancelled" ? "Görsel üretimi durduruldu." : outcome === "timeout" ? "Görsel üretimi zaman aşımına uğradı." : "Görsel alınamadı. Hata ayrıntısını kontrol et.");
        renderOutput();
        try { onComplete({ status: outcome, model: "gpt-image-2.6-sunburst", usageStatus, usage: usageStatus === "reported" ? { input_tokens: inputTokens, output_tokens: tokens, total_tokens: totalTokens } : null }); } catch { /* Keep visual output if dashboard refresh fails. */ }
      }
    }
    async function run(event) {
      if (mode === "image") return runImage(event);
      event.preventDefault();
      if (busy || disposed) return;
      ui.error.hidden = true;
      ui.error.textContent = "";
      errorMessage = "";
      const key = ui.key.value.trim() || String(getKey() || "");
      let payload;
      try {
        payload = validateInput({ key, model: ui.model.value, prompt: ui.prompt.value, maxOutputTokens: Number(ui.limit.value) }, models.map((model) => model.id));
      } catch (error) { showError(error.message); status("Bilgilerini kontrol et", "error"); return; }
      controller = new AbortController();
      abortReason = "";
      output = "";
      tokens = null;
      inputTokens = null;
      totalTokens = null;
      usageStatus = "pending";
      firstToken = null;
      elapsed = 0;
      started = now();
      ui.empty.textContent = translate("Model yanıtı bekleniyor…");
      setBusy(true);
      status("Bağlanıyor…", "loading");
      renderOutput();
      ticker = setInterval(renderMetrics, 250);
      resetIdleTimeout();
      let outcome = "error";
      try {
        const response = await fetch("/api/v1/responses", { method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(payload), signal: controller.signal });
        resetIdleTimeout();
        const result = await consumeResponse(response, { signal: controller.signal, onActivity: resetIdleTimeout, onUpdate(snapshot) {
          if (snapshot.text && firstToken === null) firstToken = now() - started;
          output = snapshot.text;
          tokens = snapshot.outputTokens;
          inputTokens = snapshot.inputTokens;
          totalTokens = snapshot.totalTokens;
          usageStatus = snapshot.usageStatus;
          if (output && !snapshot.terminal) status("Yanıt geliyor…", "streaming");
          scheduleOutput();
        } });
        outcome = result.status;
        if (result.status === "incomplete") {
          status("Kısmi yanıt", "warning");
          showError(result.incompleteReason === "max_output_tokens"
            ? "Çıktı sınırına ulaşıldı. Daha kısa bir yanıt isteyebilir veya çıktı sınırını artırabilirsin."
            : "Sağlayıcı yanıtı eksik tamamladı. Görünen metin kısmi olabilir.");
        } else status("Tamamlandı", "complete");
        if (!output) ui.empty.textContent = translate("Sağlayıcı görünür bir metin döndürmedi.");
      } catch (error) {
        if (controller.signal.aborted) {
          outcome = abortReason === "timeout" ? "timeout" : "cancelled";
          status(abortReason === "timeout" ? "Zaman aşımı" : "Durduruldu", "warning");
          if (abortReason === "timeout") showError("Sunucudan uzun süre veri gelmedi. Görünen metin kısmi olabilir.");
        } else {
          status("İstek tamamlanamadı", "error");
          showError(error.code ? error.message : "API bağlantısı kesildi veya kurulamadı. Görünen metin kısmi olabilir.");
        }
      } finally {
        clearTimeout(timeout);
        clearInterval(ticker);
        if (animation !== undefined) { cancelAnimationFrame(animation); animation = undefined; }
        elapsed = now() - started;
        setBusy(false);
        if (usageStatus === "pending") usageStatus = "unavailable";
        if (!output) ui.empty.textContent = translate(outcome === "completed" ? "Sağlayıcı görünür bir metin döndürmedi."
          : outcome === "incomplete" ? "Görünür metin oluşmadan yanıt sınırına ulaşıldı."
            : outcome === "cancelled" ? "Test durduruldu."
              : outcome === "timeout" ? "Test zaman aşımına uğradı." : "Yanıt alınamadı. Hata ayrıntısını kontrol et.");
        renderOutput();
        try { onComplete({ status: outcome, model: payload.model, usageStatus,
          usage: usageStatus === "reported" ? { input_tokens: inputTokens, output_tokens: tokens, total_tokens: totalTokens } : null }); } catch { /* A dashboard refresh must not change the test result. */ }
      }
    }
    listen(ui.form, "submit", run);
    if (imageUi.modeText) listen(imageUi.modeText, "click", () => setMode("text"));
    if (imageUi.modeImage) listen(imageUi.modeImage, "click", () => setMode("image"));
    for (const starter of starters) listen(starter, "click", () => {
      if (busy || disposed || !Object.hasOwn(PROMPT_STARTERS, starter.dataset.playgroundPrompt)) return;
      const language = window.KlyI18n?.locale?.() || "tr";
      ui.prompt.value = PROMPT_STARTERS[starter.dataset.playgroundPrompt][language === "en" ? "en" : "tr"];
      ui.prompt.focus();
    });
    listen(ui.stop, "click", () => { if (busy) { abortReason = "user"; controller.abort(); } });
    listen(ui.key, "input", updateKeyNote);
    listen(ui.model, "change", updateModelNote);
    if (toggle) listen(toggle, "click", () => {
      const visible = ui.key.type === "password";
      ui.key.type = visible ? "text" : "password";
      toggle.setAttribute("aria-pressed", String(visible));
      toggle.setAttribute("aria-label", translate(visible ? "Anahtarı gizle" : "Anahtarı göster"));
    });
    listen(ui.copy, "click", async () => {
      if (!output) return;
      try { await navigator.clipboard.writeText(output); onAnnounce(translate("Yanıt kopyalandı")); }
      catch { onAnnounce(translate("Kopyalanamadı. Yanıt metnini elle seçebilirsin.")); }
    });
    listen(ui.clear, "click", () => { if (!busy) clearResult(); });
    listen(window, "pagehide", clearKey);
    ui.prompt.maxLength = 8000;
    ui.limit.min = "64";
    ui.limit.max = "4096";
    ui.limit.step = "1";
    if (!ui.limit.value) ui.limit.value = "512";
    setModels();
    setMode("text");
    setBusy(false);
    status("Hazır", "idle");
    renderOutput();
    return Object.freeze({ setModels, setSelectedModel, setMode, refreshLocale() {
      renderModeLabels(); renderMetrics(); updateKeyNote(); updateModelNote(); status(statusMessage, statusKind);
      for (const option of ui.model.options) {
        const selected = models.find((model) => model.id === option.value);
        if (selected) option.textContent = selected.name + (selected.availability === "balance_required" ? ` · ${translate("Bakiye gerekli")}` : "");
      }
      if (errorMessage && !ui.error.hidden) ui.error.textContent = translate(errorMessage).replaceAll("[anahtar gizlendi]", translate("[anahtar gizlendi]"));
    }, clearKey, clear: clearResult, dispose() {
      if (disposed) return;
      disposed = true;
      clearKey();
      clearTimeout(timeout);
      clearInterval(ticker);
      if (animation !== undefined) cancelAnimationFrame(animation);
      for (const remove of listeners) remove();
    } });
  }

  return Object.freeze({ init, validateInput, validateImageInput, parseImageResponse, createSseParser, createResponseAccumulator, consumeResponse, safeMessage, MODEL_IDS });
});
