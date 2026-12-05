const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../assets/i18n.js"), "utf8");

class TextNode {
  constructor(value, parent = null) { this.nodeType = 3; this.nodeValue = value; this.parentElement = parent; }
}

class Element {
  constructor(tag = "div", attributes = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attributes = new Map(Object.entries(attributes));
    this.dataset = {};
    for (const [name, value] of this.attributes) if (name.startsWith("data-")) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    this.children = [];
    this.parentElement = null;
    for (const child of children) this.append(child);
  }
  append(child) {
    if (child.nodeType === 1 || child.nodeType === 3) child.parentElement = this;
    this.children.push(child);
  }
  hasAttribute(name) { return this.attributes.has(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name.startsWith("data-")) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value);
  }
  addEventListener() {}
  querySelectorAll(selector) {
    if (selector === "*") return descendants(this);
    return [];
  }
  closest(selector) {
    const selectors = selector.split(",").map((part) => part.trim());
    for (let node = this; node; node = node.parentElement) {
      if (selectors.some((item) => item.startsWith("[") && item.endsWith("]")
        ? node.hasAttribute(item.slice(1, -1))
        : node.tagName.toLowerCase() === item)) return node;
    }
    return null;
  }
}

function descendants(root) {
  return root.children.flatMap((child) => child.nodeType === 1 ? [child, ...descendants(child)] : []);
}
function textNodes(root) {
  return root.children.flatMap((child) => child.nodeType === 3 ? [child] : textNodes(child));
}

function fixture({ locale = null, bodyChildren = [] } = {}) {
  const body = new Element("body", {}, bodyChildren);
  const localeButtons = [new Element("button", { "data-locale": "en" }), new Element("button", { "data-locale": "tr" })];
  const localeGroup = new Element("div", { class: "locale-switch" });
  const meta = new Element("meta", { name: "description", content: "KlyAPI konsoluna giriş yap. API anahtarlarını ve günlük token kullanımını yönet." });
  const document = {
    body,
    documentElement: { lang: "" },
    title: "API Anahtarın · KlyAPI",
    createTreeWalker(root) {
      const nodes = textNodes(root);
      let index = 0;
      return { nextNode: () => nodes[index++] || null };
    },
    querySelectorAll(selector) {
      if (selector === "*") return descendants(body);
      if (selector === "[data-locale]") return localeButtons;
      if (selector === 'meta[name="description"]') return [meta];
      return [];
    },
    querySelector(selector) { return selector === ".locale-switch" ? localeGroup : null; },
  };
  const storage = new Map(locale ? [["klyapi-language", locale]] : []);
  const windowEvents = new Map();
  let observerCallback;
  class MutationObserverMock {
    constructor(callback) { observerCallback = callback; }
    observe() {}
  }
  const window = {
    addEventListener(name, callback) {
      if (!windowEvents.has(name)) windowEvents.set(name, []);
      windowEvents.get(name).push(callback);
    },
    dispatchEvent(event) { for (const callback of windowEvents.get(event.type) || []) callback(event); },
  };
  vm.runInNewContext(source, {
    document, window, localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    NodeFilter: { SHOW_TEXT: 4 }, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, Element, MutationObserver: MutationObserverMock,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    Intl,
  }, { filename: "assets/i18n.js" });
  return { document, window, localeButtons, localeGroup, meta, getObserver: () => observerCallback };
}

test("static catalog phrases translate in both directions with English as the default", () => {
  const f = fixture();
  assert.equal(f.window.KlyI18n.locale(), "en");
  assert.equal(f.window.KlyI18n.translate("Anahtar oluştur"), "Create key");
  assert.equal(f.window.KlyI18n.translate("Create key", "tr"), "Anahtar oluştur");
  f.window.KlyI18n.setLocale("tr");
  assert.equal(f.document.documentElement.lang, "tr");
  assert.equal(f.window.KlyI18n.translate("Create key"), "Anahtar oluştur");
});

test("model capability guide has complete English and Turkish labels", () => {
  const f = fixture();
  for (const [tr, en] of [
    ["API yolları", "API routes"], ["Metin", "Text"], ["Görsel üretimi", "Image generation"],
    ["Görsel düzenleme", "Image editing"], ["Şu an desteklenmiyor", "Not currently supported"],
    ["GPT Image 2.6 · ayrı araç", "GPT Image 2.6 · separate tool"],
    ["GPT Image 2.6 ile tek bir görsel üret.", "Generate a single image with GPT Image 2.6."],
    ["Metin API’leri hazır. Görsel üretimi ayrı araçla sunulur; görsel düzenleme şu an desteklenmiyor.", "Text APIs are ready. Image generation is available as a separate tool; image editing is not currently supported."],
  ]) {
    assert.equal(f.window.KlyI18n.translate(tr, "en"), en);
    assert.equal(f.window.KlyI18n.translate(en, "tr"), tr);
  }
});

test("API key accessible label translates in both directions", () => {
  const f = fixture();
  assert.equal(f.window.KlyI18n.translate("API anahtarı", "en"), "API key");
  assert.equal(f.window.KlyI18n.translate("API key", "tr"), "API anahtarı");
});

test("count and elapsed-time templates translate while preserving values", () => {
  const f = fixture();
  const i18n = f.window.KlyI18n;
  assert.equal(i18n.translate("4 aktif anahtar"), "4 active keys");
  assert.equal(i18n.translate("3 model sunuluyor"), "3 models available");
  assert.equal(i18n.translate("2 / 5 kullanıcı"), "2 / 5 users");
  assert.equal(i18n.translate("7 dk önce güncellendi"), "Updated 7 min ago");
  assert.equal(i18n.translate("1,5 sn"), "1,5 sec");
  assert.equal(i18n.translate("1,000 aktif anahtar"), "1,000 active keys");
  assert.equal(i18n.translate("1,000 token uygulama kotası kaldı · 2 sa sonra yenilenir"), "1,000 app quota tokens remaining · 2 hr until reset");
  assert.equal(i18n.translate("Kaydedilen kullanım: 1,000 giriş + 250 çıkış = 1,250 token."), "Recorded usage: 1,000 input + 250 output = 1,250 tokens.");
  assert.equal(i18n.translate("Unlimited", "tr"), "Sınırsız");
  assert.equal(i18n.translate("4 active keys", "tr"), "4 aktif anahtar");
  assert.equal(i18n.translate("3 models available", "tr"), "3 model sunuluyor");
});

test("added subtree text and text attributes translate but user names and generated code stay intact", () => {
  const f = fixture();
  f.window.KlyI18n.setLocale("tr");
  const ordinary = new Element("button", { title: "Create key", "aria-label": "Create key" }, [new TextNode("Create key")]);
  const username = new Element("span", { "data-no-translate": "" }, [new TextNode("Create key")]);
  const generated = new Element("code", {}, [new TextNode("Create key")]);
  const container = new Element("section", {}, [ordinary, username, generated]);
  f.document.body.append(container);
  f.getObserver()([{ type: "childList", addedNodes: [container] }]);
  assert.equal(ordinary.children[0].nodeValue, "Anahtar oluştur");
  assert.equal(ordinary.getAttribute("title"), "Anahtar oluştur");
  assert.equal(ordinary.getAttribute("aria-label"), "Anahtar oluştur");
  assert.equal(username.children[0].nodeValue, "Create key");
  assert.equal(generated.children[0].nodeValue, "Create key");
});

test("language changes rerender translated page text without translating user or code content", () => {
  const staticText = new TextNode("Anahtar oluştur");
  const username = new Element("span", { "data-no-translate": "" }, [new TextNode("Anahtar oluştur")]);
  const code = new Element("pre", {}, [new TextNode("Anahtar oluştur")]);
  const f = fixture({ bodyChildren: [staticText, username, code] });
  assert.equal(staticText.nodeValue, "Create key");
  f.window.KlyI18n.setLocale("tr");
  assert.equal(staticText.nodeValue, "Anahtar oluştur");
  assert.equal(username.children[0].nodeValue, "Anahtar oluştur");
  assert.equal(code.children[0].nodeValue, "Anahtar oluştur");
  assert.equal(f.localeButtons[1].getAttribute("aria-pressed"), "true");
  assert.equal(f.localeGroup.getAttribute("aria-label"), "Dil");
  assert.equal(f.meta.getAttribute("content"), "KlyAPI konsoluna giriş yap. API anahtarlarını ve günlük token kullanımını yönet.");
});
