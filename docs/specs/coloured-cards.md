# Coloured cards

- Status: Shipped
- Owner agent: platform
- Last updated: 2026-12-26

## Problem

The landing page has bold, full-colour cards on a cream page; the app behind it
was white boxes with thin outlines, so signing in felt like arriving somewhere
else. The owner asked on 26 Dec 2026 to extend the landing page's card theme to
the entire application.

## User flow

Nothing moves and nothing new to learn. Someone who saw the purple SIPs card on
the landing page finds SIPs on purple inside the app, and the coloured card on
each page shows them the figure to read first.

## Screens

Every page: a cream ground by day (black by night), white cards with 24px corners
and no outline by day (one hairline at night), larger and tighter headings.

| Page | Its coloured card | Colour |
|---|---|---|
| Overview | Money put in; change, SIPs and bills for today; the month's budget | Pale gold; black, purple, gold; gold |
| Overview, Net worth | Net worth, other assets, loans | Pale gold |
| Plan | The answer to "what SIP do I need" or "can my SIP get me there" | Navy |
| Insights | Gain since tracking and XIRR; the SIP calendar's totals | Purple |
| Budget | Left, spent, saved, started with | Gold |
| Tax | Tax for the year, paid, still to pay, next advance tax | Blue |
| Stocks | Invested, value, gain, in profit | Black (white at night) |
| History | The year's SIPs and money in and out | Purple |
| Settings, setup, Ask | None: white cards only | |

On phones the cards keep their colours; Overview's three cards for today wrap
two and one. Empty, loading and error states are unchanged; loading blocks are a
step darker so they show on the cream page.

The app keeps its gold buttons; the landing page's black pills stay there.

## Data model

None.

## API

None.

## Logic

None. `.tint` in `src/app/globals.css` sets the card's background and points the
text, hairline and trend-line tokens at the card's own text colour, so components
inside need no changes. DESIGN.md, "Coloured cards", lists the classes.

## Privacy and security

No data is read, stored or sent differently.

## Checks

- `scripts/test-theme.ts`: text is at least 4.5:1 on the cream page and on every
  card colour, in both themes; the page and the cards differ by day.
- `scripts/agents/features/redesign.py`: each page has its card in its colour, and
  every text on a coloured card, as drawn, is at least 4.5:1, in both themes and
  at both widths.

## Open questions

None.
