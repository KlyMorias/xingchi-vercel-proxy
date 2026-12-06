const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const config = require('../assets/codex-config');
const source = fs.readFileSync(path.join(__dirname, '../assets/key.js'), 'utf8');

function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
const token = suffix => `kly_${suffix.repeat(43)}`;
function accounting(overrides = {}) {
  return { source: 'provider_usage', status: 'complete', quota_scope: 'application_daily', provider_balance: null,
    provider_balance_status: 'not_exposed', reserved_kind: 'admission_estimate', unknown_requests_today: 0,
    legacy_usage_unknown: false, last_settlement: null, ...overrides };
}
function account({ username = 'Owner', role = 'admin', can_administer = username === 'Owner' && role === 'admin', key = null, keys, usage = {} } = {}) {
  return { user: { username, role, enabled: true, can_administer, daily_tokens: 1000000000, requests_per_minute: 5 }, key, ...(keys === undefined ? {} : {keys}), limits: { daily_tokens: 1000000000, requests_per_minute: 5 },
    usage: { input_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, reserved_tokens_today: 0, remaining_tokens_today: 1000000000,
      used_this_hour: 0, used_today: 0, used_this_week: 0, accounting: accounting(), ...usage },
    service: { model: 'gpt-6.1-sol', models: [{ id: 'gpt-6.1-sol' }], generation_available: true } };
}
function metadata(secret, created = '2026-11-21T00:00:00Z') {
  return { prefix: secret.slice(0, 12), created_at: created, expires_at: '2026-12-21T00:00:00Z' };
}
function fixture(initial = account(), { lazyModule = false, directoryPicker } = {}) {
  let now = Date.parse('2026-11-21T12:00:00Z');
  let nextTimer = 1;
  let snapshot = initial;
  let postKey = token('A');
  let handler;
  const timers = new Map(), nodes = new Map(), windowEvents = new Map(), documentEvents = new Map();
  const calls = [], copied = [], redirects = [], playground = { models: [], clears: 0, resultsCleared: 0, disposed: 0 };
  let document;
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.events = new Map(); this.attributes = new Map(); this.dataset = {};
      this.value = ''; this.textContent = ''; this.hidden = false; this.disabled = false; this.open = false; this._classes = new Set();
      this.style = {};
      this.classList = { add: (...names) => names.forEach(n => this._classes.add(n)), remove: (...names) => names.forEach(n => this._classes.delete(n)),
        contains: name => this._classes.has(name), toggle: (name, force) => { const add = force === undefined ? !this._classes.has(name) : force; if (add) this._classes.add(name); else this._classes.delete(name); return add; } };
    }
    set className(value) { this._classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return [...this._classes].join(' '); }
    get options() { return this.children.filter(node => node.tagName === 'OPTION'); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    append(...items) { for (const item of items) item.fragment ? this.children.push(...item.children) : this.children.push(item); }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    addEventListener(name, callback) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(callback); }
    async emit(name, event = {}) { await Promise.all((this.events.get(name) || []).map(callback => callback({ preventDefault() {}, ...event, currentTarget: this }))); }
    focus() { document.activeElement = this; for (const cb of this.events.get('focus') || []) cb({ currentTarget: this }); }
    querySelector(selector) {
      if (selector === 'span') return this.span || (this.span = new Element('span'));
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const descendants = this.children.flatMap(node => node instanceof Element ? [node, ...node.querySelectorAll('*')] : []);
      if (selector === '*') return descendants;
      if (selector.startsWith('.')) return descendants.filter(node => node.classList.contains(selector.slice(1)));
      if (selector === 'input[type="password"]') return [...nodes.values()].filter(node => node.type === 'password');
      return [];
    }
    showModal() { this.open = true; }
    close() { this.open = false; for (const callback of this.events.get('close') || []) callback({ currentTarget: this }); }
    reset() {}
    reportValidity() { return true; }
    scrollIntoView() {}
    remove() {}
    click() { return this.emit('click'); }
  }
  const byId = id => {
    if (!nodes.has(id)) { const node = new Element(id.endsWith('dialog') ? 'dialog' : id.endsWith('form') ? 'form' : 'div'); node.id = id; nodes.set(id, node); }
    return nodes.get(id);
  };
  const languages = Object.fromEntries(['curl', 'javascript', 'python'].map(language => {
    const button = new Element('button'); button.dataset.exampleLanguage = language; return [language, button];
  }));
  document = { hidden: false, activeElement: null, body: new Element('body'), head: new Element('head'), getElementById: byId, createElement: tag => new Element(tag),
    createDocumentFragment: () => Object.assign(new Element(), { fragment: true }), createTextNode: text => ({ textContent: text }),
    addEventListener(name, callback) { if (!documentEvents.has(name)) documentEvents.set(name, []); documentEvents.get(name).push(callback); },
    querySelector(selector) { return selector === 'dialog[open]' ? [...nodes.values()].find(node => node.open) || null : null; },
    querySelectorAll(selector) { return selector === 'input[type="password"]' ? [...nodes.values()].filter(node => node.type === 'password')
      : selector === '[data-example-language]' ? Object.values(languages) : []; } };
  document.body.classList.add('auth-pending');
  for (const id of ['current-password', 'new-password', 'confirm-password', 'user-password', 'admin-model-admin-key', 'admin-model-user-key']) byId(id).type = 'password';
  byId('user-filter').value = 'all';
  const location = { hash: '', replace: target => redirects.push(target) };
  const window = { location, KlyCodexConfig: config, ...(directoryPicker ? { showDirectoryPicker: directoryPicker } : {}), KlyPlayground: { init(options) { playground.options = options; return { setModels(models) { playground.models = models.filter(model => ['gpt-6.1-sol', 'gpt-6-astra', 'gpt-6.2-sol', 'gpt-6.2-astra'].includes(model.id)); }, setSelectedModel(model) { playground.selectedModel = model; }, clearKey() { playground.clears++; }, clear() { playground.resultsCleared++; }, dispose() { playground.disposed++; } }; } },
    history: { pushState(_a, _b, hash) { location.hash = hash; }, replaceState(_a, _b, hash) { location.hash = hash; } },
    addEventListener(name, callback) { if (!windowEvents.has(name)) windowEvents.set(name, []); windowEvents.get(name).push(callback); }, scrollTo() {}, confirm: () => true };
  const playgroundModule = window.KlyPlayground;
  if (lazyModule) { window.KlyPlayground = undefined; byId('playground-view').dataset.module = '/assets/playground.js'; }
  const schedule = (callback, delay, interval = false) => { const id = nextTimer++; timers.set(id, { callback, due: now + delay, delay, interval }); return id; };
  const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => structuredClone(body) });
  const fetch = async (url, options) => {
    calls.push({ url, method: options.method, signal: options.signal, body: options.body });
    const custom = handler && await handler(url, options);
    if (custom) return custom;
    if (url === 'https://klyapi-large-requests.onrender.com/healthz') return response({ ok: true });
    if (url === '/api/account') return response(snapshot);
    if (url === '/api/keys' && options.method === 'POST') {
      const created = {...metadata(postKey), ...(Array.isArray(snapshot.keys) ? {id:'key_created',name:JSON.parse(options.body).name} : {})};
      snapshot = { ...snapshot, key: created, ...(Array.isArray(snapshot.keys) ? {keys:[...snapshot.keys,created]} : {}) };
      return response({ ...snapshot, api_key: postKey }, 201);
    }
    if (url === '/api/keys' && options.method === 'GET') return response(snapshot);
    if (url === '/api/keys' && options.method === 'DELETE') {
      const {id} = JSON.parse(options.body);
      const keys = (snapshot.keys || []).filter(key=>key.id!==id);
      snapshot = {...snapshot,keys,key:keys[0]||null};
      return response(null,204);
    }
    if (url === '/api/keys' && options.method === 'PATCH') {
      const {id,name} = JSON.parse(options.body);
      const keys = snapshot.keys.map(key=>key.id===id?{...key,name}:key);
      snapshot = {...snapshot,keys,key:keys[0]||null};
      return response(snapshot);
    }
    if (url === '/api/users') return response({ users: [snapshot.user] });
    throw new Error(`Unexpected fetch ${options.method} ${url}`);
  };
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  vm.runInNewContext(source, { window, document, navigator: { clipboard: { writeText: async value => { copied.push(value); } } }, fetch,
    AbortController, Date: ClockDate, Intl, Blob, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    setTimeout: (cb, ms) => schedule(cb, ms), clearTimeout: id => timers.delete(id), setInterval: (cb, ms) => schedule(cb, ms, true), clearInterval: id => timers.delete(id),
    requestAnimationFrame: cb => cb(), console }, { filename: 'assets/key.js' });
  const flush = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
  const event = async (events, name, detail) => { await Promise.all((events.get(name) || []).map(cb => cb({ preventDefault() {}, ...detail }))); await flush(); };
  return { byId, calls, copied, redirects, playground, response, flush, document, window, languages,
    async createKey(name='Test') { await byId('create-key').emit('click'); byId('project-key-name').value=name; await byId('project-key-form').emit('submit'); await flush(); },
    async loadModule() { window.KlyPlayground = playgroundModule; document.head.children.at(-1).onload(); await flush(); },
    setSnapshot(value) { snapshot = value; }, setPostKey(value) { postKey = value; }, setHandler(value) { handler = value; },
    click: async id => { await byId(id).emit('click'); await flush(); },
    windowEvent: (name, detail = {}) => event(windowEvents, name, detail),
    documentEvent: (name, detail = {}) => event(documentEvents, name, detail),
    async advance(ms) { now += ms; const ready = [...timers].filter(([, timer]) => timer.due <= now); for (const [id, timer] of ready) { if (!timers.has(id)) continue; if (timer.interval) timer.due = now + timer.delay; else timers.delete(id); timer.callback(); } await flush(); },
    timerCount: () => timers.size };
}


const model = (overrides = {}) => ({ id: 'gpt-6.1-sol', name: '6.1 Sol', base_url: 'https://provider.example/v1', upstream_model: 'gpt-6.1-sol', auth_mode: 'authorization', admin_configured: true, user_configured: false, builtin: true, enabled: true, ...overrides });
const textTree = node => [node.textContent, ...(node.children || []).map(textTree)].join(' ');
async function ready(initial = account(), models = [model()]) {
  const f = fixture(initial);
  let entries = models;
  f.setHandler((url, options) => {
    if (url === '/api/model-access') return f.response({ models: entries.map(item => ({ id: item.id, name: item.name, enabled: item.enabled, configured: item.user_configured })) });
    if (url === '/api/admin-models') {
      if (options.method === 'POST') entries = [...entries, model({ ...JSON.parse(options.body), builtin: false })];
      if (options.method === 'DELETE') entries = entries.filter(item => item.id !== JSON.parse(options.body).id);
      return f.response({ models: entries });
    }
  });
  await f.flush(); await f.click('nav-models');
  return f;
}
function fill(f, overrides = {}) {
  const values = { id: 'custom-v1', name: 'Custom model', 'base-url': 'https://custom.example/v1', upstream: 'upstream-v1', 'auth-mode': 'authorization', 'context-window': '128000', reasoning: 'low, medium, high', ...overrides };
  for (const [field, value] of Object.entries(values)) f.byId('admin-model-' + field).value = value;
}
function editButton(f) { return f.byId('admin-model-list').children[0].children[2].children[0]; }
function deleteButton(f) { return f.byId('admin-model-list').children[0].children[2].children[1]; }
const mutations = f => f.calls.filter(call => call.url === '/api/admin-models' && call.method !== 'GET');

test('a member cannot load or open model management', async () => {
  const f = await ready(account({ username: 'Member', role: 'user' }));
  assert.equal(f.byId('admin-models-panel').hidden, true);
  await f.click('add-admin-model'); await f.click('refresh-admin-models');
  fill(f, { 'admin-key': 'private' }); await f.byId('admin-model-form').emit('submit');
  assert.equal(f.byId('admin-model-admin-key').value, '');
  assert.equal(f.calls.some(call => call.url === '/api/admin-models'), false);
});

test('an admin role without the explicit owner capability cannot manage models or accounts', async () => {
  for (const capability of [false, undefined, 'true', 1]) {
    const snapshot = account({ username: 'OtherAdmin', role: 'admin', can_administer: capability });
    if (capability === undefined) delete snapshot.user.can_administer;
    const f = await ready(snapshot);
    assert.equal(f.byId('admin-models-panel').hidden, true);
    assert.equal(f.byId('nav-users').hidden, true);
    await f.click('add-admin-model'); await f.click('refresh-admin-models'); await f.click('add-user');
    fill(f, { 'admin-key': 'private', 'user-key': 'private-user' }); await f.byId('admin-model-form').emit('submit');
    assert.equal(f.byId('admin-model-admin-key').value, '');
    assert.equal(f.byId('admin-model-user-key').value, '');
    assert.equal(f.byId('user-dialog').open, false);
    assert.equal(f.calls.some(call => ['/api/admin-models', '/api/model-access', '/api/users'].includes(call.url)), false);
  }
});

test('management metadata renders as text and excludes unexpected provider secrets', async () => {
  const f = await ready(account(), [model({ name: '<img src=x onerror=alert(1)>', admin_api_key: 'must-never-render', user_api_key: 'must-never-render-2' })]);
  const displayed = textTree(f.byId('admin-model-list'));
  assert.ok(displayed.includes('<img src=x onerror=alert(1)>'));
  assert.equal(displayed.includes('must-never-render'), false);
  await editButton(f).emit('click');
  assert.equal(f.byId('admin-model-admin-key').value, '');
  assert.equal(f.byId('admin-model-user-key').value, '');
});

test('add model sends separate role keys and clears passwords before awaiting request', async () => {
  const f = await ready(); await f.click('add-admin-model');
  fill(f, { 'admin-key': 'owner-only-secret', 'user-key': 'user-only-secret' });
  const pending = deferred(); let posted;
  f.setHandler((url, options) => {
    if (url === '/api/admin-models' && options.method === 'POST') { posted = JSON.parse(options.body); return pending.promise; }
    if (url === '/api/model-access') return f.response({ models: [] });
  });
  const submitted = f.byId('admin-model-form').emit('submit'); await f.flush();
  assert.equal(posted.id, 'custom-v1'); assert.equal(posted.admin_api_key, 'owner-only-secret'); assert.equal(posted.user_api_key, 'user-only-secret');
  assert.equal(f.byId('admin-model-admin-key').value, ''); assert.equal(f.byId('admin-model-user-key').value, '');
  assert.equal(f.byId('save-admin-model').disabled, true);
  pending.resolve(f.response({ models: [model(), model({ id: 'custom-v1', builtin: false })] }, 201)); await submitted; await f.flush();
  assert.equal(f.byId('admin-model-form').hidden, true);
});

test('builtin edit preserves blank keys and absent optional metadata', async () => {
  const f = await ready(); await editButton(f).emit('click');
  f.byId('admin-model-name').value = 'Renamed';
  await f.byId('admin-model-form').emit('submit'); await f.flush();
  const body = JSON.parse(mutations(f).at(-1).body);
  assert.equal(body.id, 'gpt-6.1-sol'); assert.equal(body.name, 'Renamed');
  for (const key of ['admin_api_key', 'user_api_key', 'context_window', 'image_input', 'reasoning_efforts', 'clear_admin_key', 'clear_user_key']) assert.equal(Object.hasOwn(body, key), false, key);
});

test('explicit clear and changed optional metadata are sent on edit', async () => {
  const f = await ready(); await editButton(f).emit('click');
  f.byId('admin-model-clear-admin-key').checked = true;
  f.byId('admin-model-context-window').value = '256000';
  f.byId('admin-model-reasoning').value = 'high, xhigh';
  f.byId('admin-model-image-input').checked = true;
  await f.byId('admin-model-form').emit('submit'); await f.flush();
  const body = JSON.parse(mutations(f).at(-1).body);
  assert.equal(body.clear_admin_key, true); assert.equal(body.context_window, 256000);
  assert.deepEqual(body.reasoning_efforts, ['high', 'xhigh']); assert.equal(body.image_input, true);
});

test('invalid ids and conflicting clear flags prevent a write and preserve keys for correction', async () => {
  const f = await ready(); await f.click('add-admin-model');
  fill(f, { id: '__proto__', 'admin-key': 'secret', 'user-key': 'user-secret' });
  await f.byId('admin-model-form').emit('submit'); assert.equal(mutations(f).length, 0); assert.equal(f.byId('admin-model-admin-key').value, 'secret');
  assert.equal(f.byId('admin-model-user-key').value, 'user-secret');
  fill(f, { 'admin-key': 'secret' }); f.byId('admin-model-clear-admin-key').checked = true;
  await f.byId('admin-model-form').emit('submit'); assert.equal(mutations(f).length, 0);
  assert.equal(f.byId('admin-model-admin-key').value, 'secret'); assert.equal(f.byId('admin-model-form-message').hidden, false);
  assert.equal(f.byId('admin-model-user-key').value, 'user-secret');
  f.byId('admin-model-clear-admin-key').checked = false;
  await f.byId('admin-model-form').emit('submit'); await f.flush();
  assert.equal(mutations(f).length, 1);
  assert.equal(f.byId('admin-model-admin-key').value, ''); assert.equal(f.byId('admin-model-user-key').value, '');
});

test('losing owner capability with the same username and role clears secrets and rejects stale model metadata', async () => {
  const f = await ready(); await f.click('add-admin-model');
  fill(f, { 'admin-key': 'owner-secret', 'user-key': 'user-secret' });
  const pending = deferred();
  f.setHandler((url) => url === '/api/admin-models' ? pending.promise : url === '/api/model-access' ? f.response({ models: [] }) : undefined);
  const loading = f.click('refresh-admin-models'); await f.flush();
  f.setSnapshot(account({ can_administer: false })); await f.click('refresh-usage');
  assert.equal(f.byId('sidebar-user').textContent, 'Owner');
  assert.equal(f.byId('nav-users').hidden, true);
  assert.equal(f.byId('admin-models-panel').hidden, true);
  assert.equal(f.byId('admin-model-form').hidden, true);
  assert.equal(f.byId('admin-model-admin-key').value, ''); assert.equal(f.byId('admin-model-user-key').value, '');
  const requests = f.calls.length;
  pending.resolve(f.response({ models: [model({ name: 'stale-owner-model' })] })); await loading;
  assert.equal(textTree(f.byId('admin-model-list')).includes('stale-owner-model'), false);
  await f.click('add-admin-model'); await f.click('refresh-admin-models');
  assert.equal(f.calls.length, requests);
  assert.equal(mutations(f).length, 0);
});

test('builtin deletion requires confirmation and sends only its id', async () => {
  const f = await ready(); let confirmation;
  f.window.confirm = text => { confirmation = text; return false; }; await deleteButton(f).emit('click');
  assert.ok(confirmation.includes('6.1 Sol')); assert.equal(mutations(f).length, 0);
  f.window.confirm = () => true; await deleteButton(f).emit('click'); await f.flush();
  assert.equal(mutations(f)[0].method, 'DELETE'); assert.deepEqual(JSON.parse(mutations(f)[0].body), { id: 'gpt-6.1-sol' });
  assert.equal(f.byId('admin-model-list').children[0].className, 'admin-model-empty');
});

test('cancel, navigation and pagehide clear secret fields', async () => {
  const f = await ready();
  for (const action of [() => f.click('cancel-admin-model'), () => f.click('nav-overview'), () => f.windowEvent('pagehide')]) {
    await f.click('nav-models'); await f.click('add-admin-model'); fill(f, { 'admin-key': 'owner-secret', 'user-key': 'user-secret' }); await action();
    assert.equal(f.byId('admin-model-admin-key').value, ''); assert.equal(f.byId('admin-model-user-key').value, ''); assert.equal(f.byId('admin-model-form').hidden, true);
  }
});

test('leaving Models discards an outstanding metadata response', async () => {
  const f = await ready(); const pending = deferred();
  f.setHandler((url, options) => url === '/api/admin-models' ? pending.promise : url === '/api/model-access' ? f.response({ models: [] }) : undefined);
  const loading = f.click('refresh-admin-models'); await f.flush(); await f.click('nav-overview');
  pending.resolve(f.response({ models: [model({ name: 'stale-model' })] })); await loading;
  assert.equal(f.byId('admin-models-panel').hidden, true); assert.equal(textTree(f.byId('admin-model-list')).includes('stale-model'), false);
});
