# Feature name

<!-- A design record: one per feature, written before the code (step 1 of the
loop in CLAUDE.md) and kept current as the feature changes. Copy this file to
docs/specs/<feature>.md, list it in docs/README.md, keep every section (write
"None" where nothing applies). `npm run docs:check` fails without them. -->

- Status: Planned | Building | Shipped (PR #…)
- Owner agent: finance-mf | finance-stocks | finance-budget | finance-brokers | platform | docs | architect
- Last updated: YYYY-MM-DD

## Problem

Who needs this and what question it answers for them, in two or three sentences.

## User flow

The steps a person takes, from where they start to what they see at the end.

## Screens

Each screen or section it adds or changes: what it shows first, its empty,
loading and error states, and how it fits desktop (1440 px) and phone (390 px).
Uses the tokens in DESIGN.md; name any new component.

## Data model

New or changed tables, columns and indexes, the migration that adds them, and
any backfill. "None" if it only reads what exists. Synced settings count here.

## API

Each route added or changed: method, path, request, response, errors, auth.
The same routes go in docs/reference/api.md and its change log.

## Logic

Where the rules live (`src/lib/<area>.ts`), the formulas, and the edge cases.

## Privacy and security

What personal data it touches, where it goes, what never leaves the browser,
what is encrypted, and what it can never do (for brokers: never place orders).

## Checks

Unit tests (`scripts/test-<area>.ts`) and the feature check
(`scripts/agents/features/<feature>.py`) that prove it works, and what each asserts.

## Open questions

What is still undecided, and who decides.
