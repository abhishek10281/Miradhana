# Landing page

- Status: Shipped
- Owner agent: platform
- Last updated: 2026-12-24

## Problem

Someone who hears about Miradhana needs to know what it does, whether it is
safe and what it is not, before signing in or running a copy. Until now a
visitor met either the sign-in page or a demo with no introduction. The owner
asked for a landing page on 24 Dec 2026, and that it be clear Miradhana isn't
registered with SEBI and is only a planner.

## User flow

1. The visitor opens `/`, is sent to the landing page and sees the parts of the app as a fan of cards.
2. In the planner they change the goal, the years or the return; the SIP and the sun's face follow. It starts at ₹1 Cr in 15 years at 10%.
3. Further down they tap a question to see how the app answers it.
4. They open the demo, or sign in.

## Screens

`/welcome`, without the menu and the ask box:

- **Fan**: headline, seven coloured cards (brokers, SIPs, budget, Miradhana,
  goals, tax, stocks), two speech bubbles, the buttons, and a line saying the
  cards show made-up figures.
- **Planner**: one coloured panel with the SIP a month, the money put in and
  the SIP if it earns nothing; goal, time and assumed return along the bottom;
  under it a line saying it is arithmetic, not a forecast or advice.
- **The sun's face** (`MoodSun`, asked for by the owner): it smiles and swells
  as the assumed return, the goal or the years go up, and frowns, darkens and
  shakes once as they go down. The line under the controls says it only reacts
  to the numbers chosen. Without motion for visitors who ask for less.
- **Questions**: five questions and, beside them, a small copy of the app's
  answer, marked "Made-up figures".
- **Steps**: four overlapping cards, from connecting a broker to following SIPs.
- **Brokers**, **A planner, not an adviser** (what it does and doesn't do),
  **privacy**, **common questions**, a last pair of buttons, and a footer with
  the full disclaimer.

On the phone the fan becomes two rows, the planner stacks (answer, sun, controls), questions
sit above their answer and every list is one column. No loading or error
states: the page asks the server for nothing.

The buttons follow the install (`landingDoors`): with Google sign-in, **See the
demo** (when the `demo` source is on) and **Sign in**; on the public demo, **See
the demo** alone; on a private install without sign-in, **Open Miradhana**,
because its data may be real.

Who starts here: a signed-out visitor to `/` on an install with sign-in, and
a visitor to `/` on the public demo until they press See the demo. A private
install without sign-in still opens the app at `/`.

Layout ideas came from Tapetide's landing page (ask first, questions as a way
in); none of its branding or words are used. The cards, the fan and the staircase
follow the style of a Dribbble shot the owner sent (26504074), redrawn with
Miradhana's own colours and content. The owner chose this over a first version
with the logo's horizon as the planner; pictures of both are in
[design/](../design/README.md).

## Data model

None.

## API

None. The menu and the settings sync stay off on this page, so it makes no API calls.

## Logic

`src/lib/landing.ts`: `examplePlan` runs Plan's own `simulateGoal` from
nothing, with a flat SIP and one return added monthly; `sunMood` turns the
choices into the sun's mood, -1 to 1, mostly from the return; `isOutsideApp` names
the screens that stand outside the app. The tax example is checked against
`src/lib/incomeTax.ts`, so a change of rules fails a test rather than leaving
an old figure on the page.

## Privacy and security

The page itself sets no cookies, tracks nothing and sends nothing; opening the demo sets the demo's cookie. Wording rules: planning and analytics
only; no recommendation of a fund or stock; no promised, past or "expected"
return; every projection sits beside the figure with no return.

## Checks

- `scripts/test-landing.ts`: the example SIP against the annuity formula, every
  choice ends on the goal, returns never make the SIP nothing, the sun's mood
  rises with the return and the goal, the tax figures
  match the Tax tab's rules.
- `scripts/agents/features/landing.py`: works every control and compares the
  answer with the formula, checks the sun is happy at 12% and angry at 6%, opens every question, checks the SEBI and
  made-up-figure wording, that no menu shows, that no API is called and that
  nothing scrolls sideways.

- `scripts/agents/sign_in_check.py`: a signed-out visitor to `/` gets this page
  with both buttons; the public demo gets it with the demo alone, and `/` opens
  the app after See the demo.

## Open questions

None.
