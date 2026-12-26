# Simpler screens

- Status: Shipped (PRs #18, #20, #22, #23)
- Owner agent: platform
- Last updated: 2026-12-23

## Problem

Every page put everything it knew on one long scroll: on a phone, Budget was 11
screens tall, History 9, Stocks and Overview 8. The accent colour marked buttons,
links and figures alike, so nothing stood out, and warnings were stacks of
coloured boxes. The owner asked for a cleaner, simpler and modern look that is
easier to understand.

## User flow

1. Open Overview: the money put in, its worth and gain come first, then what needs a look today.
2. Open any page: one answer on top, one line on where the numbers come from.
3. Everything else on that subject is a tab away on the same page (parts 2 to 4).

## Screens

Part 1, every page:

- **Gold and blue theme**, chosen by the owner from three palettes. Gold is for actions; key figures are plain text.
- **Overview** opens with the money put in, before Today and the alerts.
- **One line about the connection** (`DataStatus`), which also says how a Kite sign-in went. The separate banner is gone.
- **Warnings** are one plain list with an orange dot each; stocks over the limit are named in one sentence.
- **Share bars** are drawn out of 100%.
- **One box deep**: inside a panel, figures and groups are set apart by lines. Since 26 Dec 2026 the page's lead figures may sit on one coloured card ([coloured-cards.md](coloured-cards.md)).
- **Phone (390 px)**: bars sit under their name and value, an odd key figure takes the full row, and the status dot stays beside its text.

Part 2, Overview and Stocks:

- **Tabs** (`PageTabs`) under the page heading. The open tab is in the address (`?tab=mix`), so refresh and shared links keep it, and older links to a section (`/stocks#sector-h`) open the tab that holds it.
- **Overview → Summary** holds the money, Today, alerts and this month's budget; the weekly review is folded. Today's "Next" line is left out when an alert already says it.
- **Alerts** have one Snooze menu (a day or a week) beside Dismiss.
- **Phone**: funds, stocks and assets show as stacked rows with labels instead of tables that scroll sideways.

Part 3, Budget and Insights:

- **Budget**: the month picker stays above the tabs. This month (what's left, share of salary, bills, extras), Transactions (statement import, lines, patterns, earlier imports) and Setup (salary, fixed costs, category rules). Links to fill in a salary or an amount open Setup.
- **Insights**: Returns (with rebalancing and financial independence), SIPs (checks and calendar), Before you sell, and Withdrawals. A missed-SIP alert opens the SIPs tab.

Part 4, History, Tax, Settings and Plan:

- **History**: SIPs (by financial year, changes) and Money in and out (worth over time, put in by month, redemptions, recent changes).
- **Tax**: Estimate (with advance tax), Salary slips, and Gains (booked and not sold yet).
- **Settings** has three tabs, each its own page: General (modules, alerts, data sources), Brokers, and Account (people, your data, activity). Four were planned; modules and data sources fit in General. Settings → Database joined them as a fourth, for owners, on 24 Dec 2026 ([secure-settings.md](secure-settings.md)).
- **Plan** stays one page, without the line that repeated the figures above it and the "returns" label that overlapped others on a phone.
- **Phone**: the money logs are two-line rows, and the capital gains table no longer breaks words.

Parts 2 to 4 split pages into tabs. Nothing is removed, only moved:

| Page | Tabs |
| --- | --- |
| Overview | Summary, Net worth, Holdings (by broker, funds, stocks) |
| Stocks | Holdings, Mix, Trades and tax |
| Budget | This month, Transactions, Setup |
| Insights | Returns, SIPs, Before you sell, Withdrawals |
| History | SIPs, Money in and out |
| Tax | Estimate, Salary slips, Gains |
| Settings | General, Brokers, Account |

## Data model

None.

## API

None.

## Logic

`concentration()` in `src/lib/stockInsights.ts` gives one warning naming every
stock over 15% instead of one per stock.

`PageTabs` (`src/components/PageTabs.tsx`) keeps every tab's content on the page and
hides the closed ones, so a half-typed form survives a look at another tab.

## Privacy and security

None: the same figures in a different place.

## Checks

- `scripts/test-theme.ts`: the new colours are readable in both themes and none but profit and loss is green or red.
- `scripts/test-stocks.ts`: one warning names every stock over the limit.
- `scripts/agents/features/redesign.py`: Overview opens with the money, no page mentions the connection twice, and each bar's length matches its percentage.
- `scripts/agents/features/simpler_screens.py`: every tab shows its own sections and nothing else, survives a reload, moves with the arrow keys, never scrolls sideways, and older links open the right tab.

## Open questions

None.
