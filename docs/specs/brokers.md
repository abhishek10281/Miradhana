# Brokers: one portfolio from several

- Status: Shipped (PR #3; INDmoney and broker logos in PR #19)
- Owner agent: finance-brokers
- Last updated: 2026-12-23 (INDmoney through its official MCP server)

## Problem

People hold funds and stocks at more than one broker. Miradhana should show
one portfolio across all of them, and say on every fund and stock which broker
it sits at, without ever being able to trade.

## User flow

1. Settings → Brokers → Connect: Zerodha (Kite quick connect or own app),
   INDmoney (sign in on the broker's own page), or Groww or Angel One (upload
   the holdings file they give you).
2. Miradhana reads the holdings once, read-only, and saves a snapshot when
   something changed.
3. Overview, Stocks and History show one portfolio: a pill per broker on each
   holding, a broker filter above the lists, and a By-broker card on Overview.
4. Settings → Brokers shows each connection's status, holdings, value and last
   sync, with Sync now and Disconnect.

## Screens

- **Settings → Brokers**: one row per connection (broker pill, how it
  connects, status pill, holdings · value · last synced, Sync now, Disconnect),
  then "All connectors" with one card per connector, on or off on this install
  (its own page since [brokers-settings.md](brokers-settings.md)). Demo-only
  installs list made-up connections and the Connect buttons are off.
- **Broker pills** (`BrokerPills`): a coloured dot and the broker's name, one
  per broker, fully round; hover shows that broker's units and worth.
- **Broker filter** (`BrokerFilter`): round chips "All brokers", then each
  broker; hidden when everything sits at one broker.
- **By broker** card on Overview: a bar per broker with share, value and count.
- Phone: rows stack; chips wrap; the card's bars keep their labels.

## INDmoney (23 Dec 2026)

- **Tried 26 Dec 2026: INDmoney refuses the hosted address.** It registers an
  app only when the return address is one it has approved. For
  `https://miradhana.vercel.app` it answers `400 invalid_redirect_uri`
  ("Unapproved redirect URI"); for `http://localhost:3000` it registers
  Miradhana and opens its sign-in page. So Connect can work on a copy that runs
  on your own computer, and on a hosted copy only once INDmoney approves its
  address. Connect asks every time, so it starts working by itself then.
  Until then it returns with `not-approved` and points to the CAS statement and
  the CSV import.
- **Read access only.** INDmoney lists the scopes `portfolio:read`,
  `market:read` and `insights:write`. Miradhana leaves out every scope that
  does more than read, at every broker.

- The owner asked for INDmoney. It runs an official, read-only MCP server
  (`https://mcp.indmoney.com/mcp`, `INDMONEY_MCP_URL` to change it) with
  OAuth 2.1 and PKCE, so it has its own sign-in routes on the shared
  MCP client: data source `indmoney-mcp` (on by default, decision 0015), broker
  `indmoney`, connector `indmoney`.
- INDmoney has no separate stock and fund holdings tools. Its
  `networth_holdings` lists every holding together, so `pickHoldingsTools`
  picks it (as `mixed`) only when a server has neither, and
  `splitMixedRows` sorts the rows: the broker's asset type first (stock,
  equity, share or ETF; mf or mutual fund), then the ISIN (INE a company, INF
  a fund). US stocks, other foreign ISINs, deposits and anything else are
  left out and counted, and the connection says how many.
- INDmoney doesn't publish the shape of that answer, so the mapping follows
  the field names other brokers use. The first sync with a real account is
  what proves it; if the shape differs, the connection shows "Didn't answer"
  or "No holdings yet" with the reason rather than saving anything wrong.
- **Counted once.** INDmoney also shows accounts people link from other
  brokers (Zerodha, ICICI Direct…), and consolidation adds up what each broker
  reports, so the same shares could be counted twice. The rule: a direct
  connection wins.
  - A row INDmoney says is held at a broker Miradhana connects (its
    `broker_name`, `platform` or similar field names Zerodha, Kite, Groww or
    Angel One: `sortByHeldAt`) is left out when that broker is read in the
    same sync or has saved holdings. Otherwise it counts under INDmoney.
  - A row held at INDmoney itself or at a broker Miradhana doesn't connect
    (ICICI Direct, Upstox…) counts under INDmoney.
  - A row that doesn't say where it is held is left out when a broker
    connected directly holds the same fund (same id, the ISIN) or stock (same
    symbol or ISIN), and counts under INDmoney otherwise.
  - What is left out is named on INDmoney's connection in Settings
    (`leftOutNote`), so a total that looks low can be explained.
  - Whether INDmoney marks linked rows at all isn't published. If it doesn't,
    every row falls under the third case, which is the safe one: a broker
    connected directly is never counted twice, at the cost of leaving out
    INDmoney's own holding of something a direct broker also holds.
  - The rule runs when INDmoney is read. Connecting Zerodha after INDmoney's
    last sync settles at INDmoney's next one.
  - The [broker MCP router design](broker-mcp-router.md) builds on the same
    rule (its slice 0).

## Data model

Migration `0010_brokers.sql`:

- `holding_snapshots.broker` (text, not null, default `manual`), part of the
  primary key `(snapshot_id, kind, instrument_id, broker)`; backfilled from the
  snapshot's source (`kite` → `zerodha`, `demo` → `demo`, else `manual`).
- `investments.broker` (text), backfilled the same way.
- `broker_connections` (per person and connection: method, MCP server, OAuth
  client, encrypted access and refresh tokens, expiry, account, status, last sync).
- `mcp_oauth_clients` (the OAuth client registered per MCP server and redirect URL).
- `audit_log` actions `broker_connected`, `broker_disconnected`.

## API

`GET`/`DELETE /api/brokers`, `POST /api/brokers/sync`, `POST /api/brokers/upload`,
`GET /api/brokers/<broker>/login` and `/callback`; `/api/portfolio` and
`/api/portfolio/ingest` return `brokers` parts. Details in docs/reference/api.md → Brokers.

## Logic

- `src/lib/brokers.ts`: the registry, pills data, `mergeFunds`/`mergeStocks`
  (one row per scheme or symbol, parts per broker), `consolidate` (brokers read
  now replace their holdings; every other broker keeps its last saved
  holdings until it is disconnected, so a signed-out broker never looks sold
  and holdings pushed with the sync token survive an upload), `brokerSplit`.
- `src/lib/mcpClient.ts`: OAuth 2.1 with PKCE and dynamic client registration,
  MCP over streamable HTTP.
- `src/lib/brokerMcp.ts`: `READ_ONLY_TOOLS`, `assertReadOnlyCall`, picking the
  holdings tools and reading their answers by name and shape.
- `src/lib/brokerSync.ts`: reads every connection and saves the consolidated snapshot.

## Groww's holdings file (26 Dec 2026)

- Groww's sign-in turns Miradhana away: its MCP server hands every app the
  client it made for Claude, which accepts only return addresses Groww already
  knows ("Invalid redirect URL", 25 Dec 2026). So Connect uploads a file.
- The file is Groww's stocks holdings statement (Profile → Reports), an Excel
  file: name, client code and a summary first, then `Stock Name, ISIN,
  Quantity, Average buy price, Buy value, Closing price, Closing value,
  Unrealised P&L`. This layout comes from public importers.
- `readSpreadsheetRows` opens it in the browser and `holdingsTable` cuts out
  the table: from the header down, rows with at least three filled cells.
- The file has company names, not tickers. `consolidate` gives rows with the
  same ISIN one symbol (Zerodha's, or else the shortest), so a stock at both
  brokers is one stock. A stock held only at Groww shows the company name.
- Groww's funds come in with a CAS statement. The `groww-mcp` data source and
  `GROWW_MCP_URL` are gone; an install that still lists the source is fine.

## Privacy and security

- Read-only by construction: every MCP `tools/call` passes `assertReadOnlyCall`
  (an allowlist of read tools and modes, plus a block on action words);
  destructive tools are skipped. Kite MCP offers order tools.
- Tokens are AES-256-GCM encrypted before they're stored; the OAuth state and
  PKCE verifier wait in encrypted, httpOnly cookies for 10 minutes.
- Groww's and Angel One's files are read in the browser. Only the holdings
  table is sent, without the lines around it (name, client code).

## Checks

- `scripts/test-brokers.ts`: merging, consolidation, split, names.
- `scripts/test-broker-mcp.ts`: sign-in, read-only refusals and holdings
  reading against a local stand-in MCP server.
- `scripts/agents/features/brokers.py`: Settings lists the connections,
  Overview has the By-broker card and pills, the filter narrows the fund table.
- `scripts/agents/features/groww_file.py`: uploads a made-up Groww statement;
  the name and client code aren't sent, and Disconnect removes the stocks.
- `scripts/agents/features/finance_money.py`: broker parts add up to totals.
- `scripts/test-saved-portfolio.ts`: when saved holdings or SIPs can't be read, a
  sync fails and saves nothing, so no broker looks sold.
- `scripts/agents/features/portfolio_error.py`: pages say the portfolio couldn't
  be loaded, never that it is empty, and Try again brings it back.

## Upstox, FYERS and Dhan (26 Dec 2026)

The owner asked for every broker whose MCP server has an authorise screen. Each
was tried from Miradhana's own client with the live site's address:

| Broker | Server | Registers Miradhana | Then | Tools used |
| --- | --- | --- | --- | --- |
| Upstox | `mcp.upstox.com/mcp` | yes | its login page | `get-holdings`, `get-mf-holdings`, `get-profile` |
| FYERS | `mcp.fyers.in/mcp` | yes | its login page | `get_holdings`, `get_mutual_fund_holdings` |
| Dhan | `mcp.dhan.co/mcp` | yes | its login page | `get_holdings` (assumed: Dhan's tool list wasn't found) |
| INDmoney | `mcp.indmoney.com/mcp` | refused | nothing until it approves the address | see above |
| Kotak Neo | `neo.kotaksecurities.com/mcp-server/mcp` | has no registration | a QR login through the chat, so it isn't offered | none |

- They use the same routes and client as INDmoney. Tool names with hyphens count
  as their underscore spelling in the read-only list, and an order tool stays
  refused either way.
- Field names follow the brokers' published APIs: Upstox's `instrument_key`
  carries the ISIN, FYERS writes `NSE:INFY-EQ` and `costPrice`, Dhan `totalQty`,
  `avgCostPrice` and `lastTradedPrice`.
- If a server has no holdings tool Miradhana knows, the connection names the ones
  that come close, so the first real sign-in shows what to add.
- Their logos are the icons upstox.com, fyers.in and dhan.co serve, inlined
  like the other brokers' (26 Dec 2026).

## Open questions

- Nobody has uploaded a real Groww file yet.
- INDmoney has to approve `https://miradhana.vercel.app/api/brokers/indmoney/callback`
  before anyone can connect it on the live site.
- No sign-in broker has connected a real account yet. On 26 Dec 2026
  Zerodha registered the live address and opened its consent page.
- Angel One live connection (SmartAPI with the person's own key) is planned.
