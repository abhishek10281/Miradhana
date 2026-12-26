# Redesign: ask box, two themes, profit and loss colours

- Status: Shipped (PR #8)
- Owner agent: platform
- Last updated: 2026-12-24 (the owner's logo; gold and blue on 23 Dec; layout changes in [simpler-screens.md](simpler-screens.md))

## Problem

The white-and-stone look was plain, dark mode was grey rather than black, and
green meant several things: a gain, a paid bill, a reached target. The owner
asked for Tapetide's design logic with a finance palette: pitch black with
funky accents by night, white by day, and designated colours for profit and
loss.

## User flow

1. Open any page: the ask box is on top. On Overview, five common questions sit under it as chips.
2. Tap a chip, or press Ctrl or ⌘ K and type "infy", "tax" or "missed sip".
3. Pick a match with the arrow keys and Enter, or a tap, and land on the page that answers it.
4. Switch Day, Night or Auto in the account menu.

## Screens

- **Every page**: the ask box (`AskBar`), rounded cards, gold for actions. With nothing typed, the box lists the common questions; with no match, it says so and what to try.
- **Overview**: question chips; the hero shows money put in with trend lines of worth and gain; alerts are cards with their actions.
- **Stocks**: trend lines under Current value and Gain so far; percentage pills on today's movers.
- **Phone (390 px)**: the chips scroll sideways inside their row, the trend lines stack under the hero's figures, and no page scrolls sideways.
- **Logo**: mark and name on top of the side menu, the full lockup with its tagline on the sign-in page, the mark on black as the browser-tab and home-screen icon. Phones have no side menu, so there it shows on sign-in and as the icon.
- With no saved snapshots, the trend lines are left out.

Tokens, components and the rule for green and red are in [DESIGN.md](../../DESIGN.md).

## Data model

None. Trend lines read the snapshots `/api/finance/history` already returns.

## API

None.

## Logic

- `src/lib/ask.ts`: what the box can jump to (questions, pages, funds, stocks), leaving out modules that are off or hidden, and how matches rank: name starts with the words, name has them all, other words do.
- `src/lib/trend.ts`: worth and gain at each snapshot, then now. Gain is worth minus money put in at that moment, so a new SIP instalment never looks like profit. A portfolio equal to the last snapshot isn't drawn twice.
- `src/lib/colors.ts`: `toneOf` gives the profit or loss colour for a signed number; budget categories use the `--c-*` colours.

## Privacy and security

What is typed stays in the browser: matching runs on the page, nothing is sent
or saved, and it never goes into the address (addresses end up in history and
server logs). The planned Ask page keeps to the same rule.

## Checks

- `scripts/test-theme.ts`: both dark blocks match; text reaches 4.5:1 and marks 3:1 in both themes; no colour except `--gain-*` and `--loss-*` is green or red; no hex colours in components.
- `scripts/test-ask.ts`: ranking, keywords, hidden modules, and that every link's anchor exists in the app.
- `scripts/test-trend.ts`: the series, the gain rule and the SVG path.
- `scripts/agents/features/redesign.py`: the box by keyboard and chip, black and cream backgrounds on every page, each page's coloured cards and their readable text ([coloured-cards.md](coloured-cards.md)), trend lines, profit green and loss red, the logo in each theme's colours and its two icon files, no sideways scrolling, at both widths.

## Open questions

- When the Ask page exists, whether Enter with no match opens it with the question (Ask Miradhana's design record decides).
