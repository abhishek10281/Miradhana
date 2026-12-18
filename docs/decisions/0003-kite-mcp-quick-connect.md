# 0003. Kite quick connect through Kite MCP (no API keys)

- Status: Accepted
- Date: 2026-12-15

## Context

Creating a Kite Connect app and pasting keys (0002) is too much friction for
people Miradhana is shared with. Zerodha's hosted Kite MCP server
(`mcp.kite.trade`) signs users in with standard OAuth 2.1, supports dynamic
client registration and PKCE for public clients, and exposes read tools for
profile, demat holdings and mutual fund holdings.

## Decision

Add "quick connect": Miradhana registers itself as an OAuth client with Kite MCP
(once per redirect URL), signs the user in on Kite's own page, stores the
encrypted access token, and calls the `portfolio` and `mutual_funds` tools over
MCP streamable HTTP. It is the default in the dashboard banner and Settings.
The own-app route stays as an option and wins when both are logged in, because
only it returns SIPs.

## Alternatives considered

- Only own apps (0002): too much setup for invitees.
- Scraping Kite/Coin: against terms, fragile.
- The MCP TypeScript SDK: workable, but a hand-written client of about 150
  lines keeps control of headers, timeouts and errors without a new dependency.

## Consequences

- No SIP list via quick connect. Miradhana keeps showing the SIPs from the last
  own-app sync and snapshots without SIPs so none look cancelled.
- Depends on Zerodha's hosted service and its tool names (`portfolio`,
  `mutual_funds`); a rename shows up as a Kite error in the status line.
- Kite MCP sessions also end at 6 AM IST, so it's still one sign-in a day.
- `KITE_MCP_URL` can point at a self-hosted `kite-mcp-server` if needed.
