const { ReadableStream } = require("node:stream/web");
const { gzipSync, gunzipSync } = require("node:zlib");
const { neon } = require("@neondatabase/serverless");
const { BlobPreconditionFailedError } = require("@vercel/blob");

const PATH = "klyapi/state-v1.json";
const MAX_BYTES = 4_000_000;
const MAX_VERSION = 9223372036854775807n;
const MAX_BACKUP_BYTES = 6_000_000;
const MAX_PENDING_BACKUPS = 16;
const PAYLOAD_FORMAT = "klyapi-state:gzip:v1:";
const PAYLOAD_FAMILY = "klyapi-state:";

// Run only during an explicit migration. Reads and writes deliberately never
// create a missing table or replace an existing account snapshot.
const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS public.klyapi_state (
  singleton_key TEXT PRIMARY KEY CHECK (singleton_key = 'klyapi/state-v1.json'),
  payload TEXT NOT NULL CHECK (octet_length(payload) <= 4000000),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`;

const CREATE_BACKUP_OUTBOX_SQL = `CREATE TABLE IF NOT EXISTS public.klyapi_backup_outbox (
  version BIGINT PRIMARY KEY CHECK (version > 0),
  commit_id TEXT NOT NULL CHECK (commit_id ~ '^[a-f0-9]{32}$'),
  envelope TEXT NOT NULL CHECK (octet_length(envelope) <= 6000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`;

const READ_SQL = `SELECT payload, version::text AS version
FROM public.klyapi_state WHERE singleton_key = $1`;
const VERSION_SQL = `SELECT version::text AS version
FROM public.klyapi_state WHERE singleton_key = $1`;
const CREATE_SQL = `INSERT INTO public.klyapi_state (singleton_key, payload)
VALUES ($1, $2) ON CONFLICT (singleton_key) DO NOTHING
RETURNING version::text AS version`;

function outboxSql(create) {
  const mutation = create
    ? `INSERT INTO public.klyapi_state (singleton_key, payload)
SELECT $1, $2 WHERE $3::bigint IS NULL AND (SELECT total FROM queued) < ${MAX_PENDING_BACKUPS}
ON CONFLICT (singleton_key) DO NOTHING`
    : `UPDATE public.klyapi_state
SET payload = $2, version = version + 1, updated_at = now()
WHERE singleton_key = $1 AND version = $3::bigint
  AND (SELECT total FROM queued) < ${MAX_PENDING_BACKUPS}`;
  return `WITH queued AS MATERIALIZED (
  SELECT count(*) AS total FROM public.klyapi_backup_outbox
), written AS (
  ${mutation}
  RETURNING version::text AS version
), backed_up AS (
  INSERT INTO public.klyapi_backup_outbox (version, commit_id, envelope)
  SELECT version::bigint, $4, $5 FROM written
  RETURNING version::text AS version
)
SELECT version, false AS backup_backlog FROM backed_up
UNION ALL
SELECT NULL::text AS version, true AS backup_backlog
WHERE (SELECT total FROM queued) >= ${MAX_PENDING_BACKUPS}`;
}
const CREATE_WITH_BACKUP_SQL = outboxSql(true);
const UPDATE_WITH_BACKUP_SQL = outboxSql(false);
const UPDATE_SQL = `UPDATE public.klyapi_state
SET payload = $2, version = version + 1, updated_at = now()
WHERE singleton_key = $1 AND version = $3::bigint
RETURNING version::text AS version`;

function failure(code = "postgres_unavailable", statusCode = 503) {
  return Object.assign(new Error("PostgreSQL storage unavailable"), { code, statusCode });
}

function cancellation(timedOut) {
  return Object.assign(new Error(timedOut ? "Storage request timed out" : "Storage request aborted"),
    { name: timedOut ? "TimeoutError" : "AbortError" });
}

function validVersion(value) {
  return typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= MAX_VERSION;
}

function encodePayload(text, compression) {
  if (compression !== "gzip") return text;
  const encoded = `${PAYLOAD_FORMAT}${Buffer.byteLength(text)}:${gzipSync(text).toString("base64")}`;
  // Small or incompressible snapshots retain their original representation.
  return Buffer.byteLength(encoded) < Buffer.byteLength(text) ? encoded : text;
}

function decodePayload(payload) {
  if (typeof payload !== "string" || Buffer.byteLength(payload) > MAX_BYTES) throw failure();
  if (!payload.startsWith(PAYLOAD_FAMILY)) return payload;
  if (!payload.startsWith(PAYLOAD_FORMAT)) throw failure();
  const capsule = payload.slice(PAYLOAD_FORMAT.length);
  const separator = capsule.indexOf(":");
  const length = capsule.slice(0, separator);
  const encoded = capsule.slice(separator + 1);
  if (separator < 1 || !/^[1-9]\d{0,6}$/.test(length) || Number(length) > MAX_BYTES
    || !encoded || encoded.length % 4 !== 0) throw failure();
  try {
    const compressed = Buffer.from(encoded, "base64");
    if (compressed.toString("base64") !== encoded) throw failure();
    const bytes = gunzipSync(compressed, { maxOutputLength: MAX_BYTES });
    if (bytes.length !== Number(length)) throw failure();
    const text = bytes.toString("utf8");
    // UTF-8 decoding must not silently replace corrupt account-state bytes.
    if (!Buffer.from(text, "utf8").equals(bytes)) throw failure();
    return text;
  } catch { throw failure(); }
}

function safeDatabaseError(error) {
  // Driver errors may contain a connection URL, SQL text, parameters or account
  // data. Propagate only fixed messages and a small, known set of status codes.
  if (["28000", "28P01", "42501"].includes(error?.code)) return failure("postgres_auth", 403);
  const status = /^Server error \(HTTP status (401|402|403|429|500|502|503|504)\):/.exec(String(error?.message || ""));
  if (error?.code === "53000" || status?.[1] === "402"
    || Number(error?.statusCode || error?.status) === 402) return failure("postgres_quota", 402);
  return failure("postgres_unavailable", status ? Number(status[1]) : 503);
}

// query follows neon(...).query(text, params, options). Dependency injection is
// useful for tests and explicit migration tooling; the runtime uses HTTPS Neon
// SQL with the driver's connection authentication and TLS defaults.
// Deploy these dual-format readers to every writer before enabling gzip. A
// staged rollout can keep writes plain until both Vercel and Render are ready.
function createPostgresBlob(query, { timeoutMs = 10000, backups = Boolean(process.env.BACKUP_DATABASE_URL),
  compression = process.env.STATE_PAYLOAD_COMPRESSION || "none" } = {}) {
  if (query !== undefined && typeof query !== "function") throw failure("postgres_invalid_request");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw failure("postgres_invalid_request");
  if (!["none", "gzip"].includes(compression)) throw failure("postgres_invalid_request");
  let runtimeQuery = query;
  // One immutable snapshot per adapter. Every reuse still requires a fresh SQL
  // version read; this never serves cached credentials during a DB outage.
  let cached;

  function getQuery() {
    if (!runtimeQuery) {
      if (!process.env.DATABASE_URL) throw failure();
      runtimeQuery = neon(process.env.DATABASE_URL).query;
    }
    return runtimeQuery;
  }

  async function runQuery(text, params, abortSignal, maxRows = 1) {
    if (abortSignal !== undefined && (!abortSignal || typeof abortSignal.addEventListener !== "function"
      || typeof abortSignal.removeEventListener !== "function" || typeof abortSignal.aborted !== "boolean")) {
      throw failure("postgres_invalid_request");
    }
    if (abortSignal?.aborted) throw cancellation(false);
    const controller = new AbortController();
    let timedOut = false;
    let rejectAbort;
    const aborted = new Promise((_, reject) => { rejectAbort = reject; });
    const onAbort = () => {
      controller.abort();
      rejectAbort(cancellation(timedOut));
    };
    abortSignal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => { timedOut = true; onAbort(); }, timeoutMs);
    try {
      // The local race also bounds an injected query which ignores the signal.
      // A timed-out write is ambiguous; this adapter never retries it.
      const pending = Promise.resolve().then(() => {
        if (controller.signal.aborted) throw cancellation(timedOut);
        return getQuery()(text, params, { arrayMode: false, fullResults: false,
          fetchOptions: { signal: controller.signal } });
      });
      const rows = await Promise.race([pending, aborted]);
      if (!Array.isArray(rows) || rows.length > maxRows) throw failure();
      return rows;
    } catch (error) {
      if (controller.signal.aborted) throw cancellation(timedOut);
      throw safeDatabaseError(error);
    } finally {
      clearTimeout(timer);
      abortSignal?.removeEventListener("abort", onAbort);
    }
  }

  function checkPath(path) {
    if (path !== PATH) throw failure("postgres_invalid_request");
  }

  function remember(payload, version) {
    if (typeof payload !== "string" || !validVersion(version)) throw failure();
    const size = Buffer.byteLength(payload);
    if (size > MAX_BYTES) throw failure();
    const snapshot = { payload, version, size };
    // Concurrent reads can finish out of order. An older response must not
    // displace the more recent snapshot another request already validated.
    if (!cached || BigInt(version) >= BigInt(cached.version)) cached = snapshot;
    return snapshot;
  }

  function representation(snapshot) {
    const bytes = Buffer.from(snapshot.payload, "utf8");
    return { statusCode: 200, blob: { etag: snapshot.version, size: snapshot.size },
      stream: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }) };
  }

  return {
    requiresMigration: true,
    async get(path, options = {}) {
      checkPath(path);
      const previous = cached;
      if (previous) {
        const versions = await runQuery(VERSION_SQL, [PATH], options.abortSignal);
        if (!versions.length) { cached = undefined; return null; }
        if (!validVersion(versions[0].version)) throw failure();
        if (versions[0].version === previous.version) return representation(previous);
      }
      const rows = await runQuery(READ_SQL, [PATH], options.abortSignal);
      if (!rows.length) { cached = undefined; return null; }
      const { payload, version } = rows[0];
      return representation(remember(decodePayload(payload), version));
    },
    async put(path, text, options = {}) {
      checkPath(path);
      if (typeof text !== "string" || Buffer.byteLength(text) > MAX_BYTES
        || text.startsWith(PAYLOAD_FAMILY)) throw failure("postgres_invalid_request");
      const payload = encodePayload(text, compression);
      let sql;
      let params;
      if (options.allowOverwrite === false && options.ifMatch === undefined) {
        sql = CREATE_SQL;
        params = [PATH, payload];
      } else if (options.allowOverwrite !== false && validVersion(options.ifMatch)) {
        sql = UPDATE_SQL;
        params = [PATH, payload, options.ifMatch];
      } else {
        // No unconditional overwrite path exists, even for an absent row.
        throw failure("postgres_invalid_request");
      }
      if (backups) {
        const backup = options.backup;
        let commitId;
        try { commitId = JSON.parse(text).commit_id; } catch { /* Fixed error below. */ }
        if (!backup || !/^[a-f0-9]{32}$/.test(backup.commit_id || "")
          || commitId !== backup.commit_id || typeof backup.envelope !== "string"
          || (backup.version !== undefined && backup.version !== (options.allowOverwrite === false
            ? "1" : String(BigInt(options.ifMatch) + 1n)))
          || !backup.envelope.length || Buffer.byteLength(backup.envelope) > MAX_BACKUP_BYTES) {
          throw failure("postgres_backup_required");
        }
        sql = options.allowOverwrite === false ? CREATE_WITH_BACKUP_SQL : UPDATE_WITH_BACKUP_SQL;
        // The CREATE statement deliberately binds the same five positions as
        // UPDATE; the unused version parameter receives an explicit SQL type.
        if (options.allowOverwrite === false) params.push(null);
        params.push(backup.commit_id, backup.envelope);
      }
      const rows = await runQuery(sql, params, options.abortSignal);
      if (rows[0]?.backup_backlog === true) throw failure("postgres_backup_backlog");
      if (!rows.length) throw new BlobPreconditionFailedError();
      if (!validVersion(rows[0].version)) throw failure();
      remember(text, rows[0].version);
      return { etag: rows[0].version };
    },
    async pendingBackups({ limit = 4, abortSignal } = {}) {
      if (!backups || !Number.isInteger(limit) || limit < 1 || limit > MAX_PENDING_BACKUPS) {
        throw failure("postgres_invalid_request");
      }
      const rows = await runQuery(`SELECT version::text AS version, commit_id, envelope
FROM public.klyapi_backup_outbox ORDER BY klyapi_backup_outbox.version ASC LIMIT $1`, [limit], abortSignal, limit);
      for (const row of rows) {
        if (!validVersion(row.version) || !/^[a-f0-9]{32}$/.test(row.commit_id || "")
          || typeof row.envelope !== "string" || !row.envelope.length
          || Buffer.byteLength(row.envelope) > MAX_BACKUP_BYTES) throw failure();
      }
      return rows.map(({ version, commit_id, envelope }) => ({ version, commit_id, envelope }));
    },
    async acknowledgeBackup(version, { abortSignal } = {}) {
      if (!backups || !validVersion(version)) throw failure("postgres_invalid_request");
      await runQuery(`DELETE FROM public.klyapi_backup_outbox
WHERE version = $1::bigint RETURNING version::text AS version`, [version], abortSignal);
    },
  };
}

module.exports = { createPostgresBlob, CREATE_TABLE_SQL, CREATE_BACKUP_OUTBOX_SQL, PATH, MAX_BYTES };
