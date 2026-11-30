const test = require("node:test");
const assert = require("node:assert/strict");
const { createKeyStore } = require("../lib/key-store.js");
const { createStateStore } = require("../lib/state-store.js");
const { publicUser } = require("../lib/auth.js");

function fixture() {
  let state = { version: 1, users: {
    owner: { id: "user-owner", username: "owner", role: "user", enabled: true, tokens_unlimited: true, requests_per_minute: 10 },
    finite: { id: "user-finite", username: "finite", role: "user", enabled: true, requests_per_minute: 10 },
  }, sessions: {}, keys: {}, usage: {}, reservations: {}, login_attempts: {} };
  let version = 0;
  const client = {
    async get(_path, options) {
      assert.equal(options.access, "private");
      const snapshot = JSON.stringify(state);
      return { statusCode: 200, blob: { etag: `v${version}`, size: Buffer.byteLength(snapshot) },
        stream: new Response(snapshot).body };
    },
    async put(_path, text, options) {
      assert.equal(options.ifMatch, `v${version}`);
      state = JSON.parse(text);
      version++;
      return { etag: `v${version}` };
    },
  };
  const storage = createStateStore(client, { attempts: 30, pause: async () => {} });
  const store = createKeyStore(storage, { now: () => 1_800_000_000 });
  return { store, state: () => state };
}

test.beforeEach(() => { process.env.BLOB_STORE_ID = "store_unlimited_test"; });

test("explicit tokens_unlimited accounts bypass daily tokens but keep accounting", async () => {
  const f = fixture();
  const { api_key } = await f.store.createKey("user-owner");
  const admitted = await f.store.reserve(api_key, { estimatedTokens: 2_000_000_000 });
  assert.equal(admitted.ok, true);
  await f.store.settle(admitted.reservation, { input_tokens: 1_500_000_000, output_tokens: 500_000_001 });

  const info = await f.store.getAccountInfo("user-owner");
  assert.equal(info.limits.daily_tokens, null);
  assert.equal(info.limits.tokens_unlimited, true);
  assert.equal(info.usage.remaining_tokens_today, null);
  assert.equal(info.usage.total_tokens_today, 2_000_000_001);
  assert.equal(publicUser(f.state().users.owner).tokens_unlimited, true);
  assert.equal(publicUser(f.state().users.owner).daily_tokens, null);
});

test("unlimited token status does not bypass the per-minute request limit", async () => {
  const f = fixture();
  f.state().users.owner.requests_per_minute = 1;
  const { api_key } = await f.store.createKey("user-owner");
  assert.equal((await f.store.reserve(api_key, { estimatedTokens: 2_000_000_000 })).ok, true);
  const denied = await f.store.reserve(api_key, { estimatedTokens: 2_000_000_000 });
  assert.equal(denied.code, "rate_limited");
});

test("accounts without the explicit flag keep the finite daily token limit", async () => {
  const f = fixture();
  const { api_key } = await f.store.createKey("user-finite");
  const denied = await f.store.reserve(api_key, { estimatedTokens: 1_000_000_001 });
  assert.equal(denied.code, "daily_token_limit_exceeded");
  const user = publicUser(f.state().users.finite);
  assert.equal(user.daily_tokens, 1_000_000_000);
  assert.equal(user.tokens_unlimited, undefined);
});
