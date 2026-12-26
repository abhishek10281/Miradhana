# 0015: Brokers that sign in on their own page are on by default

- Status: Accepted
- Date: 2026-12-23

## Context

`MIRADHANA_DATA_SOURCES` defaulted to `demo,manual`, so on a fresh install
Zerodha's quick connect and Groww showed as "off on this install" with no
button, even with a database and an encryption key in place. The owner
asked for every broker in Settings → Brokers to be one click from
connecting. Those two connectors need no keys or developer app: the person
signs in on the broker's own page, and Miradhana keeps the token encrypted.

## Decision

The defaults become `demo,manual,kite-mcp,groww-mcp` (and `indmoney-mcp`
once INDmoney joined the same day, for the same reason; `upstox-mcp`,
`fyers-mcp` and `dhan-mcp` joined on 26 Dec 2026). Your own Kite app
(`kite`) stays opt-in, because it needs a Kite developer app and an HTTPS
redirect URL. Setting `MIRADHANA_DATA_SOURCES` still chooses exactly what is
on, so an owner can switch any broker off.

Every broker row has a Connect whatever the install. Where it can't work
(the public demo, the source switched off, no database or encryption key,
the brokers migration not applied), Connect opens a note saying why and
what fixes it instead of being hidden or disabled.

## Consequences

- Nothing asks for an account until someone clicks Connect. Without an
  encryption key Connect explains and links to the setup check, which stays
  at "info" for an empty environment and warns only when the owner listed a
  sign-in broker.
- The public demo keeps `MIRADHANA_DATA_SOURCES=demo`, so nothing can
  connect there; its Connect buttons say so.
- 26 Dec 2026: Groww's sign-in turned out to refuse Miradhana, so Groww is a
  file upload and `groww-mcp` is no longer a data source.
- Replaces the default in [0010](0010-plug-and-play.md); the rest of 0010
  stands.
