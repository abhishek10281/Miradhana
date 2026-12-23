# 0018. An owner may set the database in Settings

- Status: Accepted
- Date: 2026-12-23

## Context

The owner asked to set up brokers and the database's connection string inside
the app, secured the way enterprise applications do it. Until now configuration
came only from environment variables ([0010](0010-plug-and-play.md)), and the
only outside database was Supabase through its API.

## Decision

- An owner can save a Postgres connection string in Settings → Database. It is
  the one setting allowed outside the environment, which always wins over it.
- It is kept in a file outside the database, because it can't be read from the
  database it points to. Envelope encryption protects it and every broker
  secret; the master key stays in the environment, apart from what it protects.
- Only installs with Google sign-in, or ones that say they are private
  (`MIRADHANA_ALLOW_OPEN=true`), may change it. In an open install everyone is
  the owner.
- Hosts without a disk, such as Vercel, use `MIRADHANA_DATABASE_URL`.

## Alternatives considered

- A cloud key service (AWS KMS, Google Cloud KMS, Vault) for the master key:
  the strongest option, but it needs an account and ties a self-hosted app to a
  provider. The stored form names its master key, so one can be added later.
- Saving to Vercel's environment through its API: the app would hold a token
  that can change the whole deployment, worse to lose than the string.
- MongoDB: the owner considered it and chose SQL databases only. The data is
  relational and leans on constraints and transactions.
- Encrypting with the master key directly, as before: a value could be moved
  between rows unnoticed, and nothing told which key sealed it.

## Consequences

- Someone who can read both the server's environment and its files can open the
  secrets. That is the limit of any app that must use them unattended.
- Losing the master key means pasting the connection and signing in to brokers again.
- Data isn't copied when the database changes.
- Only Postgres works so far. The owner wants any SQL database (23 Dec 2026);
  the others need their own dialect of the tables and queries, planned in
  [specs/any-sql-database.md](../specs/any-sql-database.md).
