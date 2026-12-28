# Miradhana memory

Short, lasting facts that the code and the other documents don't say: what the
owner decided, standing rules, and what is in flight. Read it when you start;
update it in the same pull request when one of these changes. Newest first in
each section, with the date.

This repository is public: no personal data, holdings, account ids, keys or
private links. Details belong in the document each line points to; keep this
file under 100 lines and delete what stops being true.

## Standing rules from the owner

- 22 Dec 2026: no AI watermark anywhere: no co-author, session or "generated
  with" lines in commits, pull requests, comments or this file. 23 Dec 2026: nor may
  Claude be a commit's author, merges included, or GitHub lists it as a contributor;
  set the owner's git name and email before the first commit.
- 22 Dec 2026: every feature goes through the test-and-fix loop, keeps its
  documentation current, and ends with its pull request merged through
  `scripts/agents/ship.sh` ([decision 0012](docs/decisions/0012-feature-loop-and-merging.md)).
- 24 Dec 2026: never delete [docs/database/schema.md](docs/database/schema.md) or `supabase/migrations/`,
  whichever databases are added: they are the reference for building the tables if
  Miradhana hosts a database itself. How to: [docs/database/](docs/database/README.md).
- 24 Dec 2026: docs live in folders (planning, reference, database, specs, decisions);
  the map is [docs/README.md](docs/README.md). Nothing new goes loose in `docs/`.
- 24 Dec 2026: keep a [system design document](docs/reference/system-design.md) covering sign-in,
  broker connections and the like; update it when their design changes.
- 24 Dec 2026: features.md marks what is done and always has a place to plan what's
  next ([Planned](docs/planning/features.md#planned)).
- 22 Dec 2026: this file remembers the key decisions; add a row under "Key
  decisions" in the pull request that makes one.
- 23 Dec 2026: every pull request that changes the screen shows screenshots, desktop
  and phone, attached to the pull request itself (demo data only).
- 18 Dec 2026: no screenshots or images in the repository. One exception since 24 Dec 2026: design
  pictures the owner asks to keep go in [docs/design/](docs/design/README.md) (both landing page designs are there).

## Direction

- Miradhana is a plug-and-play planner people host themselves, with their own
  database ([decision 0010](docs/decisions/0010-plug-and-play.md)). It is worded as
  planning and analytics, not advice.
- Several brokers, one portfolio, read-only: it never places orders
  ([specs/brokers.md](docs/specs/brokers.md)). Since 22 Dec 2026 every broker
  connector lives on its own page, Settings → Brokers (`/settings/brokers`),
  listed whether or not the install switches it on
  ([specs/brokers-settings.md](docs/specs/brokers-settings.md)).
- Statements (CAS, bank, salary slips) are read in the browser. Keeping the PAN
  off the server matters to the owner ([specs/cas-import.md](docs/specs/cas-import.md)).

## Key decisions

- 24 Dec 2026, **stay within Vercel's free plan**: at most 12 functions a deployment. Code that opens a folder
  named by a setting made the tracer pack the whole build cache into every function; `npm run traces:check`
  (in verify and CI) stops that coming back.
- 24 Dec 2026, **each invited person brings their own database**, asked for by the owner: Miradhana runs
  the service, and its database keeps only invites, activity and encrypted connections. Nothing
  is saved until a person connects one ([0020](docs/decisions/0020-personal-databases.md)). Next, approved
  the same day: a helper program so a database on someone's own computer works from a hosted
  Miradhana, starting with a speed trial ([specs/personal-databases.md](docs/specs/personal-databases.md)).
- 26 Dec 2026, **the landing page's cards on every page**, asked for by the owner: white cards on a
  cream page by day, and each page's lead figures on that part's own colour
  ([specs/coloured-cards.md](docs/specs/coloured-cards.md)).
- 24 Dec 2026, **three addresses**, asked for by the owner: `/` is always the landing page (`/welcome`
  leads there), a signed-in person's app starts at `/overview`, and the demo at `/demo/overview`
  with its other pages under `/demo`. Inside the app link with `AppLink`, never Next's `Link`,
  or a demo visitor drops out ([0021](docs/decisions/0021-three-addresses.md)).
- 24 Dec 2026, **a public landing page** at `/`, asked for by the owner. It presents Miradhana as a
  planner, says it isn't registered with SEBI, and never promises a return: every projection
  on it uses a return the visitor picks, beside the figure with no return. The owner chose the coloured cards over the horizon design, and asked
  for the sun that gets happier or angrier with the numbers, giggles at the best returns and turns red and explodes at really low ones ([specs/landing.md](docs/specs/landing.md)).
- 24 Dec 2026, **the logo is the owner's**: sun, star and two horizon lines, MIRADHANA in
  capitals, tagline "The future over the ground", with its own three colours
  ([DESIGN.md](DESIGN.md), Logo).
- 23 Dec 2026, **one address: the demo is at `/demo`, your own money is behind sign-in.**
  The owner chose this over a second private site. The demo has its own in-memory
  database and is read-only ([0017](docs/decisions/0017-demo-route.md)).
- 23 Dec 2026, **sign-in is single sign-on with Google**, asked for by the owner.
  Half set up, the app locks instead of opening. "Sign in, connect, then switch the
  demo off" as one path is on the feature list, not built
  ([specs/sign-in.md](docs/specs/sign-in.md)). Since 24 Dec 2026 there is no
  separate sign-in page, at the owner's request: Google opens in a pop-up from the landing page.
- 23 Dec 2026, **brokers and the database are set up in the app, encrypted**, at the
  owner's request. The database connection is the one setting that may live outside
  the environment: in an encrypted file, only on installs with sign-in or marked
  private ([0018](docs/decisions/0018-database-in-settings.md)).
- 23 Dec 2026: SQL databases only, no MongoDB, and any SQL database. Postgres, MySQL,
  MariaDB and SQLite work; the owner skipped SQL Server (24 Dec 2026)
  ([0019](docs/decisions/0019-own-sql-per-database.md), [specs/any-sql-database.md](docs/specs/any-sql-database.md)).
- 23 Dec 2026, **The demo makes way for real data.** The owner asked to drop
  the demo's stocks and funds so the broker connectors are what he sees. The
  first real save, outside the public demo, deletes exactly what the seed wrote
  for stocks and funds (snapshots, SIPs, orders, SWP/STP, trades); so does
  starting with `demo` off. Budget and settings stay
  ([specs/demo-makes-way.md](docs/specs/demo-makes-way.md)).
- 23 Dec 2026, **gold and blue**, picked by the owner over electric blue and black
  and white. Gold is for actions only; key figures are plain text. Replaces violet
  and cyan ([DESIGN.md](DESIGN.md)).
- 23 Dec 2026, **simpler screens**: money first on Overview, one line about the broker
  connection, warnings as a plain list, one box deep, and long pages split into tabs
  ([specs/simpler-screens.md](docs/specs/simpler-screens.md)).
- 23 Dec 2026, **one MCP server for every broker, to be built later**: Miradhana's own
  few read-only tools over a router, never a pass-through of brokers' tools, run
  from its own screen and from Claude. Don't build until the owner says so
  ([0016](docs/decisions/0016-broker-mcp-router.md)).
- 23 Dec 2026, **Every broker has a Connect.** Settings → Brokers is one list,
  one row per broker, and Connect always does something: signs in, opens the
  upload, or says what the install is missing. Zerodha quick connect and INDmoney
  are on by default ([0015](docs/decisions/0015-sign-in-brokers-on-by-default.md)).
- 23 Dec 2026, **Ask is a full-screen chat with ready-made questions up front**, laid
  out like a chat assistant. Without a model its box finds a ready-made question and
  never pretends to answer free text ([specs/ask-miradhana.md](docs/specs/ask-miradhana.md)).
- 22 Dec 2026, **look**: follow Tapetide's layout logic (ask box on top, question
  chips, rounded cards with a hairline border, small trend lines), never its
  brand. Night is pitch black, Day is white. Replaces
  the white-and-stone look of 18 Dec ([DESIGN.md](DESIGN.md),
  [specs/redesign.md](docs/specs/redesign.md)).
- 22 Dec 2026, **green and red mean profit and loss alone**. Everything else
  (loans, paid bills, targets, errors, categories) uses plain text, orange, magenta or
  the data colours; `scripts/test-theme.ts` enforces it.
- 22 Dec 2026, **the ask box finds, it doesn't chat**: free-form questions belong
  to Ask Miradhana, and nothing typed goes into an address.
- 22 Dec 2026, **Ask runs on a local model** (Ollama), so it is free and figures
  never leave the machine. A hosted model is optional and waits for the owner;
  until then the public site answers suggested questions only
  ([0013](docs/decisions/0013-ask-tool-calling.md)).
- 22 Dec 2026, **the model never supplies a number**: it picks read-only tools and
  Miradhana's code fills in every figure ([0013](docs/decisions/0013-ask-tool-calling.md)).
- 22 Dec 2026, **chats aren't saved, and Ask never says buy or sell**: privacy, and
  advice in India needs SEBI registration ([specs/ask-miradhana.md](docs/specs/ask-miradhana.md)).
- 22 Dec 2026, **voice becomes text on the device**; no route takes audio. Proposed
  ([0014](docs/decisions/0014-voice-on-device.md)).
- 22 Dec 2026, **agents merge their own pull requests**, only through `ship.sh`
  ([0012](docs/decisions/0012-feature-loop-and-merging.md)).
- 22 Dec 2026, **several brokers, one portfolio, never an order**
  ([0011](docs/decisions/0011-brokers.md)).
- 18 Dec 2026, **modules, data sources and a built-in database**, so it runs with no
  settings ([0010](docs/decisions/0010-plug-and-play.md)).
- 16 Dec 2026, **everything in Next.js**, no Python backend
  ([0007](docs/decisions/0007-next-js-only.md)).

## In flight

What is in progress, planned and waiting for the owner is in
[docs/planning/features.md](docs/planning/features.md#in-progress), not here.

## Good to know

- Ask box: `src/components/AskBar.tsx` only finds pages and
  existing answers; the chat's hand-over and microphone button go there later.
- INDmoney can list holdings linked from other brokers; count those shares once.
- INDmoney only registers addresses it has approved: `localhost` works,
  `miradhana.vercel.app` was refused on 26 Dec 2026. Upstox, FYERS and Dhan
  accept it, so they sign in too (the owner asked for them that day).
- 28 Dec 2026, the owner asked for broker sign-ins in a pop-up. It doesn't get past
  Groww or INDmoney, which refuse the return address itself; never use another
  app's client id to get around that.
- Numbers taken: decisions up to 0020, migrations up to 0013.
- Groww's sign-in refuses Miradhana ("Invalid redirect URL", 25 Dec 2026): its Connect uploads
  the stock statement Groww gives you instead, read in the browser. The layout comes from public importers, not from a real file yet. Zerodha hasn't connected a real account yet.
