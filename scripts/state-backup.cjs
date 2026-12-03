#!/usr/bin/env node
const fs = require("node:fs/promises");
const path = require("node:path");
const { neon } = require("@neondatabase/serverless");
const { createStateBackup, MAX_ENVELOPE_BYTES } = require("../lib/state-backup");
const { CREATE_TABLE_SQL, CREATE_BACKUP_OUTBOX_SQL, PATH, createPostgresBlob } = require("../lib/postgres-blob");

const RESTORE_EMPTY_SQL = `WITH restored AS (
  INSERT INTO public.klyapi_state (singleton_key, payload, version)
  SELECT $1, $2, $3::bigint
  WHERE NOT EXISTS (SELECT 1 FROM public.klyapi_state)
    AND NOT EXISTS (SELECT 1 FROM public.klyapi_backup_outbox)
  ON CONFLICT (singleton_key) DO NOTHING
  RETURNING version
), queued AS (
  INSERT INTO public.klyapi_backup_outbox (version, commit_id, envelope)
  SELECT version, $4, $5 FROM restored
  RETURNING version::text AS version
)
SELECT version FROM queued`;

function fail(code) { return Object.assign(new Error("Backup operation failed"), { code }); }
function counts(snapshot) {
  return { version: snapshot.version, users: Object.keys(snapshot.state.users).length,
    sessions: Object.keys(snapshot.state.sessions).length, keys: Object.keys(snapshot.state.keys).length,
    usage_records: Object.keys(snapshot.state.usage).length,
    reservations: Object.keys(snapshot.state.reservations).length };
}

async function main(args, { env = process.env, backup = createStateBackup(undefined, { env }),
  query, io = fs } = {}) {
  const command = args[0];
  if (command === "verify" && args.length === 1) {
    return { ok: true, action: "verified", ...counts(await backup.restoreLatest()) };
  }
  if (command === "export" && args.length === 2 && args[1] && !args[1].startsWith("--")) {
    const entry = await backup.exportLatest();
    const outputPath = path.resolve(args[1]);
    // An existing recovery file is never overwritten; the caller chooses its
    // private location. The encryption key and HMAC secret are not exported.
    await io.writeFile(outputPath, entry.envelope + "\n", { encoding: "utf8", flag: "wx", mode: 0o600 });
    return { ok: true, action: "exported_encrypted", version: entry.version, path: outputPath };
  }
  if (command !== "restore" || !args.includes("--restore-empty")
    || (args.length !== 2 && !(args.length === 4 && args[2] === "--file"))) throw fail("backup_usage");
  if (args[1] !== "--restore-empty" || (args.length === 4 && (!args[3] || args[3].startsWith("--")))) throw fail("backup_usage");
  if (!env.DATABASE_URL || !env.KEY_HASH_SECRET || env.KEY_HASH_SECRET.length < 32
    || env.DATABASE_URL === env.BACKUP_DATABASE_URL) throw fail("backup_restore_configuration");
  let entry;
  if (args.length === 4) {
    const filePath = path.resolve(args[3]);
    const metadata = await io.stat(filePath);
    if (!metadata.isFile() || metadata.size > MAX_ENVELOPE_BYTES + 2) throw fail("backup_integrity");
    const envelope = (await io.readFile(filePath, "utf8")).trim();
    const snapshot = backup.decode(envelope);
    entry = { version: snapshot.version, commit_id: snapshot.commit_id, envelope };
    // Reusing an old revision namespace would collide with already mirrored
    // later commits and eventually fill the replacement primary's outbox.
    // A file alone cannot prove which revision that independent chain reached.
    let latest;
    try { latest = await backup.exportLatest(); }
    catch { throw fail("backup_source_verification_required"); }
    if (BigInt(latest.version) > BigInt(entry.version)) throw fail("backup_stale_snapshot");
    if (latest.version === entry.version && latest.commit_id !== entry.commit_id) throw fail("backup_integrity");
  } else entry = await backup.exportLatest();
  const snapshot = backup.decode(entry.envelope, entry);
  const run = query || neon(env.DATABASE_URL).query;
  const options = () => ({ arrayMode: false, fullResults: false,
    fetchOptions: { signal: AbortSignal.timeout(10000) } });
  // Explicit recovery only. No runtime code calls this DDL or insert path.
  await run(CREATE_TABLE_SQL, [], options());
  await run(CREATE_BACKUP_OUTBOX_SQL, [], options());
  const rows = await run(RESTORE_EMPTY_SQL,
    [PATH, snapshot.text, snapshot.version, snapshot.commit_id, entry.envelope], options());
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].version !== snapshot.version) throw fail("backup_restore_not_empty");
  // Verify bytes and revision through the real adapter. Keep the outbox entry
  // until normal runtime mirror+ack confirms its independent backup again.
  const client = createPostgresBlob(run, { backups: true });
  const current = await client.get(PATH);
  if (!current || current.blob.etag !== snapshot.version || await new Response(current.stream).text() !== snapshot.text) {
    throw fail("backup_restore_verification");
  }
  return { ok: true, action: "restored_empty_primary", ...counts(snapshot) };
}

if (require.main === module) {
  main(process.argv.slice(2)).then(result => { process.stdout.write(JSON.stringify(result) + "\n"); })
    .catch(error => {
      // Never output database URLs, driver errors, decrypted data, hashes or
      // encryption keys. Known operation names are the only diagnostic enum.
      const allowed = new Set(["backup_usage", "backup_restore_configuration", "backup_integrity", "backup_missing",
        "backup_unconfigured", "backup_restore_not_empty", "backup_restore_verification", "backup_stale_snapshot",
        "backup_source_verification_required"]);
      process.stderr.write(JSON.stringify({ ok: false, code: allowed.has(error?.code) ? error.code : "backup_operation_failed" }) + "\n");
      process.exitCode = 1;
    });
}

module.exports = { main, RESTORE_EMPTY_SQL, counts };
