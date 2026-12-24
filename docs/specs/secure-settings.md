# Secure settings: database and encryption

- Status: Shipped (PR #26)
- Owner agent: platform
- Last updated: 2026-12-23

## Problem

The owner wants brokers and the backend's connection string set up inside the
app, protected the way enterprise applications do it. Brokers already had their
page; the database could only be set on the server, and only as Supabase.

### How others do it

| Practice | Who | Here |
| --- | --- | --- |
| Envelope encryption: a data key per secret, sealed by a key kept elsewhere | [Grafana](https://grafana.com/docs/grafana/latest/setup-grafana/configure-security/configure-database-encryption/), [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) | yes |
| An authenticated mode, so changes are noticed | OWASP (GCM first) | AES-256-GCM, bound to the secret's place |
| The master key outside the database, in the environment or a key service | [Metabase](https://www.metabase.com/docs/latest/databases/encrypting-details-at-rest), Grafana | environment; a key service could be added |
| Key changes without losing secrets | Grafana, Metabase | an earlier-keys setting and "Encrypt again" |
| Write-only secrets: replaced, never shown | [Vercel](https://vercel.com/docs/environment-variables/sensitive-environment-variables) | yes |
| Checking every resolved address, then connecting only to those | [OWASP on SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) | yes |

## User flow

1. An owner opens Settings → Database: where data is kept, and whether it answers.
2. **Connect your own database**: paste the connection string and, for providers
   with their own certificate authority (Supabase), its certificate.
3. **Test only** signs in and changes nothing. **Connect** does the same, asks
   before creating or updating tables, then saves and switches at once.
4. Later: **Replace connection** (paste it again) or **Disconnect**, which goes
   back to the built-in database and leaves the data where it is.
5. After a key change on the server, **Encrypt again** moves every secret to the new key.

## Screens

- `/settings/database`, a fourth tab shown to owners. Two panels: **Database**
  (`DatabaseSection`, with `DatabaseForm` inside) and **Encryption** (`EncryptionSection`).
- Where the database can't be changed, a note says why and what to do: set on the
  server, no sign-in, no encryption key, or a host without a disk.
- Loading says what it is checking; failures appear in the panel they belong to.
- Phone (390 px): the same order in one column.
- Brokers stay on their own tab ([brokers-settings.md](brokers-settings.md)); their
  secrets are counted under Encryption.

## Data model

Migration `0011_settings_audit.sql` lets `audit_log` record `database_connected`,
`database_disconnected` and `secrets_encrypted_again`. No new tables. The
connection is the file `database.sealed` in `MIRADHANA_SECRETS_DIR` (folder 0700, file 0600).

## API

`GET`, `PUT`, `DELETE /api/settings/database`, `POST /api/settings/database/test`,
`GET`, `POST /api/settings/encryption`. Owners only; details in [api.md](../reference/api.md).

## Logic

- `src/lib/sealedSecrets.ts`: `v2.<key id>.<sealed data key>.<sealed secret>`.
  Values saved before (`v1`) still open and count as needing encryption again.
- `src/lib/secretColumns.ts`: every encrypted column; a test compares it with the migrations.
- `src/lib/databaseUrl.ts`: reads the string, refuses unknown options, sorts
  addresses into public, private and forbidden, and words connection problems.
- `src/lib/ownDatabase.ts` and an engine per kind ([any-sql-database.md](any-sql-database.md)): one pool of five, reopened when the saved connection changes.
- A database holding tables with Miradhana's names but no record of its
  migrations is refused, so nobody else's tables are touched.

## Privacy and security

- The password reaches the server once, over the page's own HTTPS, and is never
  sent back, logged or put in an error. The activity log keeps only the host.
- Over the internet the connection is always encrypted and its certificate
  checked; `sslmode=require` is treated as full checking. Unencrypted is
  possible only on a private network.
- Changes need an owner, a request from Miradhana's own pages, and at most ten tries in ten minutes.
- An install with a connected database and no sign-in is locked, as with Supabase.
- Limits: whoever can read the server's environment and files can open the
  secrets, and an install marked private trusts everyone on its network.

## Checks

- Unit: `scripts/test-sealed-secrets.ts` (opening, moving, changing, key
  changes, old values, same-origin) and `scripts/test-database-url.ts`
  (strings, addresses, messages).
- Real Postgres: `scripts/agents/database-settings-check.ts`, in CI and in
  `npm run verify` with `CHECK_DATABASE_URL`: connects, saves and reads
  holdings there, changes the key, disconnects, and looks for the password in
  every answer and in the file.
- Feature: `scripts/agents/features/database_settings.py`, the locked state in demo mode.

## Open questions

- Asking an owner to sign in again before a change (needs Google sign-in live).
- A cloud key service for the master key, if a hosted version needs one.
- Copying existing data into the newly connected database.
