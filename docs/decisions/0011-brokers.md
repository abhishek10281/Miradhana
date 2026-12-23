# 0011. Several brokers, one portfolio, read-only

- Status: Accepted
- Date: 2026-12-22

## Context

Miradhana started with Zerodha only (decisions 0002 and 0003). People hold
funds and stocks at several brokers, and the owner wants Groww, Zerodha and
Angel One picked in Settings, merged into one portfolio, with a pill on every
fund and stock naming the broker it sits at.

The brokers offer different ways in (checked December 2026):

- Zerodha: Kite MCP (hosted, OAuth sign-in) and Kite Connect (own app).
- Groww: an official hosted MCP server at `mcp.groww.in` with OAuth sign-in.
  Stocks and F&O today; Groww says mutual funds are coming. It can place
  orders.
- Angel One: SmartAPI with the person's own API key; no official MCP server.
- INDmoney (added 23 Dec 2026): an official hosted MCP server at
  `mcp.indmoney.com/mcp`, OAuth 2.1 with PKCE, read-only by design (no order
  tools). Its holdings come as one list of every asset (`networth_holdings`).
  It also shows accounts linked from other brokers, so a direct connection
  wins: what it says sits at a connected broker, or doesn't place but a
  direct broker also holds, is left out of the total and named in Settings.
- Mutual funds held anywhere: AMFI stopped MF Central sharing investor data
  with third-party apps in September 2025, so a CAS statement upload is the
  route.

## Decision

- A broker registry (`src/lib/brokers.ts`) with three ways to connect:
  `mcp-oauth`, `api-key` and `upload`. Adding a broker is one entry plus, for
  a new kind of answer, a mapper.
- One generic MCP client (`src/lib/mcpClient.ts`) for every MCP broker, with
  one sign-in route pair `/api/brokers/<broker>/login` and `/callback`. Kite
  quick connect keeps its own routes for now.
- Read-only by construction: every tool call passes `assertReadOnlyCall`
  (an allowlist of read tools and modes, and a block on action words) before
  it is sent.
- Each saved holding names its broker (migration 0010). A sync replaces only
  the brokers it read and keeps the rest, so a signed-out broker never looks
  sold.
- Angel One connects by uploading its holdings file until a SmartAPI
  connection is built. CAS upload is registered as planned.

## Alternatives considered

- A separate "broker engine" service that redirects to each broker: more to
  host and secure for the same OAuth redirect that two Next.js routes do.
- Community Angel One MCP servers: unofficial, and they hold the person's
  credentials on someone else's server.
- Account aggregators: need a licensed partner and business onboarding.

## Consequences

- One portfolio across brokers, with pills, a broker filter and a By-broker
  card.
- Brokers' tool names and answer shapes differ, so `pickHoldingsTools` and
  `readHoldings` read by name and by shape. They are tested against a local
  stand-in MCP server, not live accounts; check each broker live before
  relying on it.
- Tokens for every broker are encrypted with the same key as Kite's.
