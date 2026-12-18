# 0005. SIP history from saved orders and tradebook imports

- Status: Accepted
- Date: 2026-12-15

## Context

SIP history by financial year needs every fund purchase, month by month. Kite
Connect's `GET /mf/orders` only returns the last 7 days, `GET /mf/sips` only has
instalment counters, and Kite MCP (quick connect) has no fund order history at
all. Miradhana's own snapshots show money put in per fund, but not the NAV, units
or whether an order was a SIP.

## Decision

Keep a table of fund orders (`mf_orders`, migration 0004), keyed by the
broker's order id, filled two ways:

- every sync with the person's own Kite app saves the orders Kite returns;
- a Zerodha Console tradebook CSV, parsed in the browser, fills earlier years.

Imports never overwrite an order already saved, so the same file can be
imported again safely. Months with no orders fall back to the money-in log
from snapshots, marked as such. The table records the broker, so other brokers
can add rows later.

## Alternatives considered

- Snapshots only: no NAV, units or SIP flag, and nothing before tracking began.
- Asking for a CAMS/KFintech CAS statement: complete, but a PDF with a
  password and a heavier parser; kept as a later idea for funds outside Zerodha.
- Looking up each old order by id from Kite: needs order ids we don't have.

## Consequences

- Live capture depends on opening Miradhana at least once a week with the own
  Kite app connected; quick connect users rely on imports.
- One more table and import route to maintain; a Console export format change
  would need a parser update (the parser matches columns by name).
