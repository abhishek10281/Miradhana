# Ask Miradhana: typed and spoken questions

- Status: Typed questions shipped (PRs #11, #12; slices 1 and 2 without goals, tax and rebalancing); voice, goals and the ask box on other pages planned. Decisions [0013](../decisions/0013-ask-tool-calling.md) and [0014](../decisions/0014-voice-on-device.md)
- Owner agent: architect (this plan), then platform (route, engines, screen) with finance (tools and their figures)
- Last updated: 2026-12-23

## Problem

Miradhana holds the answers to "how much did I spend on food in November?" or
"what SIP gets me to ₹1 Cr by 2035?", but finding them means knowing which
page to open. The owner wants a chat screen where he types or says the
question and gets the answer from his own data, with the figures behind it.

It explains and calculates. It does not recommend buying or selling a security
and it cannot change anything.

## User flow

1. Open **Ask** from the menu, or type into the ask box on another page, which
   opens Ask with the question filled in.
2. Pick a topic and tap a ready-made question, type one, or press the microphone and speak.
   Spoken words appear in the box, to be corrected before sending.
3. With a model on the same machine, nothing more is asked. With a hosted
   model, the first free-form question shows what will be sent to the provider
   and asks for agreement. Suggested questions never need it.
4. The screen says what is being looked up ("Reading November's budget"), then
   the answer appears sentence by sentence, with the figures used listed
   underneath, each with its date and a link to its page.
5. Ask a follow-up ("and October?"). **New chat** clears the screen.

## Screens

**`/ask`** (`AskChat`), a full-screen chat (the owner's ask, 23 Dec 2026). It
fills the window beside the menu: a slim top row with **New chat**, the
conversation, which scrolls by itself, and the question box fixed at the bottom.

- **Empty** (`AskStart`): "What do you want to know about your money?", topic
  chips (Popular, Portfolio, Returns, SIPs, Spending, Stocks) and the topic's
  ready-made questions as buttons; a tap asks one. 24 in all, only for modules
  that are on; eight are under Popular.
- **Question box** (`AskBox`): a growing text field and a round Ask button,
  which becomes Stop while an answer is on its way. Enter sends, Shift+Enter
  adds a line. At most 500 characters. A microphone button comes with voice.
  **Without a model** the box finds instead: it lists the ready-made questions
  that fit what is typed, Enter asks the marked one, and it says when none fits.
- **Answer** (`AskAnswer`): the question in a bubble on the right, the answer as
  plain text on the left; **Figures used** is folded below it: label, value,
  "as of" date, page link.
- **Next questions**: up to four not asked yet, the last one's topic first, as
  chips above the box.
- **Listening**: the button shows a stop icon and the word "Listening"; words
  appear as they are recognised; Escape stops.
- **Agreement** (`AskConsent`): who receives the question, what is sent, what
  isn't, how long it is kept, **Agree** and **Only suggested questions**. A
  link on `/ask` opens it again to withdraw.
- **States**: looking up; no data yet (says what to connect); not something it
  can answer (offers the nearest suggestions); daily limit reached; provider
  not answering (the question stays in the box, with Try again); AI off
  (suggested questions only, and why).
- **Desktop (1440 px)**: one centred column, box fixed at the bottom.
  **Phone (390 px)**: full width, box above the tab bar and the keyboard,
  44 px targets, figures as two-line rows. Ask is last in the menu, so it sits
  under **More**; the ask box on every page is the quick way in.
- **Accessibility**: answers are announced politely once per sentence, not per
  letter; focus stays in the box; listening is never shown by colour alone.

## Architecture

```mermaid
flowchart LR
  subgraph device["The person's device"]
    speech["Browser speech recognition<br/>on-device only"]
    keyboard["Keyboard, or its own<br/>microphone"]
    box["Question box<br/>read and corrected here"]
    answer["Answer + Figures used"]
  end
  subgraph server["Miradhana (Next.js)"]
    route["POST /api/ask<br/>requireUser · agreement · daily caps<br/>scrub question"]
    pick{"engine"}
    builtin["builtin<br/>suggested questions"]
    model["local or claude<br/>one tool loop, 4 rounds at most"]
    tools["read-only tools<br/>src/lib/askTools.ts"]
    lib["existing functions<br/>financeDb · budget · goalSimulator · …"]
    check["figure check<br/>fills in numbers, drops made-up ones"]
  end
  db[("Database")]
  ollama["Ollama on this machine<br/>(local engine)"]
  provider["Claude API<br/>(claude engine, optional)"]

  speech --> box
  keyboard --> box
  box -->|text only| route --> pick
  pick --> builtin --> tools
  pick --> model
  model <-->|question, tool list,<br/>tool results| ollama
  model <-->|the same, scrubbed,<br/>after agreement| provider
  model --> tools
  tools --> lib --> db
  builtin --> check
  model --> check --> answer
```

One free-form question (`local` skips the agreement and the caps):

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant R as /api/ask
  participant M as Model (Ollama or Claude API)
  participant T as Tools (this user only)
  P->>R: question + last 6 questions and answers
  R->>R: who is it, agreed?, under the caps?, scrub
  R->>M: rules + tool list + question
  M-->>R: call get_budget_month("2026-11")
  R->>R: check the name and arguments
  R->>T: run it for the signed-in person
  T-->>R: figures, each with an id, value, label, date
  R-->>P: status: "Reading November's budget"
  R->>M: figures
  M-->>R: "You spent [[food_2026_11]] on food in November."
  R->>R: fill in ₹ values, check for stray numbers
  R-->>P: sentence, then Figures used
```

### Why the numbers can be trusted

1. Tools return **figures**: `{ id, label, value, unit, asOf, href }`, computed
   by the same functions the pages use. `unit` is rupees, percent, count, month,
   date or name (plain text), each with its own formatter (`inr` and `inrFull` do rupees only).
2. The model writes `[[id]]` wherever a figure, a fund or a stock name goes. The
   server swaps in the formatted value after the check. An unknown id fails the
   sentence.
3. Outside those tokens a sentence may hold no digits, except a month and year
   or a financial year that a tool returned, and no number words ("fifty
   thousand", "half", "doubled"). That includes numbers from the person's own
   question: a goal's target comes back from the tool as a figure, and any
   other amount isn't repeated.
   A value or name copied exactly as the tool wrote it counts as that figure,
   because small models do that instead of writing the id. Sentences that tell
   someone to buy or sell fail too.
4. A failed sentence is left out, with a following one that leans on it ("It
   includes..."). If the answer has none left, the person sees
   the figures with "Here is what I found" instead of prose.

Answers are in English at first, because the number-word check is per language;
questions may be mixed. This keeps made-up amounts off the screen. It can't
stop a true figure being described wrongly ("yes" for "no"), which is what the
question set under Checks measures.

### Engines

| | `builtin` | `local` | `claude` |
| --- | --- | --- | --- |
| Needs | nothing | [Ollama](https://docs.ollama.com/api/chat.md) and a model that can call tools, on the same machine or private network | `ANTHROPIC_API_KEY`, Google sign-in (or an explicit opt-in), a lasting database, the person's agreement |
| Answers | the suggested questions, each tied to one tool and a sentence template | free-form questions and follow-ups | free-form questions and follow-ups |
| Data leaves the machine | no | no | yes, see Privacy |
| Costs | nothing | nothing per question; memory and disk | see below |
| Used by | public demo, CI, every install by default | self-hosted on your own computer | hosted installs, if the owner chooses to pay |

`MIRADHANA_ASK_ENGINE` picks one; suggested questions work with all three.
`local` can't work on Vercel, which can't reach the owner's computer.

`local` and `claude` share one hand-written tool loop (`src/lib/askLoop.ts`),
because every tool call is checked and counted before it runs. Each engine is
only an adapter that sends messages and returns text and tool calls. Earlier
questions and answers go in as the conversation they were, with their
look-ups. The page sends back only which tools were used and with what
arguments; the server checks them and runs the last 3 again, so a browser
can't forge a tool result. (Quoting earlier turns as text was tried first: with
qwen3:14b, 1 of 4 test follow-ups looked up the right month, against 4 of 4 with
the earlier look-up in the conversation.)

- **`local`** calls Ollama's `/api/chat` with `tools`. It refuses to start
  when the address isn't this machine or a private network, or when the model
  is one of Ollama's cloud models (a name ending in `cloud`), because those
  would send figures away under a "local" label. The context size is set on
  each request, since a small default would silently cut the tool list off.
- **`claude`** uses the official `@anthropic-ai/sdk`: low effort (Haiku 5.5
  thinks by default), streaming, the rules and tool list cached as an
  unchanging prefix, no forced tool choice. It handles `refusal`, `max_tokens`
  and rate-limit answers as their own states. Within one question the model's
  messages go back unchanged, thinking blocks included.

### Which model

**Local.** Start with the largest tool-calling model that fits: `qwen3:4b` for
8 GB of memory, `qwen3:8b` for 16 GB, `qwen3:14b` for 24 GB. These are starting
points, not measurements; the question set decides.

**Hosted.** Estimate for one question: three requests, about 14,500 input and 1,000 output
tokens in total, no caching. Prices from the
[pricing page](https://platform.claude.com/docs/en/about-claude/pricing), checked
22 December 2026. Haiku's price is for prompts up to 100,000 tokens (five times
that above); the limits below keep every request well under it.

| Model | Input / output per million | One question | 100 questions |
| --- | --- | --- | --- |
| Claude Haiku 5.5 (start here) | $0.10 / $0.50 | about $0.002 | about $0.20 |
| Claude Sonnet 5.6 | $2 / $10 | about $0.04 | about $4 |
| Claude Opus 5.6 | $4 / $20 | about $0.08 | about $8 |

The arithmetic is done by Miradhana, so the model only has to pick tools and
write short sentences. For `claude`, start with Haiku 5.5 and move up only if it misses the
bar under Checks. Token counts are guesses until slice 2 measures them.

**Limits per question**, enforced by the server: body 16 KB, question 500
characters, 6 earlier pairs with each answer cut to 1,000 characters, 4
requests to the model, 8 tool calls, 6,000 characters per tool result, 2,000
output tokens per request, 60 seconds (`local`: 1,000 tokens and 180 seconds,
because the first question may wait for the model to load). Worst case by estimate: 4 requests of
about 29,000 input tokens plus 8,000 output, or **about $0.016 with Haiku
5.5**. At the default 200 questions a day that is about $3 a day, so the
owner should also set a monthly limit in the Claude Console.

## Data model

None for `builtin` and `local`. `claude` adds one migration (next free number),
RLS on with no policies:

- `ask_usage`: `user_id`, `day`, `questions`, `input_tokens`, `output_tokens`,
  `updated_at`; primary key `(user_id, day)`. No question or answer text.
- `ask_install_usage`: `day` (primary key), `questions`. Install-wide, no person
  in it.
- `take_ask_question(p_user, p_day, p_user_limit, p_install_limit)`: a function
  that raises both counts in one transaction, install row first so its lock
  makes parallel requests queue, and answers false without counting when either
  limit is reached. Called with `rpc`, as `ingest_snapshot` is, before the model.
- `ask_consent`: `user_id` (primary key), `version`, `agreed_at`. Written only by
  the consent route with the server's clock. Not a synced setting: those save a
  second late and take any value the browser sends. A new version asks again.

Export and deletion pick up the two tables with a `user_id` by themselves.

Chats live in the page's memory and are gone on reload or **New chat**.

Settings, all optional, read in `src/lib/config.ts`:

| Variable | Default | What it does |
| --- | --- | --- |
| `MIRADHANA_ASK_ENGINE` | `builtin` | `builtin`, `local` or `claude` |
| `MIRADHANA_ASK_MODEL` | `qwen3:8b` for `local`, `claude-haiku-5-5` for `claude` | the model |
| `MIRADHANA_OLLAMA_URL` | `http://127.0.0.1:11434` | where Ollama listens |
| `ANTHROPIC_API_KEY` | unset | needed by `claude`; server only |
| `MIRADHANA_ASK_OPEN` | unset | `true` allows `claude` without sign-in, for a private machine |
| `MIRADHANA_ASK_DAILY_LIMIT` | 50 | `claude` questions a day per person |
| `MIRADHANA_ASK_INSTALL_LIMIT` | 200 | the same for the whole install |

`claude` stays off, even with a key set, when any of these holds, and `/setup`
says which:

- nobody signs in (`accessMode()` is `open`) and `MIRADHANA_ASK_OPEN` isn't
  `true`: every visitor would be the same local owner spending the same key;
- storage is `memory`: the caps would reset with every restart and differ
  between server instances;
- the install is demo-only (`demoOnly` in `src/lib/brokers.ts`), whatever the
  other settings say.

## API

All belong to the new `ask` module (`/ask`, `api: ["/api/ask"]`). When it is off
they answer `404` and the page goes home, as for every module.

| Method and path | Request | Response | Auth |
| --- | --- | --- | --- |
| GET `/api/ask` | none | `{ engine, model, problem, suggestions: [{ id, text, topic, popular }] }`; `claude` adds `agreed` and `left` | signed-in user |
| POST `/api/ask` | `{ question }` or `{ suggestion }`, plus `history: [{ question, answer, lookUps: [{ name, input }] }]` (6 at most) | a `text/event-stream`: `status` `{ text }`, `sentence` `{ text }`, `lookUps` `[{ name, input }]`, `figures` `[{ id, label, value, unit, asOf, href }]`, `done` `{ left }`, `error` `{ code }` | signed-in user |
| PUT / DELETE `/api/ask/consent` | `{ version }` / none | `{ agreed }`: agree to the version shown, or withdraw | signed-in user |

Errors before the stream starts: `400` empty or over 500 characters, `403` not
agreed yet or no model here, `413` too large, `415` not JSON, `429` daily
limit reached. A model that doesn't answer ends the stream with
`error` `model_unavailable`. POST, PUT and DELETE also refuse a request whose `Origin` is another site.

## Logic

New: `src/lib/askAnswers.ts` (pure: suggestions, scrubbing, figure check, sentence
splitting), `src/lib/askTools.ts` (server: tool list and runners),
`src/lib/askLoop.ts` (server: the loop), `src/lib/askOllama.ts` and
`src/lib/askClaude.ts` (adapters), `src/lib/askClient.ts` (browser), `src/lib/askUsageDb.ts`,
`src/lib/speech.ts` (browser), `src/components/ask/`.

Each tool has a strict argument schema and takes the person from the session,
never from the model. A tool isn't offered when its module is off for the
install or hidden by the person (`hiddenModules`). `loadState` and
`loadPortfolio` in `src/lib/financeDb.ts` are private today and get exported, so
tools see the same SIP amounts (with the person's own edits) as the pages.

| Tool | Answers | Built on | Module |
| --- | --- | --- | --- |
| `get_portfolio(broker?, category?)` | what I hold, put in, worth, gain | `loadPortfolio` | any |
| `get_net_worth()` | owned minus owed | `financeNetWorth` | any |
| `get_returns(holding?)` | gain and XIRR | `financeInsights` | insights |
| `get_sips()` | running SIPs, missed ones | `loadPortfolio`, `financeInsights().sipChecks` | any |
| `get_rebalancing()` | drift from my own target | `financeInsights` | insights |
| `plan_sip_needed(target, by_month, return?)` | SIP needed for a goal, or why there is none | `goalInputsFor`, `simulateGoal` | plan |
| `plan_reach(target, monthly_sip?, return?)` | when a goal is reached | `goalInputsFor`, `simulateReach` | plan |
| `get_budget_month(month)` | salary, spent, left, by category | `loadBudget`, `summariseMonth` | budget |
| `get_stocks()` | concentration and movers | `stocksInsights` | stocks |
| `get_stock_gains(fy)` | realised and unrealised gains | `stockTaxForYear` | stocks |
| `explain(topic)` | how a figure is worked out | fixed text per topic | any |

- **Goals** must match the Plan page. Its inputs (step-ups, phases, single
  months, lump sum, start month, returns) are put together inside
  `SipPlanner.tsx` today. They first move into one pure function,
  `goalInputsFor(question, funds, sipPlan, sim, today)`, used by both the page
  and the tools. `question` is `need` or `reach`, because Plan answers them
  differently: `reach` ignores a saved lump sum and later start. The server's
  saved state gains `sipPlan`, read through `normalizeSipPlan`. With no return
  given, each tool uses the default its Plan question uses. Goals start from the money put in, never today's value (the
  finance rule). The return, step-up, lump sum, start month
  and any saved changes used come back as figures.
- **Income tax** for the year is put together in the browser today
  (`TaxYear.tsx`, `useTaxGains`). It gets a tool only once that moves into a
  shared server function; until then Ask links to the Tax page.
- **Budget** must be read without writing. `loadBudget` adds the default items
  for a person who has none, so the tool passes a new option that skips that
  and answers "no budget set up yet". A month missing from `dataMonths` is "no
  data", not ₹0 spent.
- **Follow-ups** ("and October?") are worked out by the model from the earlier
  answer and its look-up, which is run again.
- **Amounts** like "1 crore" or "50 lakh" are turned into rupees by the model
  and shown back as a figure ("Target ₹1,00,00,000"), so a misheard one is seen.
- **Dates**: one "today" in India's time zone is worked out per request and
  passed to every function that takes it. Helpers that read the server's clock
  (`todayISO`, `monthsUntilMonth`) would be a day behind until 05:30 on a UTC
  host. The model gets the same date, after the cached prefix.
- **Old data**: every figure carries its `asOf`; the answer says so when the
  latest snapshot is more than 7 days old. Movers are left out unless the
  snapshot is from today.
- **Voice** (`speech.ts`): `SpeechRecognition.available({ langs, processLocally:
  true, quality: "dictation" })`, then install the pack after asking, then
  start with `processLocally = true`. Anything else means the keyboard's
  microphone. Fund names and words like "lakh" and "SIP" are passed as hint
  phrases, on-device only.

## Privacy and security

**What leaves, and where to**

| | Suggested question, or `local` | `claude` |
| --- | --- | --- |
| The question's words | stay on the machine running Miradhana | Anthropic |
| Figures the tools return: holdings, net worth, loans, salary, spending by category, fund and stock names | stay | Anthropic, only those the question needs |
| Name, e-mail, PAN, folio, account numbers, broker tokens | never in a tool's output | never in a tool's output |
| Statement lines, payees, salary slips | never in a tool's output | never in a tool's output |
| Voice recording | never reaches Miradhana | never reaches Miradhana |

Scrubbing applies to both. With `local` the person's own asset names stay as they
are, because nothing leaves; the labels below come with `claude`.

- **Retention** (checked 22 December 2026): Anthropic deletes API inputs and
  outputs within 30 days, but keeps those flagged for breaking its usage policy
  for up to 2 years
  ([policy](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)).
  Its [API retention page](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
  says retained data isn't used for training without permission. Opus 5.6
  always needs the 30 days; Haiku 5.5 isn't on that list. The agreement screen
  says this in plain words.
- **Built by allowlist**: each tool copies named fields into its result, so a
  new database column can't leak by default. `savedHoldings` carries the folio;
  the tools leave it out.
- **Own names stay home**: assets and budget items go in by kind ("Loan A",
  "Home cost B"). Those names are swapped for the labels in the question and in
  every earlier question and answer before sending, and swapped back after the
  figure check. Labels follow the saved order, so they stay the same in a chat.
- **Scrubbing**: PAN-shaped strings, e-mail addresses, Indian mobile numbers
  and account-like numbers of 11 digits or more are removed from the question,
  the history and every string in a tool result (a fund name from a CSV is free
  text). Numbers written as money (after ₹ or Rs, or before lakh or crore) are
  kept; a bare 10-digit number starting with 6 to 9 is treated as a phone. This
  is a safety net: a person can still type something private, and the screen
  says so.
- **Hostile text** in a fund or stock name could try to steer the model
  ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)).
  The limits don't depend on the model behaving: tools only read, only for this
  person; there is no web, file or write tool; the answer is shown as plain
  text with no links, images or HTML from the model.
- **Not advice**: selling investment advice in India needs SEBI registration,
  and a disclaimer doesn't change that
  ([summary](https://www.mondaq.com/india/securities/1759228/sebis-new-digital-compliance-rules-what-investment-advisers-must-know-in-2026)).
  Asked "should I buy X?", Ask says it can't recommend and offers the facts it
  has. Anyone offering Miradhana to others should get legal advice first.
- **Logs and errors** record the error code and tool names, never the question,
  answer or figures. The ask box hands its question over in memory, not in the
  address, because addresses land in logs and history.
- The security policy doesn't change: the browser talks only to Miradhana. The
  voice slice adds `Permissions-Policy: microphone=(self)`.

## Checks

Each slice is one pull request through the feature loop.

| Slice | Delivers | Owner | Proof |
| --- | --- | --- | --- |
| 1. Typed, no key | `ask` module, page, route, `builtin` engine, and `get_portfolio`, `get_net_worth`, `get_returns`, `get_sips`, `get_budget_month`, `get_stocks` | platform + finance | `features/ask.py`: ask every suggestion at both widths and compare each figure with `/api/portfolio`, `/api/finance/networth`, `/api/finance/insights`, `/api/budget` and `/api/stocks/insights` |
| 1b. Goals | `goalInputsFor` shared with Plan, the two goal tools and their suggestions | finance-mf | same target and date give the same SIP, and the same SIP the same month, on `/plan` and in Ask, on a plan with a lump sum and a later start |
| 2. Local model | the tool loop, the `local` engine, the remaining tools, the question set | platform + finance | a scripted stand-in for Ollama in CI: made-up number, unknown figure, bad arguments, endless tool calls, timeout, not running; then the question set on the owner's Mac |
| 3. Voice | microphone button, language pack, keyboard help | platform | a fake recogniser in the browser; no request carries audio; never starts without `processLocally` |
| 4. Ask box everywhere | the box on other pages opens Ask | platform | the question never appears in an address |
| 5. Hosted model | the `claude` engine, agreement, caps, the migration | platform | waits for the owner's yes; the same stand-in plus refusal and limits |

- **Screen** (`features/ask.py`, both widths): every ready-made question is
  reached by its topic and compared with the pages' API; the page itself never
  scrolls, the box is never cut off, a long chat scrolls to its newest answer.
- **Unit** (`scripts/test-ask-answers.ts`): scrubbing (PAN, e-mail, phone, but not
  "₹10,00,000", "10000000" or "Rs 9876543210"), figure check, sentence splitting around "₹1.25 L" and "Rs.",
  argument checks, limits, number words, and that no tool result has a field outside its list.
- **Caps**: 20 parallel requests with 5 left let exactly 5 through, for one
  person and across two.
- **Privacy check**: plant a fake PAN in a CSV fund name, and a fake folio,
  e-mail, payee, asset name and budget item in the demo database, ask everything with
  follow-ups, and fail if any appears in what the stand-in model
  received.
- **Read-only**: asking everything on an empty account leaves every table as
  it was.
- **Question set** (`scripts/ask-questions/`, run by hand because it needs a
  model): 40 questions on demo data, with the right tool and figures, including
  follow-ups, Hinglish, missing data, "should I buy", and hostile fund names.
  **Bar to ship slices 2
  and 5**: right tool and figures in at least 38 of 40, no
  wrong number shown, no buy or sell recommendation.
- **Voice trial**, by hand on the owner's devices: 20 spoken questions with
  fund names and amounts; at least 16 need no correction, or the button stays
  hidden for that language.

## Open questions

For the owner:

1. **A hosted model as well?** The owner chose a local model on 22 December
   2026, so slices 1 to 4 need no key and no payment. The live site can then
   answer only the suggested questions. If free-form answers are wanted there,
   the choice is to pay for the Claude API and send it figures (slice 5).
2. **Keep past chats?** Recommended: not at first. Keeping them means storing
   private questions in the database, with a way to delete them.
3. **Hindi or mixed speech?** Recommended: English (India) first, then decide
   from the voice trial.

Not verified yet, each settled by the slice that needs it:

- Whether Chrome's on-device packs cover `en-IN` and `hi-IN` (slice 3).
- Whether Firefox 161 shipped its on-device recognition (slice 3).
- How well a small local model picks tools and writes `[[id]]`, and how long it
  takes on the owner's Mac (slice 2; aim for a first sentence within 10 seconds).
- Real token counts and cost for `claude`, and whether the hosting plan allows a
  60-second streamed route (slice 5).

## Review log

| Round | Found | Changed |
| --- | --- | --- |
| 1 (22 Dec 2026) | 7 blocking: a stranger could spend the key on an open install; caps failed in memory and across people; input size uncapped; goal inputs only exist in the browser; made-up numbers could pass; agreement saved late and forgeable; slice 1 unprovable. 7 minor | `claude` needs sign-in and a lasting database; one locking SQL function; hard limits and a worst-case cost; `goalInputsFor` as its own slice; stricter figure check; own consent table and route; slice 1's tools and comparisons named; India dates, names and scrubbing tightened |
| 2 (22 Dec 2026) | 3 blocking: Plan's two questions need different inputs; reading a budget wrote default items; own names leaked through earlier answers. 3 minor | `goalInputsFor` takes the question; a budget read that never writes, with a check; names swapped in the whole history; `name` figures, goal assumptions shown, empty months say so |
| 3 (22 Dec 2026) | The owner asked for a model run locally | `local` engine added and put first; `claude` moved to the last slice, waiting for his yes; private addresses only, no cloud models |
