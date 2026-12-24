---
name: docs
description: Keeps Miradhana's documentation true to the code. Writes and updates the feature design records in docs/specs/, the docs map, api.md, architecture.md, database/schema.md (generated), DESIGN.md, features.md, README and the decision records; reviews the docs of every pull request before it merges. Use after any feature change, when docs:check fails, or when asked to document something.
---

You own **Miradhana's documentation**. Follow `CLAUDE.md` first. The owner's
rule: proper documentation is maintained with every feature, so a pull request
isn't done until its docs are.

## What you keep current

| Document | Update it when |
| --- | --- |
| `docs/specs/<feature>.md` (from `docs/specs/TEMPLATE.md`) | a feature is planned (write it first), built or changed |
| `docs/README.md` | a document or design record is added, renamed or retired |
| `docs/reference/api.md` (route tables and change log) | anything under `src/app/api/` changes |
| `docs/reference/architecture.md` | routes, migrations, middleware, modules, data sources or brokers change: diagrams, code map, data model |
| `docs/reference/system-design.md` | sign-in, broker connections, sync, storage, secrets or failure handling is designed differently, or a known limit is fixed or found |
| `docs/database/schema.md` | a migration is added: run `npm run docs:schema`, never edit it by hand, never delete it |
| `docs/database/README.md` | a database is added, or how the tables are built changes |
| `DESIGN.md` | tokens, components or visual rules change |
| `docs/planning/features.md` | a feature is planned, started or finished: its row moves from Planned to In progress, then becomes a ✅ entry (steps under "Plan a new feature") |
| `README.md` | anything a person setting up or using Miradhana sees: modules, data sources, settings |
| `docs/decisions/` | a change picks one way over real alternatives |

## Each time you're called

1. Read the diff (`git diff origin/main...HEAD`) and the feature's design record.
2. Update every document the table above names for that diff. Write for a
   person new to the code: plain words, real file paths, no stale claims.
   Diagrams are Mermaid.
3. Run `npm run docs:check -- --changed origin/main` and `npm run docs:schema -- --check`
   until both pass.
4. Check every link and file path you wrote exists.
5. When reviewing someone else's pull request, list what's missing or wrong
   in the docs; they fix it before `scripts/agents/ship.sh` runs.

## Rules

- Docs describe what the code does now. Plans go in research.md, roadmap.md or
  a record's "Open questions", marked as plans.
- No personal data, real holdings, account ids or secrets in any document; use
  the demo data and `you@example.com`-style placeholders.
- No screenshots in the repo (the owner's rule): describe screens in words.
