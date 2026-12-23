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
  with" lines in commits, pull requests, comments or this file.
- 22 Dec 2026: every feature goes through the test-and-fix loop, keeps its
  documentation current, and ends with its pull request merged through
  `scripts/agents/ship.sh` ([decision 0012](docs/decisions/0012-feature-loop-and-merging.md)).
- 22 Dec 2026: this file remembers the key decisions; add a row under "Key
  decisions" in the pull request that makes one.
- 23 Dec 2026: every pull request that changes the screen shows screenshots, desktop
  and phone, attached to the pull request itself (demo data only).
- 18 Dec 2026: no screenshots or images in the repository.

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

- 23 Dec 2026, **Broker logos and INDmoney.** Each broker row shows the
  broker's real logo (Zerodha from Simple Icons; Groww, INDmoney and Angel One
  from their own sites, picked by the owner), marked as trademarks outside the
  MIT licence. INDmoney connects through its official read-only MCP server,
  on by default; US stocks and deposits are left out for now. INDmoney also
  shows accounts linked from other brokers, so a direct connection wins: its
  linked or unplaced copies of what a connected broker holds are left out and
  named on its connection (slice 0 of the router design, 0016).
- 23 Dec 2026, **one MCP server for every broker, proposed**: Miradhana's own few
  read-only tools over a router, never a pass-through of brokers' tools; off by
  default. Waits for the owner's yes on figures reaching an assistant's provider
  ([0016](docs/decisions/0016-broker-mcp-router.md)).
- 23 Dec 2026, **Every broker has a Connect.** Settings → Brokers is one list,
  one row per broker, and Connect always does something: signs in, opens the
  upload, or says what the install is missing. Zerodha quick connect and Groww
  are on by default ([0015](docs/decisions/0015-sign-in-brokers-on-by-default.md)).
- 23 Dec 2026, **Ask is a full-screen chat with ready-made questions up front**, laid
  out like a chat assistant. Without a model its box finds a ready-made question and
  never pretends to answer free text ([specs/ask-miradhana.md](docs/specs/ask-miradhana.md)).
- 22 Dec 2026, **look**: follow Tapetide's layout logic (ask box on top, question
  chips, rounded cards with a hairline border, small trend lines), never its
  brand. Night is pitch black, Day is white, both with violet and cyan. Replaces
  the white-and-stone look of 18 Dec ([DESIGN.md](DESIGN.md),
  [specs/redesign.md](docs/specs/redesign.md)).
- 22 Dec 2026, **green and red mean profit and loss alone**. Everything else
  (loans, paid bills, targets, errors, categories) uses violet, amber, magenta or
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

- 22 Dec 2026, **Ask Miradhana**: a chat screen for typed and spoken questions.
  Typed questions are built (suggested ones everywhere, free-form with Ollama);
  goals, voice and the hand-over from the find box are next. Plan:
  [specs/ask-miradhana.md](docs/specs/ask-miradhana.md).
- 23 Dec 2026, **broker MCP router**: researched at the owner's request, not built.
  Plan and slices: [specs/broker-mcp-router.md](docs/specs/broker-mcp-router.md).

## Good to know

- Ask box: `src/components/AskBar.tsx` only finds pages and
  existing answers; the chat's hand-over and microphone button go there later.
- INDmoney can list holdings linked from other brokers; count those shares once.
- Numbers taken: decisions up to 0016, migrations up to 0010.
- Groww and Zerodha sign-in haven't been tried with real accounts yet.
