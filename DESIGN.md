---
name: Miradhana
description: A plug-and-play financial planner: plan your future wealth. White by day, pitch black by night, electric violet and cyan accents, rounded cards with hairline borders, an ask box on top, green and red for profit and loss alone.
colors:
  light:
    bg: "#ffffff"
    surface: "#ffffff"
    surface-2: "#f4f3fa"
    hairline: "#e4e3ee"
    text: "#0c0b14"
    ink-2: "#3b3a4c"
    mute: "#615f76"
    action: "#5b21e6"
    accent: "#6d28ff"
    accent-2: "#0891b2"
    gain: "#08783f"
    gain-soft: "#e2f6ea"
    gain-line: "#16a05c"
    loss: "#c81e3a"
    loss-soft: "#fde8ec"
    loss-line: "#e5484d"
    warn: "#8a5200"
    bad: "#a3139b"
  dark:
    bg: "#000000"
    surface: "#09090d"
    surface-2: "#16151f"
    hairline: "#262534"
    text: "#f6f5fc"
    ink-2: "#cbc9da"
    mute: "#9795ad"
    action: "#7c3aed"
    accent: "#a06bff"
    accent-2: "#22e1ff"
    gain: "#2bea9b"
    gain-soft: "#04281a"
    gain-line: "#12c97f"
    loss: "#ff6b84"
    loss-soft: "#360c17"
    loss-line: "#f43f5e"
    warn: "#ffc24b"
    bad: "#ff7df0"
typography:
  family: "Inter Variable"
  h1: "650 clamp(24px, 2.3vw, 32px)/1.15"
  card-heading: "600 18px/1.3"
  body: "400 16px/1.50"
  body-ui: "500 15px/1.2"
  label: "500 14px/1.2"
rounded: { card: 18px, button: 12px, field: 12px, pill: 9999px }
spacing: [4, 8, 12, 16, 24, 32, 48]
layout: { content-max: 1280px }
motion: { hover: 150ms, ease: ease-out }
---

# Miradhana design system

Ask first, then read. Every page starts with the ask box; the answer to the page's own question comes next, and detail sits below it in rounded cards. `src/app/globals.css` holds the tokens; this file says what they are for.

## Influences

- **Tapetide** (the owner's reference, 22 Dec 2026): its layout logic, not its brand. Ask box on top, chips of common questions, rounded cards with a hairline border, small trend lines beside figures.
- **Mercury, Ramp, Wise**: money in full, precise and tabular, with air around few elements.

This replaces the white-and-stone look of 18 Dec 2026 (square black buttons, dark green, sky blue).

## Principles

1. **Lead with the answer.** Each page opens with its one key fact (money put in on Overview, when you reach your number on Plan, tax due on Tax) before any detail.
2. **Show time as time.** Anything dated goes on a time axis: corpus milestones on the road ahead, SIPs by month in History, bills on the budget calendar.
3. **Projections start from money put in.** Current value is shown for tracking, never as the base of a projection.
4. **Green and red mean profit and loss, nothing else.** A gain, a loss, a price that rose or fell. Not a loan, a paid bill, a reached target, an error or a category. Those use violet (`.good`), amber (`.warn`) and magenta (`--bad`). `scripts/test-theme.ts` fails when any other token is green or red.
5. **Violet acts, cyan supports.** Violet is every primary button, the selected chip, the active menu item, focus and the ask box. Cyan is the second accent: the logo's star, the hero's glow, debt funds.
6. **One hairline, no shadow.** Cards are outlined, not raised. Only the ask box's open list casts a shadow, because it floats over the page. The Overview hero alone carries a soft violet and cyan glow.
7. **Numbers are type.** Tabular lining figures everywhere; semi-bold for headline figures; full rupees (₹23,09,588) where exactness matters, lakh/crore (₹7.68 Cr) for projections.
8. **Phone first-class.** Five-tab bar (the first four enabled modules + More), safe areas, 44px targets, tables become two-line rows, chips scroll sideways inside their row.

## Profit and loss shades

| Token | Use |
|---|---|
| `--gain`, `--loss` | Text and figures. At least 4.5:1 on every card, in both themes. |
| `--gain-soft`, `--loss-soft` | The fill behind a percentage pill (`.delta.gain`, `.delta.loss`). |
| `--gain-line`, `--loss-line` | Bars and trend lines: brighter, at least 3:1. |

A sign (+ or −) always goes with the colour, so it is never the only cue.

## Logo

A rising sun over the horizon: a half disc on a horizon line, with a shorter second line beneath it and a small star above ("the future" over "the ground"). The sun is violet and the star cyan; the lines follow the text colour. App icon: the same on black, square corners (the platform rounds them). Four simple shapes, so it holds at 16 px.

## Themes

- **Day** (`data-theme="light"`): white page and cards, near-black text, deep violet.
- **Night** (`data-theme="dark"`): pitch black `#000000` page, cards one step up (`#09090d`), brighter violet, cyan and profit and loss shades.
- **Default is Auto: it follows the device**, live when the device switches. Picking Day or Night overrides it; the choice persists locally and is applied before paint (no flash). The browser and iPhone status-bar colour follows it.
- The dark tokens are written twice in `globals.css` (picked, and by device); `scripts/test-theme.ts` checks that they match and that text is readable in both themes.
- Components take colours from tokens only, never hex values, so both themes work.

## Components

| Component | Use |
|---|---|
| Ask box (`AskBar`) | On top of every page, Ctrl or ⌘ K. Jumps to a page, an answer already in the app, a fund or a stock. Not shown on the Ask page, which has its own box. |
| Ask page (`.chat`) | The one full-screen page: it fills the window beside the menu (above the tab bar on phones) and only the conversation scrolls. Topics and ready-made questions first, then question bubbles on the right and plain answers on the left in a 760px column, with the box and its round violet button fixed below. |
| Question chips | Under the ask box on Overview: five common questions, each a link to its answer. |
| Hero | Overview only: money put in, three facts for today (worth, gain, SIPs), trend lines and a pointer to Plan. Projections never sit on Overview. |
| Key figures (`.figs`, `Stat`) | 2–4 related numbers in one hairline-divided strip; one may be `lead`, each may carry a `trend`. 2-up on phones. |
| Trend line (`Sparkline`) | 40px line beside a figure, with a text description. |
| Percentage pill (`.delta`) | A gain or loss in percent on its soft fill. |
| Panel | Default container: hairline border, 18px corners, 24px padding, 18px heading. |
| Alert row | Overview: amber dot, title, detail and its actions in one card. |
| Road ahead | Plan: corpus milestones (₹50 L → ₹10 Cr) pinned on a time axis, from the same numbers as Plan's answer; labels alternate above/below. Vertical list on phones. |
| Allocation bar | Proportional bar + legend with value and share. Never a pie. |
| Module switch | Settings → Modules and Data: one row per module or source, a checkbox, its description and what it needs; "Off on this server" when the install has switched it off. |
| Broker rows | Settings → Brokers: one row per broker (logo tile, name, what it reads and how), with one action on the right: Connect, or Import for the CAS. The logo tile is 36 px with a 10 px radius: a broker's own logo in its own colours on the card colour with a hairline (INDmoney's square logo fills the tile), or for the CAS statement and your holdings an icon in the broker colour on a 12% tint of it (`src/components/brokers/BrokerLogo.tsx`). Logos keep their own colours, the one exception to the colour tokens besides Google's. The broker's connections sit under it, indented to the name (status pill, facts, their own small buttons). A Connect that can't work here still clicks and opens a note under its row. Never cards inside a card. |
| Notice | One line of context on `--surface-2`; `.ok` violet, `.bad` magenta. Says what to do next and links to it. |
| Horizontal / diverging bars | Concentration and gain per stock. |
| Segmented control | View switches and one-of choices (Chart / Table, the return 8 / 10 / 12%, theme). The selected option is violet with white text. 44px tall on touch screens. |
| Toast | Confirmation with Undo after every delete or reset. |

## Data visualisation rules

- The plan is always violet, what it is compared with grey, money put in always a muted dashed line.
- Axes and tables use calendar dates (Jan 2027 – Dec 2027), never "year 7".
- Label data directly when there are four or fewer series; otherwise a legend under the chart.
- No 3D, no pies, no gradients inside charts except a soft fill under a line.
- Every chart has a text equivalent: an aria-label summary or a table nearby.
- Projections add returns monthly at the rate that compounds to the yearly one; each SIP earns from the month after it's paid. One return rate (10% by default) unless the person picks rates by fund type.
- A projection chart draws the same series its answer is computed from, and its caption is built from the current settings, never hard-coded.
- Small trend lines (`Sparkline`) show shape beside a figure, never on their own. A worth line is violet because it includes money put in; a gain line leaves that out and is green or red.

## Motion

`--dur-hover` (150 ms) ease-out for state changes; up to 420 ms for toasts and first paint. Everything stops under `prefers-reduced-motion`.

## Do / don't

- Do keep one primary figure per page. Don't stack four equal stat boxes as the opening.
- Do write empty states that say what to do next. Don't leave "No data".
- Do use the data colours (`--d-*`, `--c-*`, `--b-*`) only for data. Don't flood surfaces with them.
- Do let the ask box say when nothing matches. Don't make it look like it answers what it can't.
