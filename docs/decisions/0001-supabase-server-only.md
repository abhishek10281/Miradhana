# 0001. Supabase Postgres, reached only from the server

- Status: Accepted
- Date: 2026-12-13

## Context

Miradhana needed a backend to keep portfolio history (to track incremental
changes), synced settings and goals, and per-user Kite credentials, and it had
to become multi-user.

## Decision

Use Supabase as plain Postgres through the service role key from Next.js API
routes only. Row-level security is enabled with no policies. Snapshot diffing
lives in one SQL function, `ingest_snapshot`, so history rules sit next to the
data.

## Alternatives considered

- Vercel KV / Blob: no relational history or diffing.
- Supabase client-side with RLS policies: more moving parts and the browser
  would hold a database key; every call already passes through our API.

## Consequences

One place to enforce access (`requireUser`). Schema changes are SQL migrations
run in the Supabase editor. The free tier pauses after inactivity.
