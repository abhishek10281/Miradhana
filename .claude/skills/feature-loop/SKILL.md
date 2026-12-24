---
name: feature-loop
description: The test-and-fix loop every Miradhana feature goes through before its pull request is raised and merged. Design record, failing feature check, build, verify, fix until green, docs, pull request, review, ship. Use for any change to Miradhana, by any agent.
---

# The feature loop

The owner's rules: every feature is tested in this loop before its pull
request, the loop fixes its own bugs, documentation is kept with every
feature, and every feature ends merged.

## 1. Plan the smallest slice that can be checked

One tool, one route, one screen. Name the owning agent (`.claude/agents/`).
Branch from an up-to-date `main`: `git switch -c feat/<short-name> origin/main`.

## 2. Write the design record

Copy `docs/specs/TEMPLATE.md` to `docs/specs/<feature>.md`, fill in every
section (problem, user flow, screens on desktop and phone, data model, API,
logic, privacy and security, checks, open questions) and list it in
`docs/README.md`. Changing an existing feature: update its record instead.
Move the feature's row in `docs/planning/features.md` from Planned to In progress; the
pull request that finishes it turns the row into a ✅ entry.

## 3. Write the feature check first

Add `scripts/agents/features/<feature>.py` with an `async def check(run)` that
uses the feature as a person would, in demo mode: open the page, click and
type, read the API with `run.api(...)`, compare what's on screen with it, and
call `run.problem(...)` for each thing that's wrong. Money features also add
their figures to `finance_money.py`. Run it and watch it fail:

```bash
npm run build && (npx next start -p 3200 &) && sleep 8
npm run features -- 3200 /tmp/features <feature>
```

## 4. Build it

Logic as pure functions in `src/lib/<area>.ts` with unit tests in
`scripts/test-<area>.ts`; UI in `src/components/<module>/` with the tokens in
`DESIGN.md`; routes in `src/app/api/<area>/` behind `requireUser()`; a new
numbered migration if the data model changes.

## 5. Verify, read the failures, fix, repeat

```bash
npm run verify -- <app port>
```

Runs lint, knip, unused CSS, unit tests, the docs check, `npm run dev`, build, the smoke test
of every page and every feature check, at desktop and phone width. For each
failure, read its log (`/tmp/verify-<port>/<step>.log`) and the screenshots
(`/tmp/verify-<port>/screens`, `/features`), find the root cause and fix it.
Look at the screenshots of what you changed even when everything passes.

- Never skip, disable, loosen or delete a test or check to get green. A check
  whose expectation is wrong gets fixed in the same change as the design
  record that explains why.
- Stop after 5 rounds on the same failure and report it with the logs.
- From a terminal, `npm run loop -- <port>` runs this step unattended: it
  verifies, asks Claude Code to fix what failed, and repeats.

## 6. Clean up and document

Delete what the change left unused. Update the docs the change touches (the
`docs` agent's table: design record, api.md, architecture.md, database/schema.md via
`npm run docs:schema`, DESIGN.md, features.md, README). Verify again: the docs
check runs in verify and CI.

## 7. Commit, push, open the pull request

Conventional Commits with a detailed body, as the owner, no AI attribution.
Fill in the template: screenshots of every changed screen, desktop and phone,
attached to the pull request (demo data only, never committed; saying they were
"shared privately" isn't enough; `ship.sh` checks), database changes, API changes, how it was
checked. GitHub takes image attachments only on its web page, from a signed-in
browser; an agent without one hands that step to a session on the owner's computer.

## 8. Review

- Finance sub-agents: `finance` reviews with the finance checks and numbers
  worked by hand.
- Every pull request: the `docs` agent checks the docs.
- Fix what they ask, re-run verify, push.

## 9. Ship

```bash
scripts/agents/ship.sh <number>          # checks once; exit 3 = CI still running
scripts/agents/ship.sh <number> --wait   # waits up to 30 minutes
```

It merges (squash) only when verify passed on exactly the pull request's code,
the pull request targets main with no conflict, and all four CI jobs and the
Vercel preview are green. Exit 1 means something needs fixing: back to step 5.
Merging deploys `main` to production.
