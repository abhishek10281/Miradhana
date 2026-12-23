# 0016. One Miradhana MCP server that routes to the brokers

- Status: Accepted (23 December 2026: the owner wants it built later, usable from Miradhana's screen and from Claude)
- Date: 2026-12-23

## Context

The owner wants one MCP server that reaches the right broker depending on
which is connected or syncing. Most Indian brokers now run their own server,
with different tools, sign-ins that mostly last a day, and in some cases order
tools. Angel One and CAS statements have none. Miradhana already signs in to
brokers, reads them and merges them, but only for its own pages.

## Decision

- Miradhana gets its own MCP server at `/api/mcp`, inside the Next.js app.
- It offers three or four read-only tools of its own that are the same for
  every broker. It doesn't pass brokers' tools through.
- The same tools run from a page in Miradhana and from an assistant.
- A router shared with the app's sync decides per source: read it live, use
  the last saved holdings, or say that it needs a new sign-in.
- The first version answers from saved holdings only.
- An assistant gets in only with a token the person creates; for self-hosted
  installs. The app's own pages keep calling
  the functions directly.

The plan is in [specs/broker-mcp-router.md](../specs/broker-mcp-router.md).

## Alternatives considered

- Each broker's server added to the assistant separately: no combined view, no
  files, and order tools within reach.
- A pass-through gateway (MetaMCP, FastMCP gateways): the model would route and
  add up dozens of tools, and a broker's new order tool would appear unasked.
- A separate router service: more to host and secure; turned down in 0007 and
  0011 for the same reason.

## Consequences

- One connection for an assistant, and sums done by code instead of a model.
- Each new broker needs a mapper; only data we choose is available.
- Figures leave Miradhana for the assistant's provider, unlike Ask Miradhana
  (0013), so it needs a clear agreement and a way to revoke.
- INDmoney can repeat holdings that sit at other brokers; they must be counted
  once before both are merged.
