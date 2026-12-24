## What changed

<!-- One or two lines. -->

## Why

## Screenshots

<!--
Required when the pull request changes anything you can see. Desktop (1440 px)
and phone (390 px) of each changed screen, plus "before" when an existing screen
is reworked. Taken against the demo database only, never production
(`npm run verify -- <app port>` saves them in /tmp/verify-<port>/screens and /features).
Paste or drop the images here so GitHub uploads them as attachments; never commit them.
Write "No UI changes" otherwise.
-->

## Database changes

<!--
Write "None", or for each new migration in supabase/migrations/:
- File and what it adds or changes: tables, columns (name, type, default), indexes, functions
- Re-runnable (`if not exists`), RLS on with no policies, runs on plain Postgres
- Backfill or data change, if any, and whether it can be undone
- Applied to production? (the owner applies it from /setup or `npm run db:migrate` before merging)
docs/database/schema.md is generated: run `npm run docs:schema` and commit it.
-->

## API changes

<!--
Write "None", or for each route in src/app/api/ added, changed or removed:
| Method and path | Added / changed / removed | Request | Response | Auth |
Then the matching entry in docs/reference/api.md, including its "Change log".
-->

## How I checked it

- [ ] `npm run verify` passes (lint, knip, unit tests, docs check, build, smoke and feature checks at desktop and phone)
- [ ] Design record in `docs/specs/` written or updated, and listed in `docs/README.md`
- [ ] Feature check in `scripts/agents/features/` added or updated (money figures also in `finance_money.py`)
- [ ] Screenshots attached for every visible change, from the demo database
- [ ] Database changes recorded above and `docs/database/schema.md` regenerated (`npm run docs:schema`)
- [ ] API changes recorded above and in `docs/reference/api.md`
- [ ] No secrets, personal data or `.env` files in the diff
- [ ] Architecture changed? `docs/reference/architecture.md` updated and a decision record added in `docs/decisions/`
