# Brokers: one portfolio from several

- Status: Shipped (PR #3)
- Owner agent: finance-brokers
- Last updated: 2026-12-22 (kept holdings fixed with the CAS import)

## Problem

People hold funds and stocks at more than one broker. Miradhana should show
one portfolio across all of them, and say on every fund and stock which broker
it sits at, without ever being able to trade.

## User flow

1. Settings → Brokers → All connectors: Zerodha (Kite quick connect or own app),
   Groww (sign in on Groww's page), or Angel One (upload its holdings CSV).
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
`/api/portfolio/ingest` return `brokers` parts. Details in docs/api.md → Brokers.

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

## Privacy and security

- Read-only by construction: every MCP `tools/call` passes `assertReadOnlyCall`
  (an allowlist of read tools and modes, plus a block on action words);
  destructive tools are skipped. Kite MCP and Groww MCP both offer order tools.
- Tokens are AES-256-GCM encrypted before they're stored; the OAuth state and
  PKCE verifier wait in encrypted, httpOnly cookies for 10 minutes.
- Angel One CSVs are read on the server as text and only holdings are kept.

## Checks

- `scripts/test-brokers.ts`: merging, consolidation, split, names.
- `scripts/test-broker-mcp.ts`: sign-in, read-only refusals and holdings
  reading against a local stand-in MCP server.
- `scripts/agents/features/brokers.py`: Settings lists the connections,
  Overview has the By-broker card and pills, the filter narrows the fund table.
- `scripts/agents/features/finance_money.py`: broker parts add up to totals.

## Open questions

- Groww and Zerodha haven't been tried with real accounts yet.
- Angel One live connection (SmartAPI with the person's own key) is planned.
