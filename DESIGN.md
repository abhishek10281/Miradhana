---
name: Miradhana
description: A plug-and-play financial planner: plan your future wealth. Warm-paper days, ink nights, serif figures, tonal depth, one indigo accent.
colors:
  canvas: "#f5f1ea"
  surface: "#fffdf9"
  surface-2: "#efe9df"
  sunken: "#ebe4d8"
  hairline: "#e2d9cb"
  ink: "#1d1b18"
  ink-2: "#4c463e"
  mute: "#6f685e"
  accent: "#3b4a9e"
  accent-soft: "#e2e5f4"
  gain: "#1f6b4f"
  loss: "#b4442f"
  warn: "#8a5a10"
  night-canvas: "#111113"
  night-surface: "#1a1a1e"
  night-accent: "#a9b4f2"
  night-gain: "#7ccfa6"
data:
  plan-a: "#5e6673"
  plan-b: "#3b4a9e"
  invested: "#b9ae9c"
  equity: "#2f7a5c"
  debt: "#4b6fa8"
  gold: "#b07a1f"
  stocks: "#8a4f7d"
typography:
  display: { family: "Fraunces Variable", weight: 450-500, use: "page titles, hero and key figures" }
  ui: { family: "Inter Variable", weight: 400-600, use: "everything read or operated" }
  scale: [12, 13, 15, 18, 24, 32, "clamp(36, 56)"]
rounded: { sm: 10px, md: 16px, hero: 22px, pill: 999px }
spacing: [4, 8, 12, 16, 24, 32, 48]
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
4. **Tonal depth, no shadows.** Canvas, surface, surface-2, sunken: one step at a time. Hairlines separate; shadows are only for the toast and the mobile sheet.
5. **One accent.** Indigo (the dawn sky before sunrise) marks the primary figure, plan B and focus. Gains stay green and losses use clay, never pure red, so money colours never compete with the brand. Errors use red.
6. **Numbers are type.** Tabular lining figures everywhere; Fraunces for headline figures; full rupees (₹23,09,588) where exactness matters, lakh/crore (₹7.68 Cr) for projections.
7. **Phone first-class.** Five-tab bar (the first four enabled modules + More), safe areas, 44px targets, tables become two-line rows. The same structure will carry into the iOS app.

## Logo

A rising sun over the horizon: a half disc sitting on a horizon line, with a shorter second line beneath it and a small star above (a sun rising: "the future" over "the ground"). The sun carries the accent (indigo by day, periwinkle by night); the lines follow the ink colour. App icon: a cream sun and lines on indigo (#3b4a9e), 14/64 corner radius. It is built from four simple shapes so it holds at 16 px.

## Themes

- **Day** (`data-theme="light"`): warm paper `#f5f1ea`, surfaces `#fffdf9`, ink `#1d1b18`.
- **Night** (`data-theme="dark"`): ink `#111113`, surfaces `#1a1a1e`, accent lifts to `#a9b4f2`, gains to `#7ccfa6`; data colours lighten one step to stay AA on dark.
- **Default is Auto: it follows the device** (light or dark, and live when the device switches). Picking Day or Night in the toggle overrides it; the choice persists locally and is applied before paint (no flash). The browser and iPhone status-bar colour follows the same choice.

## Components

| Component | Use |
|---|---|
| Hero | Overview only: money put in, three facts for today (worth, gain, SIPs) and a pointer to Plan. Projections never sit on Overview; they live in Plan. |
| Key figures (`.figs`) | 2–4 related numbers in one hairline-divided strip; one may be `lead`. 2-up on phones. |
| Panel | Default container. Surface fill, hairline, 16px radius, 24px padding. |
| Road ahead | Plan: corpus milestones (₹50 L → ₹10 Cr) pinned on a time axis, from the same numbers as Plan's answer; labels alternate above/below. Vertical list on phones. |
| Allocation bar | Proportional bar + legend with value and share. Never a pie. |
| Module switch | Settings → Modules and Data: one row per module or source, a checkbox, its description and what it needs; "Off on this server" when the install has switched it off. |
| Horizontal / diverging bars | Concentration and gain per stock. |
| Segmented control | View switches and one-of choices (Chart / Table, the return 8 / 10 / 12%, theme). The selected option is the raised white one; choices that pick a value use this, not dark chips. 44px tall on touch screens. |
| Toast | Confirmation with Undo after every delete or reset. |

## Data visualisation rules

- Plan B is always indigo, plan A always slate, money put in always a muted sand dashed line.
- Axes and tables use calendar dates (Jan 2027 – Dec 2027), never "year 7".
- Label data directly when there are four or fewer series; otherwise a legend under the chart.
- No 3D, no pies, no gradients except the soft fade under plan B.
- Every chart has a text equivalent: an aria-label summary or a table nearby.
- Projections add returns monthly at the rate that compounds to the yearly one; each SIP earns from the month after it's paid. One return rate (10% by default) unless the person picks rates by fund type.
- A projection chart draws the same series its answer is computed from, and its caption is built from the current settings, never hard-coded.

## Motion

150 ms ease-out for state changes; 200–420 ms for toasts, sheets and first paint. Everything stops under `prefers-reduced-motion`.

## Do / don't

- Do keep one primary figure per page. Don't stack four equal stat boxes as the opening.
- Do write empty states that say what to do next. Don't leave "No data".
- Do use the data colours (equity, debt, gold, stocks) only for data. Don't flood surfaces with them.
