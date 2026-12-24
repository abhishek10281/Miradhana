# 0007. Everything in Next.js; the Python backend kept on a branch

- Status: Accepted (supersedes 0006)
- Date: 2026-12-16

## Context

Decision 0006 started moving the data APIs to a FastAPI service. After it,
three finance routes existed twice (Next.js and FastAPI), and the other 60
route handlers were still in Next.js. The service was never hosted:
`MIRADHANA_BACKEND_URL` was unset in production, so Next.js answered every
request anyway. Miradhana must run on free tiers only, and a second service
needs its own host (Vercel's Python support is in beta; Cloud Run, Render and
Koyeb have limits or need a card), plus a shared secret, CI job and docs.

## Decision

Keep one Next.js app on Vercel for the pages and every API route. Remove
`backend/`, the forwarding code (`src/lib/backend.ts`) and everything that
existed only for it. Keep the FastAPI code on the branch
`backup/python-backend` (main as of 4f0b215) so it can be picked up later.
The role-name SQL that lets migrations run on plain Postgres moves to
`supabase/plain-postgres-roles.sql`.

## Alternatives considered

- Finish the move to Python: a second free host to run and watch, and every
  route rewritten, for no change users would see.
- Keep the backend in `main`, unused: duplicate code, a CI job and docs to keep
  in step with routes nobody calls.

## Consequences

- One language, one deploy, one place for each route; no shared secret.
- No Swagger UI: `docs/reference/api.md` is the API reference.
- To go back to Python, start from `backup/python-backend` and a new decision.
