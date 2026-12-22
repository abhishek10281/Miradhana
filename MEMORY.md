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
- 18 Dec 2026: no screenshots or images in the repository.

## Direction

- Miradhana is a plug-and-play planner people host themselves, with their own
  database ([decision 0010](docs/decisions/0010-plug-and-play.md)). It is worded as
  planning and analytics, not advice.
- Several brokers, one portfolio, read-only: it never places orders
  ([specs/brokers.md](docs/specs/brokers.md)).
- Statements (CAS, bank, salary slips) are read in the browser. Keeping the PAN
  off the server matters to the owner ([specs/cas-import.md](docs/specs/cas-import.md)).

## Key decisions

What was decided and why, newest first. The linked record has the detail.

| Date | Decision | Why |
| --- | --- | --- |
| 22 Dec 2026 | Ask Miradhana's free-form answers come from a model run locally with Ollama. A hosted model (Claude API) is optional and waits for the owner ([0013](docs/decisions/0013-ask-tool-calling.md)) | Free, and figures never leave the machine. The public site can't reach a local model, so it answers suggested questions only |
| 22 Dec 2026 | The model only picks read-only tools; Miradhana's code works out and fills in every figure ([0013](docs/decisions/0013-ask-tool-calling.md)) | A model can make amounts up |
| 22 Dec 2026 | Chats aren't saved, and Ask never recommends buying or selling ([design](docs/specs/ask-miradhana.md)) | Privacy; investment advice in India needs SEBI registration |
| 22 Dec 2026 | Voice becomes text on the device, no route takes audio. Proposed ([0014](docs/decisions/0014-voice-on-device.md)) | Recordings shouldn't leave the device |
| 22 Dec 2026 | Agents merge their own pull requests, only through `ship.sh` ([0012](docs/decisions/0012-feature-loop-and-merging.md)) | The owner doesn't want to review each one |
| 22 Dec 2026 | Several brokers, one portfolio, never an order ([0011](docs/decisions/0011-brokers.md)) | One view of everything, without the risk |
| 18 Dec 2026 | Modules, data sources and a built-in database; runs with no settings ([0010](docs/decisions/0010-plug-and-play.md)) | Anyone can try it and host it |
| 16 Dec 2026 | Everything in Next.js, no Python backend ([0007](docs/decisions/0007-next-js-only.md)) | One app to run and deploy |

## In flight

- 22 Dec 2026, **Ask Miradhana**: a chat screen for typed and spoken questions.
  Plan: [specs/ask-miradhana.md](docs/specs/ask-miradhana.md). Built in slices:
  suggested questions, local model, voice.
- 22 Dec 2026, **redesign** of the look, with an ask box on top. `DESIGN.md`
  describes the current look until that merges.

## Good to know

- Ask box: `src/components/AskBar.tsx` (redesign branch) only finds pages and
  existing answers; the chat's hand-over and microphone button go there later.
- Numbers taken: decisions up to 0014, migrations up to 0010.
- Groww and Zerodha sign-in haven't been tried with real accounts yet.
