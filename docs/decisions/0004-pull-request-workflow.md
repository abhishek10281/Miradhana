# 0004. Pull requests into main; no direct pushes

- Status: Accepted
- Date: 2026-12-14

## Context

Every push to `main` deploys to production on Vercel. GitHub branch protection
and rulesets need GitHub Pro for private repositories.

## Decision

Work on prefixed branches, open a pull request, let CI (type-check, build,
commit messages) and the Vercel preview pass, then squash and merge. Enforced
locally by a `pre-push` hook that blocks `main` and a `commit-msg` hook for
Conventional Commits with no AI co-author lines; a workflow strips AI
attribution from pull request text and comments.

## Alternatives considered

- Upgrade to GitHub Pro for server-side protection: worth doing later; the
  ruleset to add is listed in CONTRIBUTING.md.

## Consequences

The hooks only protect clones that ran `npm install`. Merges are one commit
per pull request, which keeps `main` readable.
