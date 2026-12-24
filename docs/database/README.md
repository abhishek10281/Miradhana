# Database reference

Start here to understand Miradhana's tables, or to build them on a database
Miradhana hosts itself.

**Never delete [schema.md](schema.md) or `supabase/migrations/`**, whichever
databases are added later. They are the reference the tables are built from.

## What is where

| File | What it is | Changed by |
| --- | --- | --- |
| [schema.md](schema.md) | Every table, column, index and function on Postgres, with a change log by migration. Generated, never edited by hand | `npm run docs:schema` |
| [`supabase/migrations/`](../../supabase/migrations/) | The SQL that builds those tables on Postgres and Supabase, in numbered steps. The source of truth | a new numbered file for each change |
| [`database/mysql/`](../../database/mysql/) | The same tables for MySQL 8 and MariaDB 10.6 or newer | a file with the same number, when tables change |
| [`database/sqlite/`](../../database/sqlite/) | The same tables for a SQLite file | a file with the same number, when tables change |

`npm test -- database-tables` compares the MySQL and SQLite tables with the
Postgres ones. Why each database has its own SQL: [decision 0019](../decisions/0019-own-sql-per-database.md).

## Build the tables on a new database

`db:migrate` runs the files that fit the address, in order, and skips the ones
already applied:

```bash
DATABASE_URL='postgresql://<user>:<password>@<host>:5432/<database>' npm run db:migrate
```

Use a `mysql://`, `mariadb://` or `sqlite:` address for the others. Certificates,
permissions and pointing the app at the database are in
[self-hosting.md](../self-hosting.md#3-hosted-for-several-people).

## Change a table

1. Add the next numbered file in `supabase/migrations/` (safe to run twice, row
   level security on), and one with the same number in `database/mysql/` and
   `database/sqlite/`.
2. Run `npm run docs:schema` and `npm test -- database-tables`.
3. Update [architecture.md](../reference/architecture.md), which CI requires with a migration.
