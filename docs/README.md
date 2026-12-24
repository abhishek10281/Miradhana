# Miradhana documentation

Where everything about Miradhana is written down. Documentation is part of
every change: a pull request that changes a feature updates its design record
here, and `npm run docs:check` (in `npm run verify` and CI) fails when the
docs fall behind the code. The `docs` agent (.claude/agents/docs.md) keeps
this map and the records current.

## Start here

| Document | What it covers | Kept current by |
| --- | --- | --- |
| [README.md](../README.md) | What Miradhana is, how to run it, which modules and data sources to switch on | every user-facing change |
| [architecture.md](architecture.md) | How the system fits together: sign-in, data flow, modules, brokers, security, delivery, code map (Mermaid diagrams) | changes to routes, migrations, middleware, modules or data sources (CI checks) |
| [database.md](database.md) | Every table, column and index, generated from `supabase/migrations/` | `npm run docs:schema` (CI checks) |
| [api.md](api.md) | Every API route with method, request, response and auth, plus a change log | changes under `src/app/api/` (CI checks) |
| [../DESIGN.md](../DESIGN.md) | The design system: tokens (colour, type, spacing, shape, motion), components, data-visualisation rules | UI changes |
| [design/](design/README.md) | Pictures of designs the owner asked to keep: both landing pages | when the owner asks |
| [features.md](features.md) | Every feature and its status (shipped, planned, needs outside data) | every feature |
| [specs/](specs/TEMPLATE.md) | One design record per feature: problem, flow, screens, data model, API, logic, privacy, checks | every feature (see below) |
| [decisions/](decisions/README.md) | Decisions between real alternatives, with their reasons | when a change picks one way over another |
| [self-hosting.md](self-hosting.md) | Running your own Miradhana with your own database | platform changes |
| [projections.md](projections.md) | How Plan's projections are worked out | changes to the simulator |
| [research.md](research.md) | Ideas still being worked out (decided ones move to features.md) | as ideas come and go |
| [MEMORY.md](../MEMORY.md) | The owner's standing rules, direction and what is in flight: what the other documents don't say | whoever learns it |
| [roadmap.md](roadmap.md) | The longer plan, phase by phase | when a phase starts or ends |
| [../CONTRIBUTING.md](../CONTRIBUTING.md), [../CLAUDE.md](../CLAUDE.md) | How changes are made, the test-and-fix loop, the agents | process changes |

## Feature design records

Written before the code (step 1 of the loop) from [specs/TEMPLATE.md](specs/TEMPLATE.md),
and updated in the same pull request as any change to the feature.

| Record | Feature | Owner agent | Status |
| --- | --- | --- | --- |
| [specs/brokers.md](specs/brokers.md) | Several brokers, one portfolio, broker pills | finance-brokers | Shipped |
| [specs/sign-in.md](specs/sign-in.md) | Google single sign-on, invites, the demo at `/demo`, and what happens when sign-in is half set up | platform | Shipped |
| [specs/cas-import.md](specs/cas-import.md) | CAS statement import: read in the browser, only fund rows leave it | finance-brokers | Shipped |
| [specs/brokers-settings.md](specs/brokers-settings.md) | Settings → Brokers: one list, a Connect for every broker | finance-brokers | Shipped |
| [specs/demo-makes-way.md](specs/demo-makes-way.md) | The demo's made-up stocks and funds go at the first real save | platform | Shipped |
| [specs/secure-settings.md](specs/secure-settings.md) | Settings → Database: your own database by connection string, envelope encryption, key changes | platform | Shipped |
| [specs/landing.md](specs/landing.md) | The public landing page: a working example planner, what the app answers, what it is not | platform | Shipped |
| [specs/any-sql-database.md](specs/any-sql-database.md) | MySQL, MariaDB and SQLite beside Postgres | platform | Shipped |
| [specs/redesign.md](specs/redesign.md) | Ask box on every page, light and pitch-black themes, profit and loss colours, trend lines | platform | Shipped |
| [specs/simpler-screens.md](specs/simpler-screens.md) | Gold and blue theme, money first, calmer warnings, one box deep, long pages split into tabs | platform | Building |
| [specs/broker-mcp-router.md](specs/broker-mcp-router.md) | One MCP server that routes an assistant to your connected brokers (research) | architect, then finance-brokers and platform | Planned |
| [specs/ask-miradhana.md](specs/ask-miradhana.md) | Ask Miradhana: typed and spoken questions about your own data | architect, then platform and finance | Planned |

Features shipped before records existed are described in architecture.md and
features.md; the `docs` agent adds their records as they next change.
