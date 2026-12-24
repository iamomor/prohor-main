# Google Health encryption key rotation

What is encrypted with this key: the Google refresh token, the OAuth PKCE
verifier (10-minute rows), and every imported Google Health day column.
Envelope format: legacy `v1.<iv>.<tag>.<ciphertext>` (no key id), and
`v2.<keyId>.<iv>.<tag>.<ciphertext>` once rotation starts. AES-256-GCM,
AAD binds version, key id (v2) and owner. Code: `oauth.ts`
(`encryptToken`/`decryptToken` accept a bare key or a key ring),
`server.ts` (env parsing). No key value ever goes in code, logs or chat.

Env vars (Vercel, server-only):

| Var | Meaning |
|---|---|
| `GOOGLE_HEALTH_ENCRYPTION_KEY` | Current key, 32 bytes base64url (43 chars). New writes use it. |
| `GOOGLE_HEALTH_ENCRYPTION_KEY_ID` | Optional label for the current key, e.g. `k2`. Setting it (or a previous key) switches new writes to v2 envelopes. |
| `GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS` | Optional previous key; decrypt-only. |
| `GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS_ID` | Label for the previous key, e.g. `k1`. Must differ from the current id. |

A malformed previous key, or equal key ids, makes the whole Google Health
config unavailable (fail closed) rather than silently dropping the old key.

## Rotate (planned, no compromise)

1. Generate a new 32-byte key offline (password manager / `openssl rand
   -base64 32` converted to base64url). Do not paste it into chat or code.
2. In Vercel set: `GOOGLE_HEALTH_ENCRYPTION_KEY` = new key,
   `GOOGLE_HEALTH_ENCRYPTION_KEY_ID` = new label (e.g. `k2`),
   `GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS` = old key,
   `GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS_ID` = old label (e.g. `k1`).
3. Deploy. New writes are v2/k2; old v1 rows decrypt via the previous key.
   The stored Google identity hash is preserved across rotation (the
   callback recognises a hash made with the previous key), so rotation
   does not look like a different Google account and does not delete
   imports.
4. Let data re-seal naturally: imported days are rewritten on each sync
   (7-day window; history backfill rewrites older ranges), refresh tokens
   on reconnect or token rotation. Rows that are never rewritten stay
   readable only while the previous key is configured.
5. Before removing the previous key, verify nothing still needs it:
   count envelopes not starting with `v2.<currentId>.` across
   `jibonrekha_google_health_connections.refresh_token_ciphertext`,
   `jibonrekha_google_health_oauth_transactions.verifier_ciphertext`
   (expires in 10 minutes) and every `*_ciphertext` column of
   `jibonrekha_google_health_sleep_days`. Only when that count is 0 (or
   the remaining rows are accepted as deletable) remove
   `GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS*` and redeploy.
6. Rollback before step 5 is just restoring the old env set; v2 rows
   written meanwhile need the new key kept as previous to stay readable.

## Rotate after a suspected compromise

Same steps, but do not wait for natural re-sealing of refresh tokens:
after step 3, disconnect/reconnect each Google connection (or revoke at
Google) so no live refresh token remains sealed under the old key, delete
imported days if their confidentiality is in doubt, then remove the
previous key. Anything already copied out cannot be un-copied; rotation
only protects what is still only in the database.
