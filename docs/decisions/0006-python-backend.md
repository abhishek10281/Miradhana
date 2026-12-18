# 0006. A Python (FastAPI) backend for the data APIs, behind Next.js

- Status: Superseded by 0007
- Date: 2026-12-15

## Context

Miradhana should be easy to self-host against any Postgres, document its APIs
properly, and later connect brokers other than Zerodha (Angel One, Groww). All
data APIs were Next.js routes reading Supabase through its client library.

## Decision

Move the data APIs, one area at a time, to a FastAPI service in `backend/` that
talks to Postgres directly (psycopg) and ships as a Docker image. Swagger UI and
ReDoc come from the code; `openapi.json` is committed and checked in CI.

Sign-in (Google) and the Kite login stay in Next.js. Next.js checks the
session, then forwards the call signed with HMAC-SHA256 over user, time,
method and path using a secret both sides hold. The backend trusts only that
signature. Forwarding is switched on by `MIRADHANA_BACKEND_URL`; without it
Next.js serves every route itself, so production keeps working while routes move.

## Alternatives considered

- Stay on Next.js routes only: no generated API docs, logic tied to the
  Supabase client, harder to run the data layer elsewhere.
- Browser calls the backend directly with a JWT: the backend would need to
  understand Auth.js sessions and handle CORS; two public surfaces instead of one.
- Move sign-in to the backend too: rewrites working OAuth flows for no gain now.

## Consequences

- Two runtimes to deploy and keep in step (the secret, the URL, migrations).
- Business logic exists in both TypeScript and Python while an area is being
  moved; ported tests keep them matched, and the TypeScript copy is removed once
  an area is fully on the backend.
- The backend needs hosting (any Docker host; Supabase stays the database).
