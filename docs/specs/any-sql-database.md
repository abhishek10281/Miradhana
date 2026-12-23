# Any SQL database

- Status: Planned, nothing built yet
- Owner agent: platform
- Last updated: 2026-12-23

## Problem

The owner wants to connect any SQL database in Settings → Database, not only
Postgres, and no MongoDB. Today only Postgres works: a MySQL address is refused.

## User flow

As in [secure-settings.md](secure-settings.md). The start of the connection
string says which database it is: `postgresql://`, `mysql://`, `mariadb://`,
`sqlserver://` or `sqlite:` with a file path. Testing, creating tables,
encrypting and disconnecting work the same for each.

## Screens

No new screen. The form's hint names the databases that work, and "Data is kept
in" names the one connected. A kind that isn't ready says so instead of failing.

## Data model

The same 28 tables everywhere. Supabase and Postgres keep the numbered
migrations. Each other database gets its own numbered files in
`database/<kind>/`; a check compares tables, columns and keys with the Postgres
ones, so a migration that forgets one fails CI.

What has to change, from reading the migrations:

| In Postgres | MySQL and MariaDB | SQL Server | SQLite |
| --- | --- | --- | --- |
| `text` in keys | `varchar` with a length: a key holds [3,072 bytes](https://dev.mysql.com/doc/refman/8.0/en/innodb-limits.html) | `nvarchar` with a length, and shorter keys ([limits](https://learn.microsoft.com/en-us/sql/sql-server/maximum-capacity-specifications-for-sql-server?view=sql-server-ver17)) | as is |
| `jsonb` | `json` | `nvarchar(max)` | `text` |
| `timestamptz` | `datetime(6)`, always UTC | `datetimeoffset` | ISO text |
| `numeric` without a size | a fixed size; must keep fund units and rupees exact | the same | text or integer; its own numbers are floating point |
| case matters when comparing text | a binary collation, or fund ids differing in case would merge | the same | as is |

## API

No new routes. `storage` in `GET /api/me` and `GET /api/settings/database` gains
the kind of database.

## Logic

- Nearly every query already goes through one translator, `src/lib/postgrest.ts`.
  It gets a small dialect for quoting, parameters, paging, "insert or update" and
  returning the saved rows. MySQL can't return them from the same statement, so
  it reads them back inside the same transaction.
- Saving a broker snapshot is a Postgres function (`ingest_snapshot`). The other
  databases get the same steps in TypeScript, in one transaction, so a sync is
  still saved whole or not at all. Supabase keeps the function.
- MySQL [commits by itself around table changes](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html),
  so a failed setup can stop half way. Every step must be safe to run again.
- Drivers load only when that kind of database is connected.

Order, one pull request each, every one usable alone:

1. The dialect layer and the snapshot steps in TypeScript, proven on Postgres first.
2. MySQL and MariaDB.
3. SQL Server.
4. SQLite as a file, for a server with a disk.

Alternative considered: rewriting the data layer on an ORM. It would touch about
110 calls in 20 files and still need separate table definitions per database.

## Privacy and security

The rules in [secure-settings.md](secure-settings.md) hold for each kind:
addresses checked once and pinned, certificates verified, the string encrypted
and write-only. Each driver needs that proven again, because each handles
certificates and host names its own way. SQLite opens files only inside the
folder the server names, never a path typed freely.

## Checks

- The same payloads go through the Postgres function and the TypeScript steps
  and must leave identical rows.
- `database-settings-check.ts` runs against each kind in CI, with a real server.
- The finance checks run on each kind, so every figure matches the demo's.

## Open questions

- Oracle and Db2: left out until someone needs one.
- Moving existing data from one database to another.
