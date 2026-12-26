---
name: Miradhana
description: A plug-and-play financial planner: plan your future wealth. White cards on a cream page by day, pitch black by night, gold and blue accents, one coloured card for each part of the app, an ask box on top, green and red for profit and loss alone.
colors:
  light:
    bg: "#ffffff"
    ground: "#f7f5ef"
    surface: "#ffffff"
    surface-2: "#f7f5ef"
    hairline: "#e8e4d9"
    text: "#12100a"
    ink-2: "#413d32"
    mute: "#676253"
    action: "#ffc52e"
    accent: "#b27a00"
    accent-2: "#1f5eff"
    gain: "#08783f"
    gain-soft: "#e2f6ea"
    gain-line: "#16a05c"
    loss: "#c81e3a"
    loss-soft: "#fde8ec"
    loss-line: "#e5484d"
    warn: "#9c4300"
    bad: "#a3139b"
    logo-sun: "#f5af17"
    logo-star: "#2670ea"
    logo-ink: "#0d233f"
  dark:
    bg: "#000000"
    ground: "#000000"
    surface: "#0b0a08"
    surface-2: "#1a1813"
    hairline: "#2c2922"
    text: "#faf8f1"
    ink-2: "#d6d1c2"
    mute: "#a29b88"
    action: "#ffc933"
    accent: "#ffc933"
    accent-2: "#4d8dff"
    gain: "#2bea9b"
    gain-soft: "#04281a"
    gain-line: "#12c97f"
    loss: "#ff6b84"
    loss-soft: "#360c17"
    loss-line: "#f43f5e"
    warn: "#ff9d5c"
    bad: "#ff7df0"
    logo-sun: "#f5af17"
    logo-star: "#3fbcf5"
    logo-ink: "#ffffff"
typography:
  family: "Inter Variable"
  h1: "560 clamp(28px, 2.9vw, 40px)/1.1"
  card-heading: "580 20px/1.25"
  body: "400 16px/1.50"
  body-ui: "500 15px/1.2"
  label: "500 14px/1.2"
rounded: { card: 24px, button: 12px, field: 12px, pill: 9999px }
spacing: [4, 8, 12, 16, 24, 32, 48]
layout: { content-max: 1280px }
motion: { hover: 150ms, ease: ease-out }
---

# Miradhana design system

Ask first, then read. Every page starts with the ask box; the answer to the page's own question comes next, and detail sits below it in rounded cards. `src/app/globals.css` holds the tokens; this file says what they are for.

## Influences

- **Tapetide** (the owner's reference, 22 Dec 2026): its layout logic, not its brand. Ask box on top, chips of common questions, rounded cards, small trend lines beside figures.
- **Mercury, Ramp, Wise**: money in full, precise and tabular, with air around few elements.

Gold and blue replaced violet and cyan on 23 Dec 2026, after the owner compared three palettes on the real screens. That replaced the white-and-stone look of 18 Dec 2026 (square black buttons, dark green, sky blue).

## Principles

1. **Lead with the answer.** Each page opens with its one key fact (money put in on Overview, when you reach your number on Plan, tax due on Tax) before any detail.
2. **Show time as time.** Anything dated goes on a time axis: corpus milestones on the road ahead, SIPs by month in History, bills on the budget calendar.
3. **Projections start from money put in.** Current value is shown for tracking, never as the base of a projection.
4. **Green and red mean profit and loss, nothing else.** A gain, a loss, a price that rose or fell. Not a loan, a paid bill, a reached target, an error or a category. Those use plain bold text (`.good`), orange (`.warn`) and magenta (`--bad`). `scripts/test-theme.ts` fails when any other token is green or red.
5. **Gold acts, blue supports.** Gold (with near-black text on it) is every primary button, the selected chip, the active menu item, focus and the ask box. Figures are never gold text, so a button always stands out; a whole card may be gold (Budget and bills, below). Blue is the second accent: Tax, debt funds. On white, gold text darkens to bronze (`--strong`) to stay readable.
6. **Cards by colour, no shadow.** By day a white card stands on the cream page (`--ground`) with no outline; at night, black on black, it keeps one hairline (`--card-line`). Only the ask box's open list casts a shadow, because it floats over the page. **One box deep**: inside a panel, groups are set apart by lines. The one exception is the page's single coloured card.
7. **One coloured card per page.** The page's lead figures sit on a full colour, the same one that part of the app has on the landing page (table below). Everything else stays white, so the colour says where to look. Overview has several because it is the landing page's fan laid flat: one card per part.
8. **Numbers are type.** Tabular lining figures everywhere; semi-bold for headline figures; full rupees (₹23,09,588) where exactness matters, lakh/crore (₹7.68 Cr) for projections.
9. **Phone first-class.** Five-tab bar (the first four enabled modules + More), safe areas, 44px targets, tables become two-line rows, chips scroll sideways inside their row.

## Coloured cards

`.tint` plus one colour, on a card, a key-figures strip or a single `Stat`:

| Class | Colour | Where |
|---|---|---|
| `tint-pale` | pale gold | Overview's money put in, Net worth |
| `tint-gold` | gold | Budget: the month's figures, the Overview tile, bills this week |
| `tint-navy` | navy (pale blue at night) | Plan's answer |
| `tint-purple` | purple | SIPs and returns: Insights, SIP calendar, History, SIPs debiting today |
| `tint-blue` | blue | Tax for the year |
| `tint-ink` | black (white at night) | Stocks, today's change |

Text, dividers and trend lines inside take the card's own text colour from the tokens; don't colour them by hand. Profit, loss and warnings keep green, red and orange, each on its soft fill so it stays readable. Settings, setup and Ask have white cards only.

## Profit and loss shades

| Token | Use |
|---|---|
| `--gain`, `--loss` | Text and figures. At least 4.5:1 on every card, in both themes. |
| `--gain-soft`, `--loss-soft` | The fill behind a percentage pill (`.delta.gain`, `.delta.loss`). |
| `--gain-line`, `--loss-line` | Bars and trend lines: brighter, at least 3:1. |

A sign (+ or −) always goes with the colour, so it is never the only cue.

## Logo

A rising sun over the horizon: a half disc on a horizon line, a shorter second line beneath it and a four-point star above ("the future over the ground"). Drawn by the owner on 24 Dec 2026, redrawn here as three flat paths, no gradients.

| Part | Day | Night and app icon |
|---|---|---|
| Sun, `--logo-sun` | `#f5af17` | `#f5af17` |
| Star, `--logo-star` | `#2670ea` | `#3fbcf5` |
| Lines and name, `--logo-ink` | `#0d233f` navy | white |

- **These three tokens are for the logo only**; buttons and data keep gold and blue from the palette above. The one other place is the landing page's sun with a face (`MoodSun`).
- **Menu**: mark and MIRADHANA in bold capitals (`.wordmark`; the text itself stays "Miradhana" for screen readers). **Landing page**, which is also where people sign in: the same mark and name. The full lockup with the tagline THE FUTURE OVER THE GROUND was on the old sign-in page only (removed 24 Dec 2026).
- **App icon** (`apple-icon.tsx`, `icon.svg`): the mark on black, square corners (the platform rounds them). Below 48 px `icon.svg` switches to a version with thicker lines and a larger star, set on the pixel grid so it stays sharp in a browser tab at 16 px.
- The same shapes are written in `BrandMark` (`src/components/Nav.tsx`), `icon.svg` and `apple-icon.tsx`: change all three together.

## Themes

- **Day** (`data-theme="light"`): cream page, white cards, near-black text, gold buttons.
- **Night** (`data-theme="dark"`): pitch black `#000000` page, cards one step up (`#0b0a08`), brighter gold, blue and profit and loss shades.
- **Default is Auto: it follows the device**, live when the device switches. Picking Day or Night overrides it; the choice persists locally and is applied before paint (no flash). The browser and iPhone status-bar colour follows it.
- The dark tokens are written twice in `globals.css` (picked, and by device); `scripts/test-theme.ts` checks that they match and that text is readable in both themes.
- Components take colours from tokens only, never hex values, so both themes work.

## Components

| Component | Use |
|---|---|
| Ask box (`AskBar`) | On top of every page, Ctrl or ⌘ K. Jumps to a page, an answer already in the app, a fund or a stock. Not shown on the Ask page, which has its own box. |
| Coloured card (`.tint`) | The lead figures of a page on the colour of that part of the app. See "Coloured cards". |
| Landing cards (`Poster`, `.land-fan`, `.land-stair`) | The landing page only: square coloured cards, each a title over a drawing of one part of the app, fanned under the headline and stepped down as a staircase. They are dealt out once on load and lift on hover. Text on a coloured card uses `--bg`, so it reads in both themes. Only here do buttons turn into black pills (white at night). |
| Landing planner (`PlannerPanel`) | The landing page only: one full-colour panel with the SIP in large type, the controls along the bottom and the sun beside it. The sun's face follows the choices (`MoodSun`, the only character in the product, from giggling to exploding; the one place `--loss-line` red isn't a loss, as the owner asked). |
| Ask page (`.chat`) | The one full-screen page: it fills the window beside the menu (above the tab bar on phones) and only the conversation scrolls. Topics and ready-made questions first, then question bubbles on the right and plain answers on the left in a 760px column, with the box and its round gold button fixed below. |
| Page tabs | `PageTabs`: plain words under the page heading with a gold line under the open one. One subject per tab, the main answer in the first; the open tab is in the address. Chips filter, tabs change what you look at. |
| Question chips | Under the ask box on Overview: five common questions, each a link to its answer. |
| Hero | Overview only, first on the page, on pale gold: money put in, three facts for today (worth, gain, SIPs), trend lines and a pointer to Plan. Projections never sit on Overview. |
| Key figures (`.figs`, `Stat`) | 2–4 related numbers in one strip divided by hairlines, on the page's colour when they lead it; each may carry a `trend`. 2-up on phones. |
| Trend line (`Sparkline`) | 40px line beside a figure, with a text description. |
| Percentage pill (`.delta`) | A gain or loss in percent on its soft fill. |
| Panel | Default container: white on the cream page (hairline border at night), 24px corners, 24px padding, 20px heading. |
| Watch list (`.watch-list`) | Warnings in one plain list with an orange dot each; no coloured boxes. One line names everything the same rule caught. |
| Alert row | Overview: orange dot, title, detail and its actions in one card. |
| Road ahead | Plan: corpus milestones (₹50 L → ₹10 Cr) pinned on a time axis, from the same numbers as Plan's answer; labels alternate above/below. Vertical list on phones. |
| Allocation bar | Proportional bar + legend with value and share. Never a pie. |
| Module switch | Settings → General: one row per module or source, a checkbox, its description and what it needs; "Off on this server" when the install has switched it off. |
| Broker rows | Settings → Brokers: one row per broker (dot, name, what it reads and how), with one action on the right: Connect, or Import for the CAS. The broker's connections sit under it, indented to the name (status pill, facts, their own small buttons). A Connect that can't work here still clicks and opens a note under its row. Never cards inside a card. |
| Notice | One line of context on `--surface-2`; `.ok` gold, `.bad` magenta. Says what to do next and links to it. |
| Horizontal / diverging bars | Concentration and gain per stock. |
| Segmented control | View switches and one-of choices (Chart / Table, the return 8 / 10 / 12%, theme). The selected option is gold with near-black text. 44px tall on touch screens. |
| Toast | Confirmation with Undo after every delete or reset. |

## Data visualisation rules

- The plan is always gold, what it is compared with grey, money put in always a muted dashed line.
- Axes and tables use calendar dates (Jan 2027 – Dec 2027), never "year 7".
- A bar beside a percentage is drawn out of 100%, so 37% fills 37% of it. Bars of plain amounts are drawn against the largest.
- Label data directly when there are four or fewer series; otherwise a legend under the chart.
- No 3D, no pies, no gradients inside charts except a soft fill under a line.
- Every chart has a text equivalent: an aria-label summary or a table nearby.
- Projections add returns monthly at the rate that compounds to the yearly one; each SIP earns from the month after it's paid. One return rate (10% by default) unless the person picks rates by fund type.
- A projection chart draws the same series its answer is computed from, and its caption is built from the current settings, never hard-coded.
- Small trend lines (`Sparkline`) show shape beside a figure, never on their own. A worth line is gold because it includes money put in; a gain line leaves that out and is green or red.

## Motion

`--dur-hover` (150 ms) ease-out for state changes; up to 420 ms for toasts and first paint. Everything stops under `prefers-reduced-motion`.

## Do / don't

- Do keep one primary figure per page. Don't stack four equal stat boxes as the opening.
- Do write empty states that say what to do next. Don't leave "No data".
- Do use the data colours (`--d-*`, `--c-*`, `--b-*`) only for data. Don't flood surfaces with them; the page's coloured card (`.tint`) is the exception.
- Do let the ask box say when nothing matches. Don't make it look like it answers what it can't.
