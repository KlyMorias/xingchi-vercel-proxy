const crypto = require("node:crypto");
const { gzipSync, gunzipSync } = require("node:zlib");
const { neon } = require("@neondatabase/serverless");
const { validRegistry } = require("./model-registry");

const MAX_BYTES = 4_000_000;
const MAX_ENVELOPE_BYTES = 6_000_000;
const RETAINED_SNAPSHOTS = 100;
const FORMAT = "klyapi-state-backup-v1";
const ID = /^[a-f0-9]{32}$/;
const VERSION = /^[1-9]\d{0,18}$/;
const MAX_VERSION = 9223372036854775807n;

// Bootstrap explicitly in the independent backup database. No runtime DDL,
// automatic restore, or primary-database credential is needed by this store.
const CREATE_BACKUP_TABLE_SQL = `CREATE TABLE IF NOT EXISTS public.klyapi_state_backups (
  source_id TEXT NOT NULL CHECK (source_id ~ '^[a-f0-9]{32}$'),
  version BIGINT NOT NULL CHECK (version > 0),
  commit_id TEXT NOT NULL CHECK (commit_id ~ '^[a-f0-9]{32}$'),
  envelope TEXT NOT NULL CHECK (octet_length(envelope) <= 6000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, version)
)`;

// The primary revision, not arrival time, selects the latest backup. An old
// worker can neither replace newer data nor change an existing revision's
// commit marker. Retries of the same exact commit are idempotent.
const SAVE_SQL = `WITH saved AS (
  INSERT INTO public.klyapi_state_backups (source_id, version, commit_id, envelope)
  VALUES ($1, $2::bigint, $3, $4)
  ON CONFLICT (source_id, version) DO UPDATE
    SET envelope = klyapi_state_backups.envelope
    WHERE klyapi_state_backups.commit_id = EXCLUDED.commit_id
  RETURNING version
)
SELECT version::text AS version FROM saved`;

// A separate statement sees the now-committed insert. A sibling modifying CTE
// cannot see a newly inserted old revision and would leave it outside retention.
// Concurrent inserts each run this prune after their own commit; failures keep
// the primary outbox entry pending, so retry also repairs excess history.
const PRUNE_SQL = `WITH trimmed AS (
  DELETE FROM public.klyapi_state_backups
  WHERE source_id = $1 AND version NOT IN (
    SELECT version FROM public.klyapi_state_backups
    WHERE source_id = $1 ORDER BY version DESC LIMIT 100
  )
  RETURNING version
)
SELECT count(*)::text AS removed FROM trimmed`;

const LATEST_SQL = `SELECT version::text AS version, commit_id, envelope
FROM public.klyapi_state_backups WHERE source_id = $1
ORDER BY klyapi_state_backups.version DESC LIMIT 1`;

function failure(code = "backup_unavailable") {
  return Object.assign(new Error("State backup unavailable"), { code, statusCode: 503 });
}

function validVersion(value) {
  return typeof value === "string" && VERSION.test(value) && BigInt(value) <= MAX_VERSION;
}

function validState(text, commitId) {
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_BYTES) throw failure("backup_invalid_state");
  let state;
  try { state = JSON.parse(text); } catch { throw failure("backup_invalid_state"); }
  if (!state || state.version !== 1 || state.commit_id !== commitId || !ID.test(commitId || "")) {
    throw failure("backup_invalid_state");
  }
  for (const field of ["users", "sessions", "keys", "usage", "reservations", "login_attempts"]) {
    if (!state[field] || typeof state[field] !== "object" || Array.isArray(state[field])) throw failure("backup_invalid_state");
  }
  if (Object.hasOwn(state, "model_access") && (!state.model_access || typeof state.model_access !== "object"
    || Array.isArray(state.model_access) || Object.values(state.model_access).some(value => typeof value !== "boolean"))) {
    throw failure("backup_invalid_state");
  }
  if (Object.hasOwn(state, "model_registry") && !validRegistry(state.model_registry)) throw failure("backup_invalid_state");
  return state;
}

function headerFor(value) {
  return { format: FORMAT, source_id: value.source_id, version: value.version,
    commit_id: value.commit_id, original_bytes: value.original_bytes };
}

function base64(value, length) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw failure("backup_integrity");
  }
  const decoded = Buffer.from(value, "base64");
  if (length !== undefined && decoded.length !== length) throw failure("backup_integrity");
  return decoded;
}

function createStateBackup(query, { env = process.env, timeoutMs = 5000, randomBytes = crypto.randomBytes } = {}) {
  if (query !== undefined && typeof query !== "function") throw failure("backup_unconfigured");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw failure("backup_unconfigured");
  let runtimeQuery = query;

  function settings() {
    const sourceId = env.STATE_BACKUP_SOURCE_ID;
    const encodedKey = env.STATE_BACKUP_ENCRYPTION_KEY;
    if (!ID.test(sourceId || "") || !/^[a-f0-9]{64}$/.test(encodedKey || "")
      || (!runtimeQuery && !env.BACKUP_DATABASE_URL)) throw failure("backup_unconfigured");
    return { sourceId, key: Buffer.from(encodedKey, "hex") };
  }

  function decode(envelope, expected = {}) {
    try {
      const { sourceId, key } = settings();
      if (typeof envelope !== "string" || Buffer.byteLength(envelope) > MAX_ENVELOPE_BYTES) throw failure("backup_integrity");
      const value = JSON.parse(envelope);
      if (!value || value.format !== FORMAT || value.source_id !== sourceId || !validVersion(value.version)
        || !ID.test(value.commit_id || "") || !Number.isInteger(value.original_bytes)
        || value.original_bytes < 1 || value.original_bytes > MAX_BYTES
        || (expected.version !== undefined && value.version !== expected.version)
        || (expected.commit_id !== undefined && value.commit_id !== expected.commit_id)) throw failure("backup_integrity");
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, base64(value.nonce, 12));
      decipher.setAAD(Buffer.from(JSON.stringify(headerFor(value))));
      decipher.setAuthTag(base64(value.tag, 16));
      const compressed = Buffer.concat([decipher.update(base64(value.data)), decipher.final()]);
      const bytes = gunzipSync(compressed, { maxOutputLength: MAX_BYTES });
      if (bytes.length !== value.original_bytes) throw failure("backup_integrity");
      const text = bytes.toString("utf8");
      const state = validState(text, value.commit_id);
      return { version: value.version, commit_id: value.commit_id, text, state };
    } catch (error) {
      if (error?.code === "backup_unconfigured") throw error;
      throw failure("backup_integrity");
    }
  }

  function prepare(text, version) {
    const { sourceId, key } = settings();
    if (!validVersion(version)) throw failure("backup_invalid_state");
    let commitId;
    try { commitId = JSON.parse(text).commit_id; } catch { throw failure("backup_invalid_state"); }
    validState(text, commitId);
    const header = headerFor({ source_id: sourceId, version, commit_id: commitId, original_bytes: Buffer.byteLength(text) });
    const nonce = randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from(JSON.stringify(header)));
    const encrypted = Buffer.concat([cipher.update(gzipSync(text)), cipher.final()]);
    const envelope = JSON.stringify({ ...header, nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"),
      data: encrypted.toString("base64") });
    if (Buffer.byteLength(envelope) > MAX_ENVELOPE_BYTES) throw failure("backup_invalid_state");
    return { version, commit_id: commitId, envelope };
  }

  async function run(sql, params, signal) {
    settings();
    if (signal?.aborted) throw failure();
    const controller = new AbortController();
    let rejectAbort;
    const aborted = new Promise((_, reject) => { rejectAbort = reject; });
    const onAbort = () => { controller.abort(); rejectAbort(failure()); };
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(onAbort, timeoutMs);
    try {
      if (!runtimeQuery) runtimeQuery = neon(env.BACKUP_DATABASE_URL).query;
      const rows = await Promise.race([runtimeQuery(sql, params, { arrayMode: false, fullResults: false,
        fetchOptions: { signal: controller.signal } }), aborted]);
      if (!Array.isArray(rows) || rows.length > 1) throw failure();
      return rows;
    } catch { throw failure(); }
    finally { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
  }

  async function replicate(entry, { abortSignal } = {}) {
    const { sourceId } = settings();
    if (!entry || !validVersion(entry.version) || !ID.test(entry.commit_id || "")) throw failure("backup_integrity");
    // Authenticate the capsule before accepting it as a restorable revision.
    decode(entry.envelope, entry);
    const rows = await run(SAVE_SQL, [sourceId, entry.version, entry.commit_id, entry.envelope], abortSignal);
    if (rows.length !== 1 || rows[0].version !== entry.version) throw failure("backup_integrity");
    await run(PRUNE_SQL, [sourceId], abortSignal);
    return { version: entry.version, commit_id: entry.commit_id };
  }

  async function exportLatest({ abortSignal } = {}) {
    const { sourceId } = settings();
    const rows = await run(LATEST_SQL, [sourceId], abortSignal);
    if (rows.length !== 1) throw failure("backup_missing");
    decode(rows[0].envelope, rows[0]);
    return { version: rows[0].version, commit_id: rows[0].commit_id, envelope: rows[0].envelope };
  }

  async function restoreLatest(options) {
    const entry = await exportLatest(options);
    return decode(entry.envelope, entry);
  }

  return { prepare, replicate, decode, exportLatest, restoreLatest, isConfigured: () => {
    try { settings(); return true; } catch { return false; }
  } };
}

module.exports = { createStateBackup, CREATE_BACKUP_TABLE_SQL, MAX_BYTES, MAX_ENVELOPE_BYTES, RETAINED_SNAPSHOTS };
