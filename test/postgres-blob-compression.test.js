const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { gzipSync, gunzipSync } = require("node:zlib");
const { BlobPreconditionFailedError } = require("@vercel/blob");
const { createPostgresBlob, PATH, MAX_BYTES } = require("../lib/postgres-blob");

const PREFIX = "klyapi-state:gzip:v1:";
const snapshot = () => '{\n  "version": 1, "padding": "' + "雪🦊".repeat(1000) + '", "number": 1.00, "escaped": "\\u0061"\n}\n';
const capsule = (text) => `${PREFIX}${Buffer.byteLength(text)}:${gzipSync(text).toString("base64")}`;
const body = async (result) => new Response(result.stream).text();

function memorySql(initial) {
  let row = initial ? { ...initial } : null;
  const calls = [];
  return {
    calls,
    current: () => row && { ...row },
    async query(sql, params) {
      calls.push({ sql, params });
      await Promise.resolve();
      assert.equal(params[0], PATH);
      if (sql.startsWith("SELECT")) {
        return row ? [sql.startsWith("SELECT payload,") ? { ...row } : { version: row.version }] : [];
      }
      if (sql.startsWith("INSERT")) {
        if (row) return [];
        row = { payload: params[1], version: "1" };
      } else if (sql.startsWith("UPDATE")) {
        if (!row || row.version !== params[2]) return [];
        row = { payload: params[1], version: String(BigInt(row.version) + 1n) };
      } else assert.fail("Unexpected SQL operation");
      return [{ version: row.version }];
    },
  };
}

test("compression is off by default and can be explicitly disabled", async () => {
  const original = process.env.STATE_PAYLOAD_COMPRESSION;
  delete process.env.STATE_PAYLOAD_COMPRESSION;
  try {
    for (const options of [{}, { compression: "none" }]) {
      const sql = memorySql();
      const text = snapshot();
      await createPostgresBlob(sql.query, { backups: false, ...options }).put(PATH, text, { allowOverwrite: false });
      assert.equal(sql.current().payload, text);
    }
  } finally {
    if (original === undefined) delete process.env.STATE_PAYLOAD_COMPRESSION;
    else process.env.STATE_PAYLOAD_COMPRESSION = original;
  }
});

test("the explicit gzip environment setting opts new adapters into compressed writes", async () => {
  const original = process.env.STATE_PAYLOAD_COMPRESSION;
  process.env.STATE_PAYLOAD_COMPRESSION = "gzip";
  try {
    const sql = memorySql();
    await createPostgresBlob(sql.query, { backups: false }).put(PATH, snapshot(), { allowOverwrite: false });
    assert.ok(sql.current().payload.startsWith(PREFIX));
  } finally {
    if (original === undefined) delete process.env.STATE_PAYLOAD_COMPRESSION;
    else process.env.STATE_PAYLOAD_COMPRESSION = original;
  }
  for (const compression of [true, false, "brotli", "GZIP", null, 1]) {
    assert.throws(() => createPostgresBlob(async () => [], { compression }), { code: "postgres_invalid_request" });
  }
});

test("all new readers accept legacy exact text regardless of their write configuration", async () => {
  const text = snapshot();
  for (const compression of ["none", "gzip"]) {
    const sql = memorySql({ payload: text, version: "9007199254740993" });
    const result = await createPostgresBlob(sql.query, { compression }).get(PATH);
    assert.equal(result.blob.size, Buffer.byteLength(text));
    assert.equal(result.blob.etag, "9007199254740993");
    assert.equal(await body(result), text);
    assert.equal(sql.calls.length, 1);
  }
});

test("all new readers decode compressed snapshots to their exact original UTF-8 bytes", async () => {
  const text = snapshot();
  for (const compression of ["none", "gzip"]) {
    const sql = memorySql({ payload: capsule(text), version: "9007199254740993" });
    const result = await createPostgresBlob(sql.query, { compression }).get(PATH);
    assert.equal(result.statusCode, 200);
    assert.equal(result.blob.size, Buffer.byteLength(text));
    assert.equal(result.blob.etag, "9007199254740993");
    assert.equal(await body(result), text);
  }
});

test("gzip writes transfer a smaller versioned capsule and cache the original snapshot", async () => {
  const sql = memorySql();
  const text = snapshot();
  const client = createPostgresBlob(sql.query, { backups: false, compression: "gzip" });
  assert.deepEqual(await client.put(PATH, text, { allowOverwrite: false }), { etag: "1" });
  const stored = sql.current().payload;
  assert.equal(stored, capsule(text));
  assert.ok(Buffer.byteLength(stored) < Buffer.byteLength(text) / 10);
  const compressed = stored.slice(PREFIX.length).split(":")[1];
  assert.equal(gunzipSync(Buffer.from(compressed, "base64")).toString("utf8"), text);
  const result = await client.get(PATH);
  assert.equal(result.blob.size, Buffer.byteLength(text));
  assert.equal(await body(result), text);
  assert.match(sql.calls[1].sql, /^SELECT version::text/);
  assert.equal(await body(await createPostgresBlob(sql.query, { compression: "none" }).get(PATH)), text);
});

test("small and incompressible payloads retain the original representation", async () => {
  for (const text of ["", "{}", "exact new snapshot", randomBytes(5000).toString("base64")]) {
    const sql = memorySql();
    await createPostgresBlob(sql.query, { backups: false, compression: "gzip" }).put(PATH, text, { allowOverwrite: false });
    assert.equal(sql.current().payload, text);
  }
});

test("compressed writes preserve conditional versions and never overwrite a stale snapshot", async () => {
  const sql = memorySql({ payload: "old", version: "9007199254740993" });
  const writer = createPostgresBlob(sql.query, { backups: false, compression: "gzip" });
  const text = snapshot();
  const outcomes = await Promise.allSettled(Array.from({ length: 8 }, () => writer.put(PATH, text, { ifMatch: "9007199254740993" })));
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  assert.ok(outcomes.filter(result => result.status === "rejected").every(result => result.reason instanceof BlobPreconditionFailedError));
  assert.equal(sql.current().version, "9007199254740994");
  assert.equal(sql.current().payload, capsule(text));
  assert.ok(sql.calls.every(call => call.params[2] === "9007199254740993" && call.params[1] === capsule(text)));
  assert.equal(await body(await createPostgresBlob(sql.query).get(PATH)), text);
});

test("a revision change switches between plain and compressed state without stale credentials", async () => {
  const sql = memorySql({ payload: "old enabled state", version: "1" });
  const reader = createPostgresBlob(sql.query, { compression: "none" });
  assert.equal(await body(await reader.get(PATH)), "old enabled state");
  await createPostgresBlob(sql.query, { backups: false, compression: "gzip" }).put(PATH, snapshot(), { ifMatch: "1" });
  assert.equal(await body(await reader.get(PATH)), snapshot());
  await createPostgresBlob(sql.query, { backups: false, compression: "none" }).put(PATH, "disabled", { ifMatch: "2" });
  assert.equal(await body(await reader.get(PATH)), "disabled");
  assert.equal(sql.calls.filter(call => call.sql.startsWith("SELECT payload,")).length, 3);
});

test("the four-megabyte limit applies before compression and after decompression", async () => {
  const maximum = "é".repeat(MAX_BYTES / 2);
  const sql = memorySql();
  const writer = createPostgresBlob(sql.query, { backups: false, compression: "gzip" });
  await writer.put(PATH, maximum, { allowOverwrite: false });
  assert.ok(Buffer.byteLength(sql.current().payload) < MAX_BYTES);
  const result = await createPostgresBlob(sql.query).get(PATH);
  assert.equal(result.blob.size, MAX_BYTES);
  assert.equal(await body(result), maximum);
  const before = sql.calls.length;
  await assert.rejects(writer.put(PATH, maximum + "é", { ifMatch: "1" }), { code: "postgres_invalid_request" });
  assert.equal(sql.calls.length, before);
  // The declared size fits, but the actual inflated bytes exceed the bound.
  const bomb = `${PREFIX}${MAX_BYTES}:${gzipSync("x".repeat(MAX_BYTES + 1)).toString("base64")}`;
  await assert.rejects(createPostgresBlob(async () => [{ payload: bomb, version: "1" }]).get(PATH), { code: "postgres_unavailable" });
});

test("malformed, unsupported or corrupt compressed state fails closed with fixed errors", async () => {
  const compressed = gzipSync("private-state").toString("base64");
  const corrupt = gzipSync("private-state");
  corrupt[corrupt.length - 8] ^= 1;
  const invalid = ["klyapi-state:gzip:v2:13:" + compressed, "klyapi-state:unknown:v1:13:" + compressed,
    PREFIX, PREFIX + compressed, PREFIX + "0:" + compressed, PREFIX + "013:" + compressed,
    PREFIX + "4000001:" + compressed, PREFIX + "99999999999999999999999:" + compressed,
    PREFIX + "13:", PREFIX + "13:%%%", PREFIX + "13:" + compressed + "\n",
    PREFIX + "12:" + compressed, PREFIX + "13:" + Buffer.from("private-state").toString("base64"),
    PREFIX + "13:" + corrupt.toString("base64"), PREFIX + "1:" + gzipSync(Buffer.from([0xff])).toString("base64"),
    PREFIX + "1:" + "A".repeat(MAX_BYTES)];
  for (const payload of invalid) {
    await assert.rejects(createPostgresBlob(async () => [{ payload, version: "1" }]).get(PATH), (error) => {
      assert.equal(error.code, "postgres_unavailable");
      assert.equal(error.message, "PostgreSQL storage unavailable");
      assert.equal(error.statusCode, 503);
      assert.equal(error.cause, undefined);
      assert.equal(JSON.stringify(error).includes("private"), false);
      return true;
    });
  }
});

test("non-canonical base64 padding bits are rejected even when Node would decode the bytes", async () => {
  let text = "x";
  let encoded = gzipSync(text).toString("base64");
  while (!encoded.endsWith("=")) { text += "x"; encoded = gzipSync(text).toString("base64"); }
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const index = encoded.length - (encoded.endsWith("==") ? 3 : 2);
  const changed = encoded.slice(0, index) + alphabet[alphabet.indexOf(encoded[index]) | 1] + encoded.slice(index + 1);
  assert.deepEqual(Buffer.from(changed, "base64"), Buffer.from(encoded, "base64"));
  const payload = `${PREFIX}${Buffer.byteLength(text)}:${changed}`;
  await assert.rejects(createPostgresBlob(async () => [{ payload, version: "1" }]).get(PATH), { code: "postgres_unavailable" });
});

test("reserved format markers cannot enter storage as ambiguous legacy plain text", async () => {
  let calls = 0;
  const client = createPostgresBlob(async () => { calls++; return []; }, { compression: "gzip" });
  await assert.rejects(client.put(PATH, capsule(snapshot()), { allowOverwrite: false }), { code: "postgres_invalid_request" });
  assert.equal(calls, 0);
});

test("compressed backup writes validate the original commit and preserve the encrypted envelope", async () => {
  const commit_id = "a".repeat(32);
  const text = JSON.stringify({ commit_id, private: "original account state".repeat(1000) });
  const backup = { version: "2", commit_id, envelope: "unchanged-encrypted-capsule" };
  const calls = [];
  const client = createPostgresBlob(async (sql, params) => { calls.push({ sql, params }); return [{ version: "2" }]; },
    { backups: true, compression: "gzip" });
  assert.deepEqual(await client.put(PATH, text, { ifMatch: "1", backup }), { etag: "2" });
  assert.match(calls[0].sql, /WITH queued AS MATERIALIZED/);
  assert.match(calls[0].sql, /INSERT INTO public\.klyapi_backup_outbox/);
  assert.deepEqual(calls[0].params, [PATH, capsule(text), "1", commit_id, backup.envelope]);
  await assert.rejects(client.put(PATH, text, { ifMatch: "1", backup: { ...backup, commit_id: "b".repeat(32) } }),
    { code: "postgres_backup_required" });
  assert.equal(calls.length, 1, "a mismatched backup never writes compressed state");
  await client.put(PATH, text, { allowOverwrite: false, backup: { ...backup, version: "1" } });
  assert.deepEqual(calls[1].params, [PATH, capsule(text), null, commit_id, backup.envelope]);
});
