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
- 22 Dec 2026: keep this file up to date with relevant context.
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

## In flight

- 22 Dec 2026, **Ask Miradhana**: a chat screen for typed and spoken questions.
  Planned, not built: [specs/ask-miradhana.md](docs/specs/ask-miradhana.md),
  decisions [0013](docs/decisions/0013-ask-tool-calling.md) and
  [0014](docs/decisions/0014-voice-on-device.md). The owner chose a model run
  locally with Ollama (22 Dec); a paid hosted model is the last, optional slice.
  Built in slices: suggested questions, local model, voice.

## Good to know

- Ask box: `src/components/AskBar.tsx` only finds pages and
  existing answers; the chat's hand-over and microphone button go there later.
- Numbers taken: decisions up to 0014, migrations up to 0010.
- Groww and Zerodha sign-in haven't been tried with real accounts yet.
