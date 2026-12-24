# 0017: The demo lives at /demo on the same address

- Status: Accepted; the addresses inside the demo changed in [0021](0021-three-addresses.md)
- Date: 2026-12-23

## Context

Switching Google sign-in on closed the whole address, which would have ended the
public demo. The choices were a second private site, giving up the demo, or
serving both from one address. The owner asked for one address with a demo route.

## Decision

`/demo` opens the app as a made-up person for anyone without a session; every
other visit asks for Google sign-in. `/demo` sets a session cookie and moves to
the normal pages, instead of giving every page a second address under `/demo`:
every link and request in the app would otherwise need two forms, and one missed
would drop a visitor out of the demo or into the wrong data.

Keeping the two apart does not rest on each route remembering to check:

- middleware decides, once, who is a demo visitor, and a session always wins;
- the database client sends demo requests to a separate in-memory database;
- the demo is read-only, because all its visitors share it.

## Consequences

- One Vercel project serves both. Taking `demo` out of `MIRADHANA_DATA_SOURCES`
  switches the demo off; an install that keeps the default sources and turns
  sign-in on has a public `/demo`.
- Someone signed in must sign out, or use a private window, to see the demo.
- A new route needs nothing special: reading works in the demo and saving is refused.
- With Supabase, a server also runs the built-in database once someone opens the demo.
