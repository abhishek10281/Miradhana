# 0012. A test-and-fix loop for every feature, and agents merge their own pull requests

- Status: Accepted (partly supersedes 0004: who merges)
- Date: 2026-12-22

## Context

Until now the gate was `npm run verify`: lint, unused code, unit tests, build
and a smoke test that every page opens. Nothing checked that a feature did its
job in the browser, that money figures agreed with each other, or that the
docs kept up. And only the owner merged, so finished work waited.

The owner asked for (22 Dec 2026): a harness and loop that tests a feature
before its pull request and fixes the bugs it finds, the same agentic flow for
finance, proper documentation maintained with every feature, and every feature
created and merged as a pull request.

## Decision

- **Feature checks** (`scripts/agents/features/*.py`, run by
  `scripts/agents/feature_checks.py` in verify and CI): each feature is used
  the way a person uses it in demo mode, and what the screen shows is compared
  with the API. `finance_money.py` checks the money across features (broker
  parts add up, no broken numbers, Overview matches the API).
- **Docs check** (`scripts/agents/docs-check.ts`): every API route is in
  api.md, every design record has the template's sections and is listed, and a
  branch that changes features also changes a design record, features.md or
  DESIGN.md.
- **Design records** (`docs/specs/`) written before the code; `docs/README.md`
  maps every document.
- **The loop** (`.claude/skills/feature-loop/SKILL.md`): design record,
  failing feature check, build, verify, fix, repeat (5 rounds at most),
  document, pull request, review, ship. `scripts/agents/loop.sh` runs verify and
  fix unattended with Claude Code in headless mode.
- **Ship** (`scripts/agents/ship.sh`): agents merge, but only through this
  script, which requires a verify stamp for the pull request's exact tree and
  all four CI jobs green. The guard hook blocks every other merge.
- **Agents**: `docs` keeps documentation current and reviews every pull
  request's docs; `finance-brokers` owns broker integrations and keeps them up
  to date; `finance` reviews its sub-agents with the finance checks and ships.

## Alternatives considered

- Playwright Test in TypeScript for the feature checks: one more dependency
  and browser setup in CI; the smoke test already runs Python Playwright, so
  the checks share its setup.
- Keep owner-only merging: the owner asked for features to end merged; the
  ship script keeps the bar (verified code, green CI) a person would apply.
- Auto-merge on GitHub: merges on green CI alone, without the local verify of
  the exact code and the feature checks' screenshots being looked at.

## Consequences

- A feature isn't done until its check, its docs and CI pass, and then it ships
  without waiting.
- verify takes longer (the feature checks run at two widths); keep each check
  focused on one feature.
- Production deploys more often; a bad merge is undone with a revert pull
  request through the same loop.
