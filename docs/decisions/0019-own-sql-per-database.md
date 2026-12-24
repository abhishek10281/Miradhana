# 0019. Each SQL database gets its own tables and query writer

- Status: Accepted
- Date: 2026-12-24

## Context

The owner wants to connect any SQL database, not only Postgres (23 Dec 2026).
The app talks to its data through REST calls that a translator turned into
Postgres SQL, with tables made by the Postgres migrations.

## Decision

- The REST call stays the one interface. It is read once (`src/lib/restCall.ts`)
  and then written as SQL twice: `postgrest.ts` for Postgres, which can do it in
  single statements and functions, and `tableRest.ts` for the others, where each
  database (MySQL with MariaDB, SQLite) only brings a small dialect.
- Each database has its own numbered table files in `database/<kind>/`. A new
  Postgres migration that changes tables needs one with the same number there; a
  unit test compares them.
- What Postgres does in functions and triggers (saving a snapshot, the history of
  settings) is done in TypeScript inside one transaction elsewhere.
- A database counts as supported only when CI has run the app on a real server and
  every answer matched the built-in database's.

## Alternatives considered

- An ORM or query builder: it would touch about 110 calls in 20 files and still
  need separate tables per database, for no gain on Supabase.
- One writer for Postgres too: it would give up its functions and triggers, which
  Supabase uses, to save about 90 lines.

## Consequences

- Schema changes are written once per kind of database.
- SQLite runs through Node's own module, so there is no extra package, but it
  needs Node.js 22.13 and prints an "experimental" warning on that version.
- MySQL can't undo a table change, so its files must be safe to run again.
- MySQL and MariaDB servers are reached by the host name on their certificate;
  a bare IP address is refused unless encryption is off on a private network.
