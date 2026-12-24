# Working on Miradhana

`main` is production. Every push to `main` deploys to the production
deployment on Vercel, so nothing goes to `main` directly.

## Flow

1. Branch from an up-to-date `main`:
   `git switch main && git pull && git switch -c feat/<short-name>`
2. Commit with [Conventional Commits](https://www.conventionalcommits.org)
   and a detailed body. No AI co-author or attribution lines.
3. Push the branch: `git push -u origin HEAD`. Vercel builds a **preview
   deployment** for it; the link appears on the pull request.
4. Open a pull request into `main`. CI runs the type-check and lint, the
   unused-code check (knip), unit tests and a build, and checks the commit
   messages and that the architecture doc was updated when it needs to be.
5. Check the preview. When CI is green, **squash and merge**: agents run
   `scripts/agents/ship.sh <number>`, which merges only after `npm run verify`
   passed on the pull request's code and every CI job is green. `main` then
   deploys to production. Every feature ends merged.

Before step 4, every feature goes through the test-and-fix loop in
[CLAUDE.md](CLAUDE.md#harness-and-loop): a design record in `docs/specs/`, a
feature check in `scripts/agents/features/` written first, then
`npm run verify` and fixes until it passes.

## Architecture docs

Keep [docs/reference/architecture.md](docs/reference/architecture.md) current: update it in the same
pull request whenever (CI fails a pull request that touches `src/app/api/`,
`supabase/migrations/`, the middleware or the menu without it) a change adds or rewires a service, data store, sign-in
route, API route group or the release flow (diagrams are Mermaid). When a change
chooses between real alternatives, add a short record in
[docs/decisions/](docs/decisions/README.md).

## Leave nothing unused

A pull request removes what it makes unused: components, functions, exports,
types, CSS classes, tests, docs sections, scripts and dependencies. CI fails on
unused files, exports and dependencies (`npm run knip`) and on unused CSS
classes (`npm run unused:css`); `npm run verify` runs both.

## What every pull request records

The pull request template has three sections to fill in:

- **Screenshots**: desktop (1440 px) and phone (390 px) of every changed
  screen, plus "before" when an existing screen is reworked. Take them against
  the demo database (`npm run verify` saves them in `/tmp/verify-<port>/screens`),
  never production, and upload them as attachments on the pull request page
  (paste or drop them into the description or a comment). Screenshots are never
  committed, to any branch, except design pictures the owner asks to keep in
  `docs/design/`.
- **Database changes**: each migration and the tables, columns and indexes it
  adds. [docs/database/schema.md](docs/database/schema.md) is generated from the migrations
  with `npm run docs:schema`; CI fails when it is out of date.
- **API changes**: each route added, changed or removed, recorded in
  [docs/reference/api.md](docs/reference/api.md) and its Change log; CI fails a pull request that
  changes `src/app/api/` without it.

## Code standards (React + TypeScript)

`npm run lint` (TypeScript + ESLint, zero warnings) and `npm run knip` (no unused
files, exports or dependencies) run in CI.

- **Readable names, always.** Name things for what they hold: `user`,
  `response`, `portfolio`, `fund`, `monthIndex`, never `u`, `r`, `pf`, `f`, `n`.
  No single-letter variables or parameters (loop counters and callbacks
  included; type parameters like `T` are fine), and no abbreviations such as
  `res`, `req`, `msg`, `cur`, `inv`, `tmp`, `val`. ESLint enforces this
  (`id-length`, `id-denylist` in `eslint.config.mjs`).
- **Document what you export.** Every exported function, component, type and
  API route handler has a `/** ... */` comment saying what it is for (not
  restating its name). Explain *why* in comments inside a function only where
  the code can't say it.
- **Pages stay thin.** `src/app/**/page.tsx` arranges sections; each tab or
  panel is a component in `src/components/<module>/`, one exported component per
  file (small private helpers can live alongside).
- **Logic out of components.** Calculations live in `src/lib/*.ts` as pure
  functions with unit tests in `scripts/test-*.ts`; components only render and
  wire state. Server-only code imports `"server-only"`.
- **Hooks rules are errors.** Hooks run before any early return; effect
  dependencies are complete (`react-hooks/exhaustive-deps`).
- **Stable keys.** Never an array index; use an id or a value that identifies
  the row.
- **No `any`.** Type API responses at the boundary.
- **Shared helpers, not copies.** Money, percent and date formatting live in
  `src/lib/format.ts` (`inr`, `inrFull`, `signedInr`, `signedPct`, `fmtDate`,
  `fmtMonth`); category colours in `src/lib/colors.ts`.
- **Accessible by default.** Real buttons and labels, `aria-*` on custom
  controls, visible focus, no information by colour alone.
- **State.** Settings that follow the user across devices go in the zustand
  store and `SYNC_KEYS`; portfolio data comes from `/api/portfolio`, never
  persisted in the browser.

## Browser smoke test

`npm run verify -- <port>` builds the app, starts it in demo mode (no
environment variables: built-in database, demo data, no sign-in) and runs
`scripts/agents/smoke.py`, which opens every page at desktop (1440 px) and
phone (390 px) width. A page must load with no console errors, no crashed
section and no sideways scrolling. Add a new page to `PAGES` in `smoke.py`.

```bash
pip install playwright && python -m playwright install chromium   # once
npm run verify -- 3100
```

`CHROMIUM_PATH` points at an installed Chromium when Playwright's download
isn't available. CI runs the same check in the **Demo-mode smoke test** job.

## Database migrations

- New schema changes go in `supabase/migrations/NNNN_short_name.sql`
  (next number, snake_case), written to be re-runnable (`if not exists`).
- They must also run on plain Postgres (CI applies them to Postgres 16 with
  only `supabase/plain-postgres-roles.sql` first), so avoid Supabase-only features.
- A change to tables also needs a file with the same number in `database/mysql/` and `database/sqlite/`,
  safe to run again because MySQL can't undo a table change; `npm test -- database-tables` compares them.
- Apply them with `DATABASE_URL=... npm run db:migrate` (records each file in
  `schema_migrations`), or in the Supabase SQL editor, **before** merging the pull request
  that needs them, and save the snippet with the same name as the file plus a
  short label, e.g. `0002_kite_mcp - quick connect tables`. Put the file path
  and the date applied in the snippet description. No "Untitled query".
- Never commit personal data to the repo, not even as a one-off import.

## Modules and data sources

Modules are listed in `MODULES` in `src/lib/modules.ts` (route, label, what it
needs, the API prefixes it owns) and data sources in `src/lib/dataSources.ts`.
The middleware turns pages and APIs of modules or sources that are off into a
redirect or a 404. To add one: an entry there, its page, an icon in `Nav.tsx`,
and a row in README's "Plug in what you need" tables.

## Branch names

| Prefix | For |
| --- | --- |
| `feat/` | new features |
| `fix/` | bug fixes |
| `refactor/` | code changes with no behaviour change |
| `style/` | visual or CSS-only changes |
| `docs/` | README, design docs |
| `chore/`, `ci/`, `build/` | tooling, dependencies, CI |
| `hotfix/` | urgent production fixes (still via pull request) |

## Guard rails

- `npm install` points git at `.githooks/` (`git config core.hooksPath .githooks`).
  - `pre-push` refuses pushes to `main`. Emergency only:
    `ALLOW_MAIN_PUSH=1 git push origin main`.
  - `commit-msg` rejects non-conventional subjects, Claude co-author lines and commits
    authored as Claude, merges included. CI runs the same check on every commit.
- The **Strip AI attribution** action removes "Generated by Claude" footers and
  Claude co-author lines from pull request descriptions and comments as soon
  as they are posted.
- GitHub branch protection is free for public repositories and not switched on
  yet. Until then the hooks and CI above are the guard. To switch it on, add a ruleset on `main`:
  require a pull request, require the **CI / Type-check and build** check,
  block force pushes.
