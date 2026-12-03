const test = require('node:test');
const assert = require('node:assert/strict');
const statusPage = require('../assets/status-page');

test('public status rejects malformed and error-shaped payloads instead of showing the gateway as reachable', () => {
  for (const value of [null, [], {}, { error: 'temporarily unavailable', models: [] }, { name: 'Other', models: [] }]) {
    const result = statusPage.normalizePublicStatus(value);
    assert.equal(result.gateway, false);
    assert.deepEqual(result.models, []);
  }
  const good = statusPage.normalizePublicStatus({ name: 'KlyAPI', models: [{ id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol' }],
    image_generation_available: true, provider_status: 'configured' });
  assert.equal(good.gateway, true);
  assert.deepEqual(good.models, [{ id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol' }]);
  assert.equal(good.imageGeneration, true);
  assert.equal(good.imageEditing, false);
});

test('account health requires a complete private activity result and never turns failed requests into empty success', () => {
  assert.deepEqual(statusPage.classifyActivityResponse(401, { items: [], model_health: [], total: 0 }),
    { authenticated: false, activity: null });
  for (const [code, value] of [[503, { items: [], model_health: [], total: 0 }], [200, { error: 'failed' }], [200, { items: [], total: 0 }]]) {
    assert.deepEqual(statusPage.classifyActivityResponse(code, value), { authenticated: true, activity: null });
  }
  const empty = { items: [], model_health: [], total: 0 };
  assert.deepEqual(statusPage.classifyActivityResponse(200, empty),
    { authenticated: true, activity: { rows: [], health: [], total: 0 } });
});

test('health copy is available in English and Turkish with EN-first fallback', () => {
  assert.match(statusPage.translateFor('en', 'signIn'), /Sign in/);
  assert.match(statusPage.translateFor('tr', 'signIn'), /giriş yap/);
  assert.equal(statusPage.translateFor('tr', 'modelConfigured', { count: 2 }), '2 yapılandırıldı');
  assert.equal(statusPage.translateFor('unknown', 'gatewayUnavailable'), statusPage.translateFor('en', 'gatewayUnavailable'));
});
