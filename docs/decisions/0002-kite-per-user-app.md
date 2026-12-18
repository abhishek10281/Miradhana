# 0002. Each user brings their own Kite Connect app

- Status: Accepted, extended by 0003
- Date: 2026-12-14

## Context

Miradhana should show each invited person their own live Zerodha portfolio.
A Kite Connect app is tied to the Zerodha account that created it.

## Decision

Each user creates a free Personal Kite Connect app and saves its API key and
secret in Settings (secret encrypted). They log in once a day; the token
expires at 6 AM IST.

## Alternatives considered

- One shared Miradhana app: only works for the account that owns it.
- Uploading CSV exports: not live.

## Consequences

About five minutes of setup per user, but it is the only route that returns
SIPs. 0003 adds a no-setup route for everyone else.
