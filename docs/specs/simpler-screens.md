# Simpler screens

- Status: Building (part 1 of 4: colours and layout fixes)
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
- **One box deep**: inside a panel, figures and groups are set apart by lines.
- **Phone (390 px)**: bars sit under their name and value, an odd key figure takes the full row, and the status dot stays beside its text.

Parts 2 to 4 split pages into tabs. Nothing is removed, only moved:

| Page | Tabs |
| --- | --- |
| Overview | Summary, Net worth, Funds |
| Stocks | Holdings, Mix, Trades and tax |
| Budget | This month, Transactions, Setup |
| Insights | Returns, SIPs, Before you sell, Withdrawals |
| History | SIPs, Money in and out |
| Tax | Estimate, Salary slips, Gains |
| Settings | General, Modules and data, Brokers, Account |

## Data model

None.

## API

None.

## Logic

`concentration()` in `src/lib/stockInsights.ts` gives one warning naming every
stock over 15% instead of one per stock.

## Privacy and security

None: the same figures in a different place.

## Checks

- `scripts/test-theme.ts`: the new colours are readable in both themes and none but profit and loss is green or red.
- `scripts/test-stocks.ts`: one warning names every stock over the limit.
- `scripts/agents/features/redesign.py`: Overview opens with the money, no page mentions the connection twice, and each bar's length matches its percentage.

## Open questions

None.
