# Any SQL database

- Status: Shipped (PRs #26, #28, #29: Postgres, MySQL, MariaDB and SQLite); SQL Server skipped
- Owner agent: platform
- Last updated: 2026-12-24

## Problem

The owner wants to connect any SQL database in Settings → Database, not only
Postgres, and no MongoDB. Postgres, MySQL 8, MariaDB 10.6 or newer and
SQLite work today; a SQL Server address is refused.

## User flow

As in [secure-settings.md](secure-settings.md). The start of the connection
string says which database it is: `postgresql://`, `mysql://`, `mariadb://`
or `sqlite:` with a file name. Testing, creating tables,
encrypting and disconnecting work the same for each.

## Screens

No new screen. The form starts with a choice of Postgres, MySQL, MariaDB or
SQLite, and shows an example for the one picked; a pasted address picks its own
kind. SQLite asks for a file name instead of a connection string. "Data is kept
in" names the database connected. A kind that isn't ready says so instead of
failing.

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

No new routes. `storage` is `own` for any database by connection string, and
`connection.kind` in `GET /api/settings/database` says which (MariaDB counts as `mysql`).

## Logic

- Every query is one REST call, read by `src/lib/restCall.ts`. Each database
  turns it into its own SQL: `src/lib/postgrest.ts` for Postgres and
  `src/lib/tableRest.ts` for the others, which share everything but a small
  dialect (quoting, replacing rows, converting values, errors). MySQL can't return
  saved rows from the same statement, so it reads and locks them in the same transaction.
- `src/lib/ownDatabase.ts` opens the engine for the connected kind.
- Saving a broker snapshot is a Postgres function (`ingest_snapshot`). The other
  databases get the same steps in TypeScript (`src/lib/snapshotWrites.ts`), in one transaction, so a sync is
  still saved whole or not at all. Supabase keeps the function.
- MySQL [commits by itself around table changes](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html),
  so a failed setup can stop half way. Every step must be safe to run again.
- Drivers load only when that kind of database is connected.

Order, one pull request each, every one usable alone:

1. MySQL and MariaDB, with the snapshot steps in TypeScript (done).
2. SQLite as a file, for a server with a disk (done).

SQL Server was next. The owner skipped it on 24 Dec 2026: testing it needs a real
server under Microsoft's licence, and few people would host this app on one. The
table above keeps what it would need.

Alternative considered: rewriting the data layer on an ORM. It would touch about
110 calls in 20 files and still need separate table definitions per database.

## Privacy and security

The rules in [secure-settings.md](secure-settings.md) hold for each kind:
addresses checked once and pinned, certificates verified, the string encrypted
and write-only. Each driver needs that proven again, because each handles
certificates and host names its own way. SQLite opens files only inside the
folder the server names, never a path typed freely.

## Checks

- `scripts/test-database-tables.ts`: the same tables, columns, required columns and
  primary keys as the Postgres migrations.
- `scripts/test-snapshot-writes.ts`: the same payloads go through the Postgres function and the TypeScript steps
  and must leave identical rows.
- `database-settings-check.ts` runs against each kind in CI, with a real server.
  It copies the demo data in and compares every API answer, before and after
  changes, with the built-in database's (`scripts/agents/database-parity.ts`).

## Open questions

- Oracle and Db2: left out until someone needs one.
- Moving existing data from one database to another.
