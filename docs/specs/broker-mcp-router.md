# Miradhana MCP: one server that routes to your brokers

- Status: Planned (researched 23 December 2026; the owner wants it built later, nothing built yet). Decision [0016](../decisions/0016-broker-mcp-router.md), Accepted
- Owner agent: architect (this record), then finance-brokers (router, adapters) with platform (route, tokens)
- Last updated: 2026-12-23

**In short:** build it, but as Miradhana's own small MCP server inside the
Next.js app, not as a proxy that passes the brokers' tools through. An
assistant connects once, to Miradhana, and gets a few read-only tools that
work the same for every broker. The router behind them picks each broker by
its connection: read it live, use its last saved holdings, or ask for a new
sign-in. The first slice answers from saved holdings and calls no broker.

## Problem

Someone with accounts at Zerodha, Groww and INDmoney who wants to ask Claude
or another assistant about their money has to add one MCP server per broker.
Each has its own sign-in, tool names and answer shapes. None sees the others,
an Angel One file or a CAS statement has no server at all, and some servers
can place orders.

The owner asked for one MCP server that goes to the right broker depending on
which is connected or syncing. It answers "what do I hold, and where?" once,
from everything connected.

## Feature list

The owner's direction (23 December 2026): keep this as research now and build
it later, then be able to run it from Miradhana's own screen **and** from
Claude. Both run the same tools through the same router, so they give the same
answer. The slices are described under Logic.

**Must have** (the first usable version)

| # | Feature | What you can do | Screen | Claude | Slice |
| --- | --- | --- | --- | --- | --- |
| 1 | Broker list | See every broker, whether it is connected, signed out or a file, and how old its figures are | ✓ | ✓ | 1 |
| 2 | Portfolio summary | Worth, money put in and gain, in total and per broker | ✓ | ✓ | 1 |
| 3 | Holdings across brokers | List funds and stocks, all or for one broker, each with its share per broker | ✓ | ✓ | 1 |
| 4 | Run it from Miradhana | Press a tool in Settings → Brokers and read exactly the answer Claude would get | ✓ | | 1 |
| 5 | Connect Claude | Create an access token, copy one command into Claude Code, revoke it at any time | ✓ | | 1 |
| 6 | Clear agreement | Read what an assistant will and won't see before the token is made | ✓ | | 1 |
| 7 | Never an order | No tool can buy, sell or change anything at a broker | ✓ | ✓ | 1 |
| 8 | Shares counted once | INDmoney's linked Zerodha holdings don't appear twice | ✓ | ✓ | 0 |

**Should have** (this is what makes it a router)

| # | Feature | What you can do | Screen | Claude | Slice |
| --- | --- | --- | --- | --- | --- |
| 9 | Refresh | Read one broker or all of them now | ✓ | ✓ | 2 |
| 10 | Automatic choice | Get a live read, the last saved holdings or a sign-in link, depending on each broker's state | ✓ | ✓ | 2 |
| 11 | No double reads | Ask twice at once without signing a broker out or hitting its limits | ✓ | ✓ | 2 |
| 12 | Last used | See when an assistant last used the access, and see it made or revoked in Activity | ✓ | | 1 |

**Later**

| # | Feature | What you can do | Screen | Claude | Slice |
| --- | --- | --- | --- | --- | --- |
| 13 | Claude on the web and phone, ChatGPT | Connect by signing in instead of pasting a token | | ✓ | 3 |
| 14 | Several assistants | Give each its own access and revoke one alone | ✓ | | 3 |
| 15 | More brokers | Upstox first, then FYERS, Dhan and Kotak Neo if asked for | ✓ | ✓ | 4 |
| 16 | More answers | Net worth, returns, SIPs and tax, reusing Ask Miradhana's tools | ✓ | ✓ | after 4 |

**Left out on purpose:** placing or preparing orders, passing brokers' own
tools through, buy or sell advice, sending PAN, folio or account numbers, and
running it as a service for other people.

## User flow

1. Connect brokers in Settings → Brokers, as today.
2. In Settings → Brokers → **Use in an assistant**, read what an assistant
   will see, agree, and create an access token (shown once).
3. Add Miradhana's address and that token to the assistant.
4. Ask "how much do I hold at Groww?" or "what is my largest stock across
   brokers?". The answer names each broker and the date of its figures.
5. When a broker needs a new sign-in, the answer still uses its last saved
   holdings, says how old they are and links to Settings → Brokers.
6. Revoke the token in the same place. Broker connections stay.

Without any assistant: in the same block, press a tool such as **Portfolio
summary** and read its answer on the page. This needs no token.

## What exists today

Checked in the code at `7bac497`. Most of the routing is already there, for
the app's own pages:

| Part of a router | Today |
| --- | --- |
| List of brokers and how each connects | `BROKERS` and `CONNECTORS` in `src/lib/brokers.ts` |
| Sign-in, tokens encrypted per person | `src/lib/mcpClient.ts`, `src/lib/brokerStore.ts`, `/api/brokers/<broker>/login` and `/callback` |
| Read every connected broker at once | `syncBrokers` in `src/lib/brokerSync.ts` |
| Keep the last holdings of a broker that is signed out | `consolidate` in `src/lib/brokers.ts`, `saveConsolidated` in `src/lib/brokerSync.ts` |
| Refuse anything but reads | `assertReadOnlyCall` in `src/lib/brokerMcp.ts` |
| State of each connection | `connectionViews` in `src/lib/brokerSync.ts` |
| A server that assistants can call | **missing** |
| One place that decides live, saved or sign in again | **missing**: spread over `readZerodha`, `readMcpBroker` and `keptBrokers` |
| Protection when two syncs run at once | **missing** |

Miradhana's own pages should keep calling these functions directly. Sending
the app through its own MCP server would add a network hop and a second
sign-in and gain nothing.

## The brokers' servers

Vendor pages were read first, then a third-party comparison where they are
silent. Pages were read as stored copies, some from October; the comparison
says Groww's page was gone on 9 December. The servers
themselves couldn't be reached from the research environment, so nothing here
was tried on a live account.

| Broker | Official MCP server | Holdings it gives | Can it trade? | Sign-in lasts |
| --- | --- | --- | --- | --- |
| Zerodha | `mcp.kite.trade/mcp` | Stocks, funds; no SIPs ([roadmap](../planning/roadmap.md)) | Yes, behind Kite's own approval ([roadmap](../planning/roadmap.md), checked 16 Dec); open-source tool list in [its repo][kite] | Until 6 AM the next day |
| Groww | `mcp.groww.in/mcp` | Stocks and F&O; funds "planned" ([Groww][groww]) | Yes ([Groww][groww]) | About a day ([comparison][journal]) |
| INDmoney | `mcp.indmoney.com/mcp` | Indian and US stocks, funds, bonds, EPF, NPS, deposits and more, **and accounts linked from other brokers** ([INDmoney][indmoney]) | No | Short-lived tokens, renewed automatically; per-person rate limits |
| Upstox | `mcp.upstox.com/mcp` | Holdings, funds, positions ([Upstox][upstox]) | No | One day |
| FYERS | `mcp.fyers.in/mcp` | Portfolio, funds and margin ([FYERS][fyers]) | Unclear: its docs mention preparing "a supported action"; the comparison says no | Not stated |
| Dhan | `mcp.dhan.co/mcp` | Holdings, positions ([comparison][journal]) | Yes | Not stated |
| Kotak Neo | `neo.kotaksecurities.com/mcp-server/mcp` | Holdings, positions ([comparison][journal]) | No | Not stated |
| 5paisa | Runs on the person's computer only | Not checked | Yes | Needs API keys, TOTP secret and PIN in a file: don't use |
| Angel One | None found; community ones only ([comparison][journal]) | Its holdings file, uploaded | n/a | n/a |

Tried on 26 Dec 2026 with the live site's address: Zerodha, Upstox, FYERS and
Dhan register Miradhana and open their login; INDmoney and Groww refuse it. See
[brokers](brokers.md#upstox-fyers-and-dhan-26-dec-2026).

What follows from this:

- **The router can't be MCP all the way down.** Angel One and CAS are files.
  It has to route to "a source", of which an MCP server is one kind.
- **Daily sign-ins are normal.** At any moment some brokers will be signed
  out, so falling back to saved holdings is the main path, not an exception.
- **INDmoney overlaps with the others.** It can show holdings linked from
  Zerodha. With both connected, the same shares could be counted twice,
  because `mergeStocks` adds up what each broker reports. This needs a rule
  before INDmoney and another broker are merged, router or not.

## Options compared

| Option | What the assistant sees | For | Against |
| --- | --- | --- | --- |
| A. Leave it: the person adds each broker's server | Every broker's tools | No work | No combined view, no Angel One or CAS, order tools exposed, one sign-in per broker per assistant |
| B. Pass-through gateway: list every broker's tools with a prefix (`groww_…`, `zerodha_…`). [MetaMCP][metamcp] and [FastMCP][fastmcp] gateways do this | All tools of all brokers | Little code per broker; new tools appear by themselves | The model does the routing and the adding up. Two servers alone bring about 36 tools (Kite 22 by the [comparison site][journal-kite], INDmoney 14), and selection gets worse [beyond 30–50 loaded tools][toolsearch]. Broker-written descriptions reach the model unchecked, and new order tools appear by themselves too |
| **C. Miradhana's own tools over a router (recommended)** | Three or four tools, the same for every broker | Combined answers, one read-only rule, works for files, sums done by code, reuses what exists | A mapper per broker, and only what we choose to expose |
| D. The same as C as a separate service | As C | Runs apart from the app | Another thing to host, and tokens or the database shared with it. Decisions [0007](../decisions/0007-next-js-only.md) and [0011](../decisions/0011-brokers.md) already turned this down |

## Screens

One new block, **Use in an assistant**, at the end of Settings → Brokers:

- **Run it here**: a button per tool and its answer below, the same one an
  assistant gets. Works without a token, and on the demo with made-up holdings.
- **Off** (the default): one sentence on what it does, what an assistant sees
  and what it never sees, and **Create access**.
- **On**: the address, the token once with a copy button, afterwards its last
  four characters, when it was last used, and **Revoke**.
- **Can't work here** (public demo, source switched off, no database): says
  why, like the broker rows do.
- Desktop: one card under the broker list. Phone: address and buttons stack,
  the address wraps.

## Data model

Slice 1, one migration (the next free number when it is built):

- `mcp_access_tokens`: `user_id` (primary key), `token_hash` (unique),
  `token_hint`, `created_at`, `last_used_at`. The columns
  `src/lib/personalTokens.ts` expects, as `kite_sync_tokens` has.

Slice 2, on `broker_connections`:

- `sync_started_at` (timestamp): a short lock so that two requests don't read
  the same broker or renew the same token at once.

Slice 2 also has to give Zerodha a lock: its connections live in their own
tables, not in `broker_connections`.

## API

Slice 1:

| Route | Request | Response | Auth |
| --- | --- | --- | --- |
| `POST /api/mcp` | An MCP message (streamable HTTP) | The MCP answer | `Authorization: Bearer` with the person's access token; 401 without one |
| `POST /api/mcp/run` | `{ tool, arguments }` | The same answer as over MCP | Signed-in person; for the buttons on the page |
| `GET`/`POST`/`DELETE /api/mcp/token` | None | Status, new token (once), or revoked | Signed-in person |

`/api/mcp` joins `isPublicPath` in `src/middleware.ts` because it checks its
own token. It never accepts the browser's session, so another website can't use
it through a signed-in browser. Nothing answers there until someone creates a
token, and an install setting can switch the whole feature off.

### Tools

All are marked read-only. Every answer carries `as_of` per broker and rounds
nothing the pages don't.

| Tool | Arguments | Answers | Slice |
| --- | --- | --- | --- |
| `list_brokers` | None | Each broker, how it connects, state, last sync, number and worth of holdings | 1 |
| `get_portfolio_summary` | None | Worth, money put in and gain, in total and per broker | 1 |
| `get_holdings` | `broker` (optional), `kind`: funds or stocks (optional) | One row per holding with each broker's part | 1 |
| `refresh_brokers` | `broker` (optional) | What was read, what was too recent to read again, what needs a sign-in | 2 |

There is no "call this tool on that broker" tool: it would bring option B back
through a side door.

## Logic

A new `src/lib/brokerRouter.ts` holds one pure function that decides, per
source, where an answer comes from. `syncBrokers` and `/api/mcp` both use it.

```mermaid
flowchart TD
  assistant["Assistant (Claude Code, others)"] -->|"access token"| route["/api/mcp: check token, run tool"]
  pages["Miradhana's pages"] --> router
  buttons["Run it here, in Settings"] -->|"signed-in person"| run["/api/mcp/run: the same tools"]
  run --> router
  route --> router{"brokerRouter: per source"}
  router -->|"connected and stale"| live["Broker's MCP server or API<br/>through assertReadOnlyCall"]
  router -->|"fresh, syncing, signed out, failing or a file"| saved["Last saved holdings"]
  live --> saved
  saved --> answer["One answer: parts per broker, as_of, notes"]
```

| State of the source | What the router does | What the answer says |
| --- | --- | --- |
| Connected, read less than 15 minutes ago | Saved holdings | The date |
| Connected, older | Live read, save, answer (slice 2; saved holdings in slice 1) | The date |
| Syncing now | Saved holdings, no second read | "Updating" and the date |
| Signed out | Saved holdings | The date and "sign in again" with the Settings link |
| Failing or too slow (over 10 seconds) | Saved holdings, no retry for 5 minutes | The date and that the broker didn't answer |
| A file (Angel One, CAS) or manual entry | Saved holdings | The date of the file |
| Not connected | Nothing | Not listed as zero; "not connected" |

The 15 minutes, 10 seconds and 5 minutes are starting guesses, to be tuned.

**Which source wins when two report the same thing:**

1. A direct connection beats an aggregator. A holding INDmoney says is linked
   from Zerodha is dropped when Zerodha itself is connected or has saved
   holdings.
2. The same broker by two routes counts once. Zerodha already works this way:
   own app first, quick connect second.
3. When it can't be told whether an INDmoney row is linked, keep the direct
   broker's row, leave the doubtful one out of the total and say so.

**Adding a broker** then means a registry entry, its exact read tools on the
allowlist, a mapper if its answer is new, and a recorded sample with made-up
figures as its test.

### Protocol work this uncovers

The MCP specification changed on [28 July 2026][changelog], and
`src/lib/mcpClient.ts` speaks the June 2025 version:

- **Sessions and the `initialize` step are gone** in the new version. Our
  client only knows the old one. Brokers can serve both, but one that drops
  the old version would stop syncing. The client should ask with
  `server/discover` first and fall back, as the [official SDK does][sdk].
- **Sign-in answers must be checked against the issuer.** When a broker sends
  `iss` back, clients must compare it. `/api/brokers/<broker>/callback`
  doesn't look at it yet. This matters more with every broker added.
- **Client ids belong to an authorization server**, not to a server address;
  `mcp_oauth_clients` is keyed by address.
- **Apps registering themselves is deprecated** in favour of a published
  client document. It still works where brokers offer it.

For our own server, use the official `@modelcontextprotocol/server` package
(2.6.0, Apache-2.0, adds `zod` 4). It answers old and new clients from one
handler and fits a Next.js route. `mcp-handler` wraps it with OAuth helpers and
is worth a look in slice 3.

### Slices

| Slice | What it adds | Needs |
| --- | --- | --- |
| 0. Before the router | Count INDmoney's linked holdings once; `iss` check; new-version fallback in the client | A real sign-in at each broker, by the owner |
| 1. Saved answers | One set of tools, run from the page and at `/api/mcp`; access token, first three tools, the Settings block | The owner's go-ahead to build |
| 2. Live routing | `brokerRouter.ts`, the lock, time limits, `refresh_brokers` | Slices 0 and 1 |
| 3. Claude on the web and phone, ChatGPT | Sign-in with OAuth instead of a pasted token | A decision on who issues the tokens |
| 4. More brokers | Upstox first (read-only, funds and stocks), then others people ask for | Slice 2 |

Slice 1 works with assistants that let you set a header, such as
[Claude Code][claudecode]. Claude's web and phone apps offer
[fixed headers to a limited set of organisations only][connectors] and
otherwise need OAuth, or no sign-in at all, which is out of the question here. They also can't
reach a Miradhana running only on someone's own computer.

## Privacy and security

- **It sends money figures to the assistant's provider.** Ask Miradhana was
  designed so that figures stay on the machine (decision
  [0013](../decisions/0013-ask-tool-calling.md)). This is a different promise:
  whatever a tool returns goes to whoever runs the assistant. So it is off by
  default, says so before the token is created, and is the owner's choice.
- **What never leaves:** PAN, folio numbers, broker account ids and names,
  e-mail, tokens, statement lines, salary. Tools copy named fields, as
  `src/lib/askTools.ts` does.
- **Never an order.** No tool places, changes or cancels anything, and calls
  to brokers keep going through `assertReadOnlyCall`.
- **Two separate keys.** The assistant's token opens only `/api/mcp`. Broker
  tokens stay encrypted in the database and are never shown to it. The
  specification says a server [must not accept or pass on any other
  token][authorization].
- **A pasted token is a plain secret.** It has no expiry and isn't full MCP
  sign-in, so: only its hash is stored, it can be revoked, wrong tries are
  limited as in `src/lib/kiteSyncAuth.ts`, and creating or revoking one is
  written to the audit log.
- **With OAuth (slice 3)**, Miradhana must ask for consent per assistant before
  sending anyone to a broker, or a hostile app could reuse an earlier consent
  ([confused deputy][security]).
- **Hostile text.** Broker-written tool descriptions and messages never reach
  the assistant. Fund and stock names do, as data, cut to a sensible length.
- **Fixed addresses.** Broker servers come from configuration, never from a
  tool argument, so the router can't be pointed at an internal address.
- **Broker terms.** [Kite Connect's terms][kiteterms] say a platform offered to
  other Zerodha clients needs exchange approval, and restrict permanent copies
  and redistribution. They don't mention Kite MCP. Someone running Miradhana
  for themselves is a different case from a hosted router for strangers, so
  this plan covers self-hosting only. This is our reading, not legal advice.

## Checks

To write with the slices:

- `scripts/test-broker-router.ts`: every row of the state table; Zerodha
  connected with INDmoney linking it counts shares once; a doubtful row stays
  out of the total and is reported.
- `scripts/test-mcp-server.ts`: no token, a wrong token and a revoked token get
  401; the tool list is exactly the tools above, all read-only; old and new
  protocol clients both get an answer; no folio, account id or e-mail in any
  answer.
- `scripts/test-broker-mcp.ts`: a stand-in server that speaks only the new
  version; a wrong `iss` is refused.
- `scripts/agents/features/assistant_mcp.py`: Settings says why it is off in
  the demo; with it on, create, use and revoke a token.
- `scripts/agents/features/finance_money.py`: `get_portfolio_summary` matches
  the total on Overview.

## Open questions

For the owner:

- When to build it. He was told that holdings reach the assistant's provider,
  and wants it built later, for the screen and for Claude.
- Whether Claude on the web and phone is needed from the start. Assumed not:
  Claude Code comes with slice 1, the web and phone apps with slice 3.

Not verified yet:

- Whether each broker lets an app like Miradhana register itself, from any
  address. Groww and Zerodha haven't been tried with real accounts.
- The exact tool names and answers of Groww, INDmoney, Upstox and FYERS.
- Whether INDmoney marks which rows come from a linked broker. The
  count-once rule depends on it.
- What Groww, INDmoney and Upstox allow third-party apps to do with the data.
- Who issues tokens in slice 3: Miradhana signs people in with Auth.js, which
  isn't set up here to issue tokens to other apps.

## Review log

One round, by the author; a separate reviewer hasn't read it yet. Weak points
found in the plan and what changed:

| Finding | Kind | What changed |
| --- | --- | --- |
| Reading brokers live on every question lets two requests renew one token at once and runs into rate limits | Blocking | Slice 1 answers from saved holdings; live reads come with a lock |
| INDmoney can include Zerodha's holdings | Blocking | Rules for which source wins, in slice 0 |
| Figures reach an assistant's provider, unlike in Ask Miradhana | Blocking | Off by default, agreement first, the owner decides |
| "Works in Claude" isn't true for every Claude app | Minor | Slices split by how an assistant signs in |
| Broker facts come from pages, not from live servers | Minor | Listed under "Not verified yet" |

[kite]: https://github.com/zerodha/kite-mcp-server
[groww]: https://groww.in/updates/groww-mcp
[indmoney]: https://www.indmoney.com/mcp
[upstox]: https://upstox.com/developer/api-documentation/mcp-integration/
[fyers]: https://fyers.in/api-docs/ai/mcp/
[journal]: https://onetradejournal.com/ai-trading/indian-broker-mcp-servers
[journal-kite]: https://onetradejournal.com/ai-trading/zerodha-kite-mcp
[metamcp]: https://github.com/metatool-ai/metamcp
[fastmcp]: https://pypi.org/project/fastmcp-gateway/
[toolsearch]: https://code.claude.com/docs/en/agent-sdk/tool-search
[changelog]: https://modelcontextprotocol.io/specification/2026-07-28/changelog
[authorization]: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
[security]: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices
[sdk]: https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28
[connectors]: https://claude.com/docs/connectors/custom/remote-mcp
[claudecode]: https://code.claude.com/docs/en/mcp
[kiteterms]: https://kite.trade/terms/
