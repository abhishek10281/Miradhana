# 0019. Each SQL database gets its own tables and query writer

- Status: Accepted
- Date: 2026-12-24

## Context

The owner wants to connect any SQL database, not only Postgres (23 Dec 2026).
The app talks to its data through REST calls that a translator turned into
Postgres SQL, with tables made by the Postgres migrations.

## Decision

- The REST call stays the one interface. It is read once (`src/lib/restCall.ts`)
  and each database has a file that writes its own SQL, starting with Postgres
  and MySQL (which covers MariaDB).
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
- One SQL writer with a small dialect: quoting is the easy part. Saving rows,
  reading them back, null order and JSON all differ.

## Consequences

- Schema changes are written once per kind of database.
- MySQL can't undo a table change, so its files must be safe to run again.
- MySQL and MariaDB servers are reached by the host name on their certificate;
  a bare IP address is refused unless encryption is off on a private network.
