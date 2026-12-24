# 0008. A Python service for the portfolio optimizer

- Status: Proposed (would partly reverse 0007)
- Date: 2026-12-16

## Context

Phases 5 and 6 of the [roadmap](../planning/roadmap.md) need constrained optimization
(minimum variance with return, category, overlap, cost and downside-risk
constraints), covariance shrinkage, walk-forward validation and Monte Carlo
simulation. The owner asked for NumPy, Pandas, SciPy and CVXPY. TypeScript
has no maintained equivalent of CVXPY and its solvers.

Decision 0007 put every route in Next.js and kept the earlier FastAPI code on
`backup/python-backend`, mainly because a second service needed a free host
and the duplicated routes brought nothing users could see. Two things changed:
the optimizer is new work that only Python does well, and Vercel now runs
Python and offers Services (a Python backend in the same project, reached over
a private binding; beta on all plans).

## Decision

Add one Python service, `services/optimizer/` (FastAPI, NumPy, Pandas, SciPy,
CVXPY), that does only computation: optimize, validate, simulate, and the
nightly fund metrics job. It owns no user data and stores nothing.

- Every user-facing route stays in Next.js (0007 holds for them). Next.js
  checks the session, loads what the user owns, and calls the service.
- Calls are signed with HMAC-SHA256 over timestamp, method, path and the body
  hash with `OPTIMIZER_SIGNING_SECRET` (the scheme from 0006); requests older
  than 5 minutes are rejected. The service gets a pseudonymous user hash,
  never an email or Kite token.
- The service reads public fund data from the fund database with a read-only
  role (see 0009).
- Hosting, in order: a Vercel Service in the Miradhana project (free, private);
  if the bundle or cold starts don't work, the Oracle Always Free VM next to
  the fund database (free); then Fly.io shared-cpu-1x with 1 GB ($5.70 a month).
- Projections in Python must match TypeScript: shared test cases run in both
  test suites.

## Alternatives considered

- Optimizer in TypeScript: no maintained convex solver with CVXPY's range;
  writing one is out of scope and risky for money decisions.
- Revive all of `backup/python-backend`: brings back the duplicated routes 0007
  removed; only the signing code is reused.
- Hugging Face Spaces: Docker Spaces now need a paid plan.
- Render or Koyeb free tiers: 512 MB and sleep after 15 minutes or an hour;
  kept as fallbacks only.

## Consequences

- Two languages and a CI job for Python (lint, types, tests, contract test of
  the signer). `npm run verify` and the end-to-end tests run against a stub.
- A Python dependency lock to keep updated; bundle size on Vercel must be
  measured in the first pull request.
- Without `OPTIMIZER_URL`, Miradhana works and the optimizer section says what is
  missing, as Kite does today.
- If accepted, 0007 is marked "Accepted, partly superseded by 0008" in the
  index; its reasoning is not edited.
