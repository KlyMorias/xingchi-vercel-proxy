# Account state backups

The primary and backup databases must be separate Neon projects. Every committed
state change writes its encrypted, compressed snapshot into the primary database's
outbox in the **same SQL statement** as the account update. The server then copies
that snapshot to the backup project and acknowledges it. A failed copy remains in
the durable outbox and is retried during subsequent reads and writes. At 16 pending
snapshots, new state writes stop until backups recover. Successful account changes
are never replayed because a later backup copy failed.

After each mirrored insert, a separate committed query prunes the backup project
to the most recent 100 revisions per source ID. A failed prune keeps the primary
outbox entry pending for retry. Concurrent inserts can briefly exceed 100 until
their pruning completes. Revisions
are ordered numerically, so delayed workers cannot replace the newest snapshot.
Backups contain accounts, password hashes, sessions, personal key hashes, quotas,
usage and request metadata. They contain no provider credentials or plaintext
personal API keys. AES-256-GCM authenticates the revision and snapshot; gzip reduces
transfer volume. Restoring is always explicit, never an automatic fallback.

## Configuration and recovery material

Configure the same values on Vercel and Render:

- `DATABASE_URL`: primary project connection.
- `BACKUP_DATABASE_URL`: independent backup project connection.
- `STATE_BACKUP_SOURCE_ID`: 32 random lowercase hexadecimal characters; keep stable.
- `STATE_BACKUP_ENCRYPTION_KEY`: 64 random lowercase hexadecimal characters; keep stable.
- `KEY_HASH_SECRET`: existing HMAC secret for private login-rate-limit counters.

Store the encryption key, source ID, server secrets, and database access in a password
manager or another private recovery location. A backup is unusable without its
encryption key. Existing personal API keys remain valid when their stored SHA-256
hashes and associated account records are restored; preserve `KEY_HASH_SECRET` for
consistent login-rate-limit counters and the rest of the server configuration.
Do not paste these values into chat, logs or a committed file. Retain the original
source ID and original numeric revision when restoring into a replacement primary.

Create `CREATE_TABLE_SQL` and `CREATE_BACKUP_OUTBOX_SQL` from
`lib/postgres-blob.js` in a new primary project and `CREATE_BACKUP_TABLE_SQL` from
`lib/state-backup.js` in the backup project during explicit bootstrap. The initial
state needs a random 32-hex `commit_id`; use `backup.prepare(text, "1")` and
`client.put(PATH, text, {allowOverwrite:false, backup: prepared})` so revision 1 is
also queued. Call `stateStore.flushBackups()` and verify a decrypted backup matches
the initial state before directing production traffic to it.

## Verify and export

Run from the repository using Node 24+. Place recovery environment variables in a
private, ignored file; the following commands never print account content:

```powershell
node --env-file=.env.recovery.local scripts/state-backup.cjs verify
node --env-file=.env.recovery.local scripts/state-backup.cjs export work/state-backup.encrypted.json
```

`verify` decrypts and authenticates the latest backup and prints only revision and
record counts. `export` saves an authenticated encrypted envelope to a new local
file; it refuses to overwrite existing files. Save the envelope and recovery keys
separately. Local verification/export does not change either database.

## Restore into an empty replacement primary

Before restoring, stop all writers for this source (both Vercel and Render).
If the old primary is still accessible, flush its outbox before selecting the
latest backup. Keep its writers stopped throughout restoration and switch both
services to the replacement before accepting changes again. Two live primaries
must never continue the same source/revision chain.

1. Provision a new empty primary project and keep the existing backup project.
2. In the private environment file, set `DATABASE_URL` to the **new** primary.
   Preserve the original source ID, encryption key, `KEY_HASH_SECRET` and backup URL.
3. Restore the latest independent backup, or use an exported envelope:

```powershell
node --env-file=.env.recovery.local scripts/state-backup.cjs restore --restore-empty
# Exported envelope, requires access to both the backup chain and new primary:
node --env-file=.env.recovery.local scripts/state-backup.cjs restore --restore-empty --file work/state-backup.encrypted.json
```

The script authenticates/decrypts the snapshot, creates only the expected tables,
and inserts the state and matching outbox entry atomically. It refuses a target
with any state or pending backup records, preserves the original revision and
commit ID, then reads back and compares exact bytes. It never overwrites accounts.
If the network response is lost, inspect the new target before retrying: a
successful insert makes a later retry refuse the now nonempty target.

An exported file must be at least as recent as the independent backup's latest
revision. Before running any SQL against the target, file-based restore checks
that source chain and rejects an older file with `backup_stale_snapshot`. If the
independent backup is unavailable, it stops with
`backup_source_verification_required`. An offline file alone cannot establish a
safe revision to resume in the existing chain; this CLI does not implement a new
source/backup-chain recovery procedure.

4. Configure Vercel and Render with the new primary URL and preserved recovery
   values. Confirm `flushBackups()` empties the outbox and `backupStatus()` reports
   `synced`. Verify login, personal-key validation and one real request on both
   services before considering recovery complete.

Both free Neon projects have independent transfer limits. A primary suspension
does not consume the backup project's quota, but backup quotas still need to be
checked. A mirror outage can leave the latest 16 committed revisions only in the
primary outbox; `pending` is a warning, not proof of an independent backup.
