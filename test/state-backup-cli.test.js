const test = require("node:test");
const assert = require("node:assert/strict");
const { main } = require("../scripts/state-backup.cjs");
const { createStateBackup } = require("../lib/state-backup");

const env = { STATE_BACKUP_SOURCE_ID: "a".repeat(32), STATE_BACKUP_ENCRYPTION_KEY: "b".repeat(64),
  DATABASE_URL: "postgresql://empty.invalid/test", BACKUP_DATABASE_URL: "postgresql://backup.invalid/test",
  KEY_HASH_SECRET: "keep-the-existing-key-hash-secret-for-recovery" };
const text = JSON.stringify({ version: 1, commit_id: "1".repeat(32), users: { account: { password_hash: "must-not-print" } },
  sessions: {}, keys: { digest: { user_id: "private-id" } }, usage: {}, reservations: {}, login_attempts: {} });

function fixture() {
  let entry;
  const backup = createStateBackup(async () => [entry], { env });
  entry = backup.prepare(text, "9007199254740993");
  return { backup, entry };
}

test("CLI verify reports only numeric revision and counts", async () => {
  const { backup } = fixture();
  const result = await main(["verify"], { backup, env });
  assert.deepEqual(result, { ok: true, action: "verified", version: "9007199254740993", users: 1,
    sessions: 0, keys: 1, usage_records: 0, reservations: 0 });
  assert.doesNotMatch(JSON.stringify(result), /must-not-print|private-id|digest|account/);
});

test("CLI exports an encrypted new file and never overwrites an existing recovery envelope", async () => {
  const { backup, entry } = fixture();
  const written = [];
  const io = { async writeFile(...args) { written.push(args); } };
  const result = await main(["export", "work/recovery.encrypted.json"], { backup, env, io });
  assert.equal(result.action, "exported_encrypted");
  assert.equal(written[0][1], entry.envelope + "\n");
  assert.equal(written[0][2].flag, "wx");
  assert.equal(written[0][2].mode, 0o600);
  assert.doesNotMatch(written[0][1], /must-not-print|private-id/);
  await assert.rejects(main(["export", "existing.json"], { backup, env, io: {
    async writeFile() { throw Object.assign(new Error("exists"), { code: "EEXIST" }); },
  } }), { code: "EEXIST" });
});

test("CLI requires the explicit empty restore flag and configured login-rate-limit secret before touching target", async () => {
  const { backup } = fixture();
  let calls = 0;
  const query = async () => { calls++; return []; };
  for (const args of [["restore"], ["restore", "--overwrite"], ["restore", "--restore-empty", "bad"]]) {
    await assert.rejects(main(args, { backup, env, query }), { code: "backup_usage" });
  }
  await assert.rejects(main(["restore", "--restore-empty"], { backup, env: { ...env, KEY_HASH_SECRET: "" }, query }),
    { code: "backup_restore_configuration" });
  await assert.rejects(main(["restore", "--restore-empty"], { backup,
    env: { ...env, DATABASE_URL: env.BACKUP_DATABASE_URL }, query }), { code: "backup_restore_configuration" });
  assert.equal(calls, 0);
});

test("CLI restores exact state and original revision with atomic outbox, then refuses the populated target", async () => {
  const { backup, entry } = fixture();
  let row;
  let queued;
  const query = async (sql, params) => {
    if (sql.startsWith("CREATE TABLE")) return [];
    if (sql.startsWith("WITH restored")) {
      assert.match(sql, /NOT EXISTS \(SELECT 1 FROM public.klyapi_state\)/);
      assert.match(sql, /NOT EXISTS \(SELECT 1 FROM public.klyapi_backup_outbox\)/);
      assert.match(sql, /INSERT INTO public.klyapi_backup_outbox/);
      if (row || queued) return [];
      row = { payload: params[1], version: params[2] };
      queued = { version: params[2], commit_id: params[3], envelope: params[4] };
      return [{ version: row.version }];
    }
    assert.match(sql, /^SELECT payload, version::text AS version/);
    return [{ ...row }];
  };
  const result = await main(["restore", "--restore-empty"], { backup, env, query });
  assert.equal(result.action, "restored_empty_primary");
  assert.equal(row.payload, text);
  assert.equal(row.version, entry.version);
  assert.deepEqual(queued, entry);
  await assert.rejects(main(["restore", "--restore-empty"], { backup, env, query }), { code: "backup_restore_not_empty" });
  assert.equal(row.payload, text);
});

test("CLI authenticates exported envelopes before any restore SQL", async () => {
  const { backup, entry } = fixture();
  const value = JSON.parse(entry.envelope); value.version = "99";
  let queries = 0;
  const io = { async stat() { return { size: 400, isFile: () => true }; }, async readFile() { return JSON.stringify(value); } };
  await assert.rejects(main(["restore", "--restore-empty", "--file", "recovery.json"], { backup, env, io,
    query: async () => { queries++; return []; } }), { code: "backup_integrity" });
  assert.equal(queries, 0);
});

test("CLI rejects a stale exported revision or unavailable independent chain before any target SQL", async () => {
  const { backup, entry } = fixture();
  let queries = 0;
  const query = async () => { queries++; return []; };
  const io = { async stat() { return { size: entry.envelope.length, isFile: () => true }; },
    async readFile() { return entry.envelope; } };
  for (const latest of [
    { ...entry, version: String(BigInt(entry.version) + 1n) },
    new Error("private database diagnostic"),
  ]) {
    const service = { ...backup, async exportLatest() { if (latest instanceof Error) throw latest; return latest; } };
    await assert.rejects(main(["restore", "--restore-empty", "--file", "recovery.json"],
      { backup: service, env, io, query }), { code: latest instanceof Error
        ? "backup_source_verification_required" : "backup_stale_snapshot" });
  }
  assert.equal(queries, 0, "neither target DDL nor account insertion runs for an unverifiable rollback");
});

test("CLI accepts a current exported revision after verifying the independent source", async () => {
  const { backup, entry } = fixture();
  let verified = false;
  let row;
  const service = { ...backup, async exportLatest() { verified = true; return entry; } };
  const io = { async stat() { return { size: entry.envelope.length, isFile: () => true }; },
    async readFile() { return entry.envelope; } };
  const query = async (sql, params) => {
    assert.equal(verified, true, "chain verification happens before any target SQL");
    if (sql.startsWith("CREATE TABLE")) return [];
    if (sql.startsWith("WITH restored")) {
      row = { payload: params[1], version: params[2] };
      return [{ version: row.version }];
    }
    return [row];
  };
  const result = await main(["restore", "--restore-empty", "--file", "recovery.json"],
    { backup: service, env, io, query });
  assert.equal(result.action, "restored_empty_primary");
  assert.equal(row.payload, text);
  assert.equal(row.version, entry.version);
});
