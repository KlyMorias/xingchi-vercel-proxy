const test = require("node:test");
const assert = require("node:assert/strict");
const { createStateBackup, CREATE_BACKUP_TABLE_SQL, RETAINED_SNAPSHOTS } = require("../lib/state-backup");
const { createStateStore } = require("../lib/state-store");

const env = { STATE_BACKUP_SOURCE_ID: "a".repeat(32), STATE_BACKUP_ENCRYPTION_KEY: "b".repeat(64) };
const originalEnv = { ...process.env };
test.beforeEach(() => { process.env.DATABASE_URL = "postgresql://test.invalid/test"; });
test.afterEach(() => { process.env = { ...originalEnv }; });

function state(counter = 0, commitId = "1".repeat(32)) {
  return { version: 1, commit_id: commitId, users: { private: { password_hash: "private-password-hash" } },
    sessions: {}, keys: {}, usage: { counter }, reservations: {}, login_attempts: {} };
}

function memoryBackup() {
  const records = new Map();
  let fail = false;
  return {
    records, setFail(value) { fail = value; },
    async query(sql, params, options) {
      assert.ok(options.fetchOptions.signal instanceof AbortSignal);
      if (fail) throw new Error("postgresql://must-not-leak:password@private.invalid/database");
      if (sql.startsWith("WITH saved")) {
        const [source, version, commitId, envelope] = params;
        const id = `${source}:${version}`;
        const existing = records.get(id);
        if (existing && existing.commit_id !== commitId) return [];
        if (!existing) records.set(id, { source, version, commit_id: commitId, envelope });
        return [{ version }];
      }
      if (sql.startsWith("WITH trimmed")) {
        assert.match(sql, /WHERE source_id = \$1 ORDER BY version DESC LIMIT 100/);
        const ordered = [...records.values()].filter(value => value.source === params[0])
          .sort((a, b) => BigInt(a.version) > BigInt(b.version) ? -1 : 1);
        const removed = ordered.slice(RETAINED_SNAPSHOTS);
        for (const value of removed) records.delete(`${params[0]}:${value.version}`);
        return [{ removed: String(removed.length) }];
      }
      assert.match(sql, /ORDER BY (?:klyapi_state_backups\.)?version DESC LIMIT 1$/);
      // PostgreSQL resolves an unqualified ORDER BY to the selected text
      // alias. Only the qualified underlying BIGINT column orders 10 above 9.
      const numeric = sql.includes("ORDER BY klyapi_state_backups.version DESC");
      const latest = [...records.values()].filter(value => value.source === params[0])
        .sort((a, b) => numeric ? (BigInt(a.version) > BigInt(b.version) ? -1 : 1) : b.version.localeCompare(a.version))[0];
      return latest ? [{ ...latest }] : [];
    },
  };
}

test("encrypted compressed backups restore the exact state without credential text in the envelope", async () => {
  const database = memoryBackup();
  const service = createStateBackup(database.query, { env });
  const text = JSON.stringify(state());
  const entry = service.prepare(text, "9007199254740993");
  assert.equal(entry.version, "9007199254740993");
  assert.doesNotMatch(entry.envelope, /private-password-hash/);
  assert.notEqual(entry.envelope, service.prepare(text, entry.version).envelope);
  await service.replicate(entry);
  const restored = await service.restoreLatest();
  assert.equal(restored.text, text);
  assert.equal(restored.version, entry.version);
  assert.deepEqual(restored.state, state());
  assert.match(CREATE_BACKUP_TABLE_SQL, /PRIMARY KEY \(source_id, version\)/);
});

test("authentication rejects tampered data, revision metadata, wrong keys, and wrong sources", () => {
  const service = createStateBackup(async () => [], { env });
  const entry = service.prepare(JSON.stringify(state()), "5");
  for (const field of ["source_id", "version", "commit_id", "original_bytes", "nonce", "tag", "data"]) {
    const value = JSON.parse(entry.envelope);
    if (field === "original_bytes") value[field]++;
    else value[field] = field === "version" ? "6" : value[field].replace(/./, value[field][0] === "a" ? "b" : "a");
    assert.throws(() => service.decode(JSON.stringify(value)), { code: "backup_integrity" });
  }
  assert.throws(() => service.decode(entry.envelope, { version: "6" }), { code: "backup_integrity" });
  const wrongKey = createStateBackup(async () => [], { env: { ...env, STATE_BACKUP_ENCRYPTION_KEY: "c".repeat(64) } });
  assert.throws(() => wrongKey.decode(entry.envelope), { code: "backup_integrity" });
  assert.throws(() => service.prepare(JSON.stringify(state()), "0"), { code: "backup_invalid_state" });
  assert.throws(() => service.prepare(JSON.stringify(state()), "9223372036854775808"), { code: "backup_invalid_state" });
});

test("out-of-order writers and retries preserve latest numeric revision and bounded history", async () => {
  const database = memoryBackup();
  const service = createStateBackup(database.query, { env });
  const entries = Array.from({ length: 105 }, (_, i) => service.prepare(JSON.stringify(state(i)), String(i + 1)));
  await service.replicate(entries[104]);
  for (let i = 103; i >= 0; i--) await service.replicate(entries[i]);
  await service.replicate(entries[104]);
  await service.replicate(entries[0]);
  assert.equal(database.records.size, RETAINED_SNAPSHOTS, "a delayed old insert must be visible to a separate prune");
  assert.equal(database.records.size, RETAINED_SNAPSHOTS);
  const restored = await service.restoreLatest();
  assert.equal(restored.version, "105");
  assert.equal(restored.state.usage.counter, 104);
  const collision = service.prepare(JSON.stringify(state(999, "2".repeat(32))), "105");
  await assert.rejects(service.replicate(collision), { code: "backup_integrity" });
  assert.equal((await service.restoreLatest()).state.usage.counter, 104);
});

test("pruning failure keeps the outbox pending until a successful idempotent retry", async () => {
  const client = primary();
  const database = memoryBackup();
  let failPrune = true;
  const backup = createStateBackup(async (...args) => {
    if (failPrune && args[0].startsWith("WITH trimmed")) throw new Error("private prune diagnostic");
    return database.query(...args);
  }, { env });
  const storage = createStateStore(client, { backup, warn: () => {} });
  let callbacks = 0;
  assert.equal(await storage.mutateState(draft => { callbacks++; return ++draft.usage.counter; }), 1);
  assert.equal(database.records.size, 1, "the snapshot is committed even when pruning fails");
  assert.equal(client.queue.size, 1, "acknowledgement waits for successful pruning");
  failPrune = false;
  await storage.flushBackups();
  assert.equal(client.queue.size, 0);
  assert.equal(database.records.size, 1);
  assert.equal(callbacks, 1);
});

test("query failures and stalled connections are bounded and never expose driver secrets", async () => {
  const database = memoryBackup();
  const service = createStateBackup(database.query, { env });
  database.setFail(true);
  await assert.rejects(service.replicate(service.prepare(JSON.stringify(state()), "1")), error => {
    assert.equal(error.code, "backup_unavailable");
    assert.equal(error.message, "State backup unavailable");
    return true;
  });
  const stalled = createStateBackup(() => new Promise(() => {}), { env, timeoutMs: 10 });
  await assert.rejects(stalled.restoreLatest(), { code: "backup_unavailable" });
  const unconfigured = createStateBackup();
  assert.equal(unconfigured.isConfigured(), false);
  assert.throws(() => unconfigured.prepare(JSON.stringify(state()), "1"), { code: "backup_unconfigured" });
});

function primary() {
  let current = JSON.stringify(state());
  let version = 1;
  const queue = new Map();
  return {
    requiresMigration: true, writes: 0, queue, loseResponse: false, pendingLimits: [],
    async get() { return { statusCode: 200, blob: { etag: String(version), size: Buffer.byteLength(current) },
      stream: new Response(current).body }; },
    async put(_path, text, options) {
      this.writes++;
      assert.equal(options.ifMatch, String(version));
      assert.equal(options.backup.version, String(version + 1));
      assert.equal(options.backup.commit_id, JSON.parse(text).commit_id);
      current = text; version++;
      queue.set(String(version), { ...options.backup });
      if (this.loseResponse) throw new TypeError("fetch failed");
      return { etag: String(version) };
    },
    async pendingBackups({ limit }) {
      this.pendingLimits.push(limit);
      return [...queue.values()].slice(0, limit);
    },
    async acknowledgeBackup(revision) { queue.delete(revision); },
    state() { return JSON.parse(current); },
  };
}

test("reading an empty backup outbox uses one pending query and reports synced", async () => {
  const client = primary();
  const database = memoryBackup();
  const backup = createStateBackup(database.query, { env });
  const storage = createStateStore(client, { backup, warn: () => {} });
  await storage.readState();
  assert.deepEqual(client.pendingLimits, [4]);
  assert.equal(storage.backupStatus().status, "synced");
  assert.equal(client.writes, 0);
  assert.equal(database.records.size, 0);
});

test("nonempty backup drains recheck the remaining backlog and repair it on the next read", async () => {
  const client = primary();
  const database = memoryBackup();
  const backup = createStateBackup(database.query, { env });
  for (let revision = 2; revision <= 6; revision++) {
    const entry = backup.prepare(JSON.stringify(state(revision)), String(revision));
    client.queue.set(entry.version, entry);
  }
  const storage = createStateStore(client, { backup, warn: () => {} });
  await storage.readState();
  assert.deepEqual(client.pendingLimits, [4, 1]);
  assert.equal(client.queue.size, 1);
  assert.equal(database.records.size, 4);
  assert.equal(storage.backupStatus().status, "pending");
  await storage.readState();
  assert.deepEqual(client.pendingLimits, [4, 1, 4, 1]);
  assert.equal(client.queue.size, 0);
  assert.equal(database.records.size, 5);
  assert.equal(storage.backupStatus().status, "synced");
  assert.equal(client.writes, 0);
});

test("every committed mutation enters the primary outbox and independent mirror before acknowledgement", async () => {
  const client = primary();
  const database = memoryBackup();
  const backup = createStateBackup(database.query, { env });
  const storage = createStateStore(client, { backup, warn: () => {} });
  assert.equal(await storage.mutateState(draft => ++draft.usage.counter), 1);
  assert.equal(client.queue.size, 0);
  assert.equal(database.records.size, 1);
  assert.deepEqual((await backup.restoreLatest()).state, client.state());
  assert.equal(storage.backupStatus().status, "synced");
});

test("backup outage preserves committed success and durable pending revision; later read repairs it without callback replay", async () => {
  const client = primary();
  const database = memoryBackup();
  const backup = createStateBackup(database.query, { env });
  const warnings = [];
  const storage = createStateStore(client, { backup, warn: value => warnings.push(value) });
  database.setFail(true);
  let callbacks = 0;
  assert.equal(await storage.mutateState(draft => { callbacks++; return ++draft.usage.counter; }), 1);
  assert.equal(callbacks, 1);
  assert.equal(client.writes, 1);
  assert.equal(client.queue.size, 1);
  assert.equal(storage.backupStatus().status, "pending");
  assert.ok(warnings.every(value => JSON.stringify(value) === '{"scope":"backup","reason":"pending"}'));
  database.setFail(false);
  await storage.readState();
  assert.equal(client.queue.size, 0);
  assert.equal((await backup.restoreLatest()).state.usage.counter, 1);
  assert.equal(callbacks, 1);
});

test("ambiguous committed writes also mirror the confirmed exact revision without replay", async () => {
  const client = primary();
  client.loseResponse = true;
  const database = memoryBackup();
  const backup = createStateBackup(database.query, { env });
  const storage = createStateStore(client, { backup, warn: () => {} });
  let callbacks = 0;
  assert.equal(await storage.mutateState(draft => { callbacks++; return ++draft.usage.counter; }), 1);
  assert.equal(callbacks, 1);
  assert.equal(client.queue.size, 0);
  assert.equal((await backup.restoreLatest()).state.usage.counter, 1);
});

test("invalid backup configuration prevents unbacked mutations before the primary write", async () => {
  const client = primary();
  const backup = createStateBackup();
  const storage = createStateStore(client, { backup, warn: () => {} });
  await assert.rejects(storage.mutateState(draft => ++draft.usage.counter), { code: "write_unavailable" });
  assert.equal(client.writes, 0);
  assert.equal(client.state().usage.counter, 0);
});
