# Architecture decisions

Short records of choices that shape Miradhana, newest last. Add one when a change
picks between real alternatives (a service, a data store, an auth route, a
workflow). Copy `0000-template.md`, take the next number, keep it to a page.
Never edit an accepted decision's reasoning afterwards; write a new one that
supersedes it.

Decisions 0001–0009 were made before Miradhana was split out as its own app
and are kept for their reasoning; where they mention sign-in or Supabase as
required, 0010 makes those optional.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-supabase-server-only.md) | Supabase Postgres, reached only from the server | Accepted |
| [0002](0002-kite-per-user-app.md) | Each user brings their own Kite Connect app | Accepted, extended by 0003 |
| [0003](0003-kite-mcp-quick-connect.md) | Kite quick connect through Kite MCP (no API keys) | Accepted |
| [0004](0004-pull-request-workflow.md) | Pull requests into main; no direct pushes | Accepted, merging changed by 0012 |
| [0005](0005-sip-history-sources.md) | SIP history from saved orders and tradebook imports | Accepted |
| [0006](0006-python-backend.md) | A Python (FastAPI) backend for the data APIs, behind Next.js | Superseded by 0007 |
| [0007](0007-next-js-only.md) | Everything in Next.js; the Python backend kept on a branch | Accepted |
| [0008](0008-python-optimizer-service.md) | A Python service for the portfolio optimizer (partly reverses 0007) | Proposed |
| [0009](0009-fund-data-database.md) | Public fund data in its own Postgres database | Proposed |
| [0010](0010-plug-and-play.md) | Plug and play: modules, data sources and a built-in database | Accepted |
| [0011](0011-brokers.md) | Several brokers, one portfolio, read-only | Accepted |
| [0012](0012-feature-loop-and-merging.md) | A test-and-fix loop for every feature; agents merge through ship.sh | Accepted |
| [0013](0013-ask-tool-calling.md) | Ask Miradhana: an in-app chat that calls read-only tools | Accepted; a hosted model stays Proposed |
| [0014](0014-voice-on-device.md) | Voice questions: speech becomes text on the device | Proposed |
| [0015](0015-sign-in-brokers-on-by-default.md) | Brokers that sign in on their own page are on by default | Accepted |
| [0016](0016-broker-mcp-router.md) | One Miradhana MCP server that routes to the brokers | Accepted, not built |
| [0017](0017-demo-route.md) | The demo lives at `/demo` on the same address as the private app | Accepted |
| [0018](0018-database-in-settings.md) | An owner may set the database in Settings; it is kept encrypted outside the database | Accepted |
| [0019](0019-own-sql-per-database.md) | Each SQL database gets its own tables and query writer | Accepted |
| [0020](0020-personal-databases.md) | Each invited person brings their own database | Accepted |
| [0021](0021-three-addresses.md) | The landing page, the app and the demo each have their own address | Accepted |
