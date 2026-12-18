# Working on Miradhana with Claude

Rules for any Claude session or subagent in this repo. Human contributors: see
[CONTRIBUTING.md](CONTRIBUTING.md), which these rules follow.

## Non-negotiables

- **Never push to `main` and never merge a pull request.** Work on a branch,
  open a pull request, and leave merging (which deploys to production) to the owner.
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
  Screenshots section. Never commit screenshots, to any branch. Write "No UI
  changes" otherwise.
- **Database changes**: each new migration, the tables, columns and indexes it
  adds, whether it backfills data, and whether it is applied. Run
  `npm run docs:schema` so `docs/database.md` (generated from the migrations)
  matches; CI fails when it doesn't.
- **API changes**: each route added, changed or removed, with method, request,
  response and auth, plus a line in `docs/api.md`'s "Change log". CI fails a
  pull request that changes `src/app/api/` without touching `docs/api.md`.

## Where things go

- Logic: pure functions in `src/lib/<area>.ts`, unit tests in
  `scripts/test-<area>.ts` (`npm test` runs every `scripts/test-*.ts`; `npm test -- <area>` runs one).
- UI: `src/components/<module>/`, one exported component per file; pages in
  `src/app/**/page.tsx` stay thin.
- API: Next.js routes in `src/app/api/<area>/` (everything stays in Next.js; see decision 0007), guarded by `requireUser()`,
  answering for that user only; documented in `docs/api.md`.
- Database: a new numbered file in `supabase/migrations/` (re-runnable,
  `if not exists`, RLS on with no policies). Must also run on plain Postgres.
  Then `npm run docs:schema` to regenerate `docs/database.md`.
- Settings that sync across devices: the zustand store plus `SYNC_KEYS`.
- A new module or data source: `src/lib/modules.ts` / `src/lib/dataSources.ts`
  (the middleware gates its pages and API prefixes), README's "Plug in what you need" tables.
- Configuration comes only from environment variables, read in `src/lib/config.ts`;
  every add-on stays optional and the app must keep running with none set.
- Docs in the same pull request: `docs/features.md` (status), `docs/research.md`
  (ideas still being worked out; move a decided idea to features.md), `docs/architecture.md`
  (CI requires it when API routes, migrations, middleware, modules or data sources change),
  `docs/api.md`, README when user-facing.

## Harness and loop

Every agent works in the same loop until the gate passes:

1. **Plan** the smallest slice that can be checked (one tool, one route).
2. **Build** it, with tests for the logic.
3. **Verify**: `npm run verify -- <app port>` runs lint,
   knip (unused files, exports and dependencies), the unused-CSS check, unit
   tests, build and a browser smoke test of every page at desktop and phone
   width (screenshots in `/tmp/verify-<port>/screens`).
4. **Read the failures, fix, repeat.** Look at the screenshots of what you
   changed. Stop after 5 rounds on the same failure and report it instead of
   looping.
5. **Clean up** what the change left unused, in the same pull request:
   components, functions, exports, types, styles, tests, docs sections,
   scripts, dependencies and settings keys that nothing reads any more.
   Delete them rather than commenting them out or keeping them "just in
   case" (git keeps the history). knip and `npm run unused:css` fail on most
   of these; check the rest by searching for the old names.
6. **Self-review** against this file (names, docs, no secrets, docs updated,
   nothing left unused), then commit, push the branch and open the pull request.
7. **Review**: finance sub-agents' pull requests are reviewed by `finance`;
   fix what it asks, then the owner decides on merging.

Guard rails run as Claude Code hooks (`.claude/settings.json`):
`guard-bash.sh` blocks pushes to `main`, force pushes, merges, history
rewrites and AI attribution; `lint-changed.sh` lints each file right after it
is edited so problems come back immediately.

## Module subagents

Each module area has a subagent in `.claude/agents/`, working on its own branch
with one pull request per change.

```
finance (parent: routes finance work, owns shared finance code, reviews its sub-agents)
├── finance-budget     budget, spending, net worth, SWP and STP
├── finance-mf         mutual funds, SIPs, plan and insights
├── finance-stocks     stocks and the tradebook
└── finance-kite-sync  pulls the latest records from Kite (read-only) into the database
platform               self-hosting, modules, data sources, built-in database
```

Finance sub-agent pull requests are reviewed by `finance` before the owner.
New migrations take the next number after `0009`.

Shared files (`docs/*.md`, `README.md`, `src/lib/store.ts`, `src/lib/syncKeys.ts`,
`src/lib/modules.ts`, `src/components/Nav.tsx`) are edited by several agents:
keep changes small and inside your module's section so merges stay easy.
