---
name: Miradhana
description: A plug-and-play financial planner: plan your future wealth. White page, stone cards, black square buttons, round pills, dark green and sky blue, light Inter headings, no shadows.
colors:
  bg: "#ffffff"
  surface: "#f5f5f4"
  text: "#000000"
  border: "#ffffff"
  action: "#000000"
  on-action: "#ffffff"
  dark-green: "#00301c"
  text-on-dark: "#ffffff"
  accent: "#5db3e8"
  cream: "#f4ece6"
  derived:
    surface-2: "#ebebea"
    hairline: "#e4e2df"
    field-line: "#8f8e8b"
    mute: "#696969"
    strong: "dark-green by day, accent by night"
  gain: "#1f6b4f"
  loss: "#b4442f"
  warn: "#8a5a10"
  night-bg: "#0b0b0b"
  night-surface: "#161616"
data:
  plan-a: "#5e6673"
  plan-b: "#2b7bb3"
  invested: "#b9ae9c"
  equity: "#2f7a5c"
  debt: "#4b6fa8"
  gold: "#b07a1f"
  stocks: "#8a4f7d"
typography:
  display: { family: "Beausite Fit (licensed) or Inter Variable", weight: 300, use: "page titles, card headings, hero and key figures" }
  body: { family: "Beausite Classic (licensed) or Inter Variable", weight: 400, use: "everything read or operated" }
  h1: "300 clamp(25px, 2.78vw, 40px)/1.00"
  card-heading: "300 30px/1.00"
  body-ui: "400 16px/1.13"
  body-text: "400 16px/1.50"
  label: "400 14px/1.00"
  tracking: { heading: -0.020em, body: -0.010em }
rounded: { button: 0px, card: 0px, pill: 9999px }
spacing: [8, 10, 12, 16, 20, 24, 32, 40, 48, 96]
layout: { content-max: 1280px }
motion: { hover: 150ms, panel: 250ms, ease: ease-out }
---

# Miradhana design system

Miradhana is a personal ledger, not a trading terminal. It should feel like a well-kept notebook on a desk by day and a calm instrument panel at night. Every screen answers one question first ("am I on track?") and then lets me dig in.

## Influences

Researched through the DESIGN.md collection (VoltAgent/awesome-design-md, getdesign.md):

- **Oura**: warm paper canvas, earthy data colours and an editorial serif. Personal data should feel humane, not clinical.
- **Mercury**: depth comes from tone (cards one step lighter than the canvas), not shadows. Display-face figures carry the numbers.
- **Ramp / Wise**: money in full, precise, tabular; lots of air around few elements.

## Principles

1. **Lead with the answer.** Each page opens with its one key fact (money put in on Overview, when you reach your number on Plan, tax due on Tax) before any detail.
2. **Show time as time.** Anything dated goes on a time axis: corpus milestones on the road ahead, SIPs by month in History, bills on the budget calendar.
3. **Projections start from money put in.** Current value is shown for tracking, never as the base of a projection.
4. **Flat, no shadows.** A white page with stone (`#f5f5f4`) cards whose border is white, so a card is a block of tone, not an outline. Hairlines divide rows inside a card. Buttons and cards are square; pills, chips and segmented controls are fully round. `--shadow` is `none` everywhere.
5. **Black acts, green leads, blue decorates.** Black (`--action`) is every button and the selected chip; white text sits on it. Dark green (`--dark-green`, `#00301c`) carries the lead moments: the Overview hero and the funds total bar, with white text. Sky blue (`--accent`, `#5db3e8`) is too light for text on white (2.4:1), so it is only a fill or decoration: the logo's sun, the active menu icon, soft bands. Text and state that must be read use `--strong` (dark green by day, sky blue by night). Focus rings are black. Cream (`--cream`) is the soft highlight behind notices. Gains stay green and losses clay; errors use red.
6. **Numbers are type.** Tabular lining figures everywhere; light (300) display type for headline figures; full rupees (₹23,09,588) where exactness matters, lakh/crore (₹7.68 Cr) for projections.
7. **Phone first-class.** Five-tab bar (the first four enabled modules + More), safe areas, 44px targets, tables become two-line rows. The same structure will carry into the iOS app.

## Logo

A rising sun over the horizon: a half disc sitting on a horizon line, with a shorter second line beneath it and a small star above (a sun rising: "the future" over "the ground"). The sun carries the sky-blue accent; the lines follow the text colour. App icon: a cream (#f4ece6) sun and lines on dark green (#00301c), square corners (the platform rounds them). It is built from four simple shapes so it holds at 16 px.

## Themes

- **Day** (`data-theme="light"`): white `#ffffff`, stone cards `#f5f5f4`, black text and buttons.
- **Night** (`data-theme="dark"`): near-black `#0b0b0b`, cards `#161616`, white text, white buttons with black text; `--strong` becomes sky blue, gains `#7ccfa6`; data colours lighten one step to stay AA on dark. The tokens were given for day; night is derived from them.
- **Default is Auto: it follows the device** (light or dark, and live when the device switches). Picking Day or Night in the toggle overrides it; the choice persists locally and is applied before paint (no flash). The browser and iPhone status-bar colour follows the same choice.

## Components

| Component | Use |
|---|---|
| Hero | Overview only, dark green with white text: money put in, three facts for today (worth, gain, SIPs) and a pointer to Plan. Projections never sit on Overview; they live in Plan. |
| Key figures (`.figs`) | 2–4 related numbers in one hairline-divided strip; one may be `lead`. 2-up on phones. |
| Panel | Default container. Stone fill, white (invisible) border, square corners, 24px padding, 30px light card heading. |
| Road ahead | Plan: corpus milestones (₹50 L → ₹10 Cr) pinned on a time axis, from the same numbers as Plan's answer; labels alternate above/below. Vertical list on phones. |
| Allocation bar | Proportional bar + legend with value and share. Never a pie. |
| Module switch | Settings → Modules and Data: one row per module or source, a checkbox, its description and what it needs; "Off on this server" when the install has switched it off. |
| Horizontal / diverging bars | Concentration and gain per stock. |
| Segmented control | View switches and one-of choices (Chart / Table, the return 8 / 10 / 12%, theme). Fully round; the selected option is black with white text. 44px tall on touch screens. |
| Toast | Confirmation with Undo after every delete or reset. |

## Data visualisation rules

- Plan B is always blue (`#2b7bb3`), plan A always slate, money put in always a muted sand dashed line.
- Axes and tables use calendar dates (Jan 2027 – Dec 2027), never "year 7".
- Label data directly when there are four or fewer series; otherwise a legend under the chart.
- No 3D, no pies, no gradients except the soft fade under plan B.
- Every chart has a text equivalent: an aria-label summary or a table nearby.
- Projections add returns monthly at the rate that compounds to the yearly one; each SIP earns from the month after it's paid. One return rate (10% by default) unless the person picks rates by fund type.
- A projection chart draws the same series its answer is computed from, and its caption is built from the current settings, never hard-coded.

## Motion

`--dur-hover` (150 ms) ease-out for state changes, `--dur-panel` (250 ms) for panels and sheets; up to 420 ms for toasts and first paint. Everything stops under `prefers-reduced-motion`.

## Do / don't

- Do keep one primary figure per page. Don't stack four equal stat boxes as the opening.
- Do write empty states that say what to do next. Don't leave "No data".
- Do use the data colours (equity, debt, gold, stocks) only for data. Don't flood surfaces with them.
