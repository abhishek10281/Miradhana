# Working on Miradhana with Claude

Rules for any Claude session or subagent in this repo. Human contributors: see
[CONTRIBUTING.md](CONTRIBUTING.md), which these rules follow. Start by reading
[MEMORY.md](MEMORY.md) (the owner's rules, direction, what is in
flight) and update it when one of those changes.

## Non-negotiables

- **Never push to `main`; merge only through `scripts/agents/ship.sh`.** Work on
  a branch and open a pull request. The owner's rule (22 Dec 2026): every
  feature ends with its pull request merged. `ship.sh` squash-merges (which
  deploys to production) only after `npm run verify` passed on the pull
  request's exact code and CI is green; never merge any other way.
- **No AI attribution anywhere**: no `Co-Authored-By: Claude`, no "Generated
  with/by Claude" in commits, merges, pull request text or comments.
  Commit as the owner: `git -c user.name="Abhishek Panicker" -c user.email="abhishek10281@users.noreply.github.com" commit ...`
- **Conventional Commits with a detailed body.** The scope has no commas
  (`feat(finance-budget): ...`). Never rewrite pushed history (no force push).
- **Readable names and documentation.** No single-letter or abbreviated names
  (`user`, not `u`; `response`, not `res`). Every exported function, component,
  type and route handler gets a `/** ... */` comment saying what it is for.
  ESLint (`id-length`, `id-denylist`) enforces this.
- **No personal data in files.** Kite, bank or salary data never goes into the
  repo or the workspace as files (JSON or otherwise); it goes to the owner's
  database through Miradhana's routes, or nowhere.
- **No secrets or personal data in the repo** (use `you@example.com` style
  placeholders). Never type passwords, API keys or tokens into any page.
- **Don't touch production data.** No changes in the live Supabase project;
  migrations are applied by the owner.

## Before opening a pull request

```bash
npm run lint && npm run knip && npm run unused:css && npm test && npm run build
```

Then check the change in a browser in demo mode (`npm run dev` with no
environment variables, see README "Quick start"), including phone width (390 px).

Every pull request fills in the template's three records:

- **Screenshots** of every visible change, desktop (1440 px) and phone (390 px),
  plus "before" when an existing screen is reworked. Demo database only, never
  production. Upload them as **pull request attachments** (GitHub's "Paste,
  drop, or click to add files" in the pull request page, which stores them as
  `github.com/user-attachments/...`) and put the links in the description's
  Screenshots section. Never commit screenshots, to any branch
  (one exception: design pictures the owner asks to keep, in `docs/design/`). Write "No UI
  changes" otherwise.
- **Database changes**: each new migration, the tables, columns and indexes it
  adds, whether it backfills data, and whether it is applied. Run
  `npm run docs:schema` so `docs/database/schema.md` (generated from the migrations)
  matches; CI fails when it doesn't.
- **API changes**: each route added, changed or removed, with method, request,
  response and auth, plus a line in `docs/reference/api.md`'s "Change log". CI fails a
  pull request that changes `src/app/api/` without touching `docs/reference/api.md`.

## Where things go

- Logic: pure functions in `src/lib/<area>.ts`, unit tests in
  `scripts/test-<area>.ts` (`npm test` runs every `scripts/test-*.ts`; `npm test -- <area>` runs one).
- UI: `src/components/<module>/`, one exported component per file; pages in
  `src/app/**/page.tsx` stay thin.
- API: Next.js routes in `src/app/api/<area>/` (everything stays in Next.js; see decision 0007), guarded by `requireUser()`,
  answering for that user only; documented in `docs/reference/api.md`.
- Database: a new numbered file in `supabase/migrations/` (re-runnable,
  `if not exists`, RLS on with no policies, and `grant select, insert, update, delete` to `service_role`). Must also run on plain Postgres. A change to
  tables also needs a file with the same number in `database/mysql/` and `database/sqlite/` (decision 0019; `npm test -- database-tables` compares them).
  Then `npm run docs:schema` to regenerate `docs/database/schema.md`.
- Settings that sync across devices: the zustand store plus `SYNC_KEYS`.
- A new module or data source: `src/lib/modules.ts` / `src/lib/dataSources.ts`
  (the middleware gates its pages and API prefixes), README's "Plug in what you need" tables.
- Configuration comes only from environment variables, read in `src/lib/config.ts`
  (one exception: an owner may save the database connection in Settings, decision 0018);
  every add-on stays optional and the app must keep running with none set.
- Docs in the same pull request: `docs/planning/features.md` (move the feature between Planned,
  In progress and Done; steps under "Plan a new feature"), `docs/planning/research.md`
  (ideas still being worked out; move a decided idea to features.md), `docs/reference/architecture.md`
  (CI requires it when API routes, migrations, middleware, modules or data sources change),
  `docs/reference/api.md`, README when user-facing.

## Harness and loop

Every feature goes through the same test-and-fix loop before its pull request
is raised and merged. The steps, with commands, are in
[.claude/skills/feature-loop/SKILL.md](.claude/skills/feature-loop/SKILL.md):

1. **Plan** the smallest slice that can be checked (one tool, one route, one screen).
2. **Design record**: `docs/specs/<feature>.md` from `docs/specs/TEMPLATE.md`,
   listed in `docs/README.md` (problem, flow, screens, data model, API, logic,
   privacy, checks).
3. **Feature check first**: `scripts/agents/features/<feature>.py` uses the
   feature as a person would in demo mode and compares the screen with the
   API. Watch it fail. Money features add their figures to `finance_money.py`.
4. **Build** it, with unit tests for the logic.
5. **Verify**: `npm run verify -- <app port>` runs lint, knip, the unused-CSS
   check, unit tests, the docs check, `npm run dev`, build, then the smoke test of every page
   and every feature check at desktop and phone width (screenshots in
   `/tmp/verify-<port>/screens` and `/features`).
6. **Read the failures, fix, repeat.** Find the root cause; never skip,
   loosen or delete a check to get green. Look at the screenshots of what you
   changed. Stop after 5 rounds on the same failure and report it.
   `npm run loop -- <port>` runs steps 5 and 6 unattended with Claude Code.
7. **Clean up and document**: delete what the change left unused (knip and
   `npm run unused:css` catch most of it; search for the old names); update
   every doc the change touches (the `docs` agent's table).
8. **Self-review** against this file, commit, push, open the pull request.
9. **Review**: `docs` checks the docs; `finance` reviews finance sub-agents'
   pull requests with the finance checks. Fix what they ask.
10. **Ship**: `scripts/agents/ship.sh <number>` merges once verify passed on the
    pull request's code and CI is green (exit 3: CI still running; exit 1:
    back to step 6).

Guard rails run as Claude Code hooks (`.claude/settings.json`):
`guard-bash.sh` blocks pushes to `main`, force pushes, merges other than
through `ship.sh`, history rewrites and AI attribution; `lint-changed.sh` lints
each file right after it is edited so problems come back immediately.

## Module subagents

Each module area has a subagent in `.claude/agents/`, working on its own branch
with one pull request per change, in the loop above.

```
finance (parent: routes finance work, owns shared finance code, reviews and merges its sub-agents' pull requests)
├── finance-mf         mutual funds, SIPs, plan and insights
├── finance-stocks     stocks and the tradebook
├── finance-budget     budget, spending, net worth, SWP and STP
├── finance-brokers    broker connections (Zerodha, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One), CAS import, read-only rule; keeps integrations current
└── finance-kite-sync  pulls the latest records from Kite (read-only) into the database, on request
architect              researches and plans features that aren't designed yet: design and decision records, in a loop that attacks its own plan; no feature code
docs                   documentation: design records, api, architecture, database, design system; reviews every pull request's docs
platform               self-hosting, modules, data sources, built-in database, the harness (verify, feature checks, loop, ship, CI)
```

Finance sub-agent pull requests are reviewed by `finance`, and every pull
request's docs by `docs`, before `ship.sh` merges them.
New migrations take the next number after the highest in `supabase/migrations/` (`0013` today).

Shared files (`docs/*.md`, `README.md`, `src/lib/store.ts`, `src/lib/syncKeys.ts`,
`src/lib/modules.ts`, `src/components/Nav.tsx`) are edited by several agents:
keep changes small and inside your module's section so merges stay easy.
