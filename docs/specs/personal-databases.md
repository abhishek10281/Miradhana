# Each invited person's own database

- Status: Shipped (PR #39: cloud databases); localhost through a helper program is planned
- Owner agent: platform
- Last updated: 2026-12-24

## Problem

The owner invites people, and wants each of them to keep their money data in a
database of their own (24 Dec 2026). Miradhana runs the service; it doesn't
store other people's holdings.

## User flow

1. An owner opens Settings → Account → People, types a Google email and presses
   Invite. The invitation is written and opens in Gmail or their mail app, where
   they send it themselves.
2. The invited person signs in with Google and sees "Connect your database first".
3. In Settings → Database they paste a connection string: MySQL, MariaDB or
   Postgres. Miradhana tests it, asks before it creates its tables, and saves the
   string encrypted.
4. From then on everything of theirs is read from and saved to that database.
5. They can replace the connection, or disconnect, which leaves their data where it is.

Owners use the install's own database, as before.

## Screens

- **People** (`InviteSection`): the ready invitation after inviting, and Email
  beside each person to open it again.
- **Connect your database first** (`DatabaseGate`): in place of every page that
  needs data. Settings → Database and Settings → Account still open.
- **Settings → Database** for an invited person (`/settings/my-database`): the
  same panel and form as the owner's, without a SQLite file and Encryption.
- **Your portfolio couldn't be loaded**: when the database doesn't answer.
  The line above says why, and Check your database opens Settings. Overview
  leaves out today's list, because "nothing due" would be a guess.
- Phone (390 px): the same order in one column.

## Data model

Migration `0012_person_databases.sql`: table `person_databases` (`user_id`,
`connection_enc`, `connected_at`), in the install's database only. The same
number exists for MySQL and SQLite. No backfill.

`src/lib/personTables.ts` lists the tables that stay with the install: invites,
connections, sign-ins and other activity, errors, sync token hashes and the
app's own registrations with brokers. Every other table is the person's. A test
fails when a new table isn't placed.

## API

- `GET`, `PUT`, `DELETE /api/me/database` and `POST /api/me/database/test`:
  invited people only (`403` for owners).
- Every route that needs data answers `409` with `needsDatabase` until a
  database is connected, and `503` with the reason when it can't be reached.
- `GET /api/me` adds `ownDatabase` and `needsDatabase`; `GET /api/members` adds `ownDatabases`.

## Logic

- The middleware puts the session's email in a request header and strips that
  header from everything a browser sends. `db()` (`src/lib/db.ts`) sends each query
  for a person's table to the database of that person (`src/lib/personDatabase.ts`).
- Without a known person or a connected database a query is refused. It never
  falls back to the install's database.
- Reads of holdings, SIPs and settings fail when the database doesn't answer
  (`answered` in `src/lib/db.ts`). Before, that looked like an empty portfolio, and a
  sync at that moment could have saved holdings as sold.
- Each server keeps at most 25 people's databases open, two connections each,
  and closes one after five minutes without a query.
- Work with no browser session, such as the Kite sync token, names its person with `asPerson`.
- `MIRADHANA_SHARED_DATABASE=true` keeps everyone in the install's database, for a family that shares one.

## Privacy and security

- The connection string is encrypted as in [secure-settings.md](secure-settings.md),
  bound to the person's row. The password is never sent back or logged.
- Addresses follow the same rules: checked once and pinned, encrypted over the
  internet, private networks only on installs marked private.
- Miradhana's server handles a person's figures while it builds a page. It
  doesn't store them.
- Removing an invite deletes the connection string and shuts the person out;
  their data stays in their database. Deleting the account empties it first.
- Whoever runs the install holds the key, so they could open the strings.

## Checks

- `scripts/agents/people_check.py`, on real Postgres and MySQL in CI, and in
  `npm run verify` when `CHECK_DATABASE_URL` names a server: inviting, the first screen,
  connecting, two people's data kept apart, a forged header, the sync token, a key
  change, a database that can't be reached, deleting an account and removing an invite.
- `scripts/test-person-tables.ts` and `scripts/test-invitation.ts`.

## Open questions

- **A database on someone's own computer, from a hosted Miradhana.** A server on
  the internet can't reach it. Planned: a small helper program on that computer
  that calls out to Miradhana. Until then the form explains it.
- Moving data someone already has into a newly connected database.
