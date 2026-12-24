# 0020. Each invited person brings their own database

- Status: Accepted
- Date: 2026-12-24

## Context

The owner invites people to a hosted Miradhana and wants Miradhana to be only
the service: each person's money data belongs in a database they own, reached
by the connection string they paste in Settings.

## Decision

- With Google sign-in on, invited people must connect a MySQL, MariaDB or
  Postgres database before anything of theirs is shown or saved. Owners keep using the
  install's database.
- The install's database keeps invites, activity and each person's encrypted
  connection string, not their holdings or budget.
- The choice of database is made in one place, `db()`, from the session's email.
  A query for a person's table without a person, or without a database, is refused.
- `MIRADHANA_SHARED_DATABASE=true` goes back to one shared database.

## Alternatives considered

- Let people start in the install's database and move later: easier to begin,
  but the install would hold their data, which the owner doesn't want, and
  moving it needs a copy tool that doesn't exist yet.
- Pass the database along as an argument in every query: about 110 calls to
  change, and one forgotten call would use the wrong database. A single place
  that refuses by default is safer.
- One Miradhana per person: works today for people who host it themselves, but
  an invited person shouldn't have to.

## Consequences

- An invited person needs a database before they can start.
- Pages depend on a database Miradhana doesn't run. When it is down, the app
  says so instead of showing zeros.
- A database on someone's own computer can't be reached from a hosted
  Miradhana without a helper on that computer. That is planned next.
- Whoever runs the install can open the connection strings with its key.
