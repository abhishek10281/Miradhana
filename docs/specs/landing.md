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

1. The visitor opens `/` and sees the parts of the app as a fan of cards.
2. In the planner they change the goal, the years or the return; the SIP and the sun's face follow. It starts at ₹1 Cr in 15 years at 10%.
3. Further down they tap a question to see how the app answers it.
4. They open the demo, or sign in. Someone already signed in presses Open Miradhana.

## Screens

`/`, without the menu and the ask box:

- **Fan**: headline, seven coloured cards (brokers, SIPs, budget, Miradhana,
  goals, tax, stocks), two speech bubbles, the buttons, and a line saying the
  cards show made-up figures.
- **Planner**: one coloured panel with the SIP a month, the money put in and
  the SIP if it earns nothing; goal, time and assumed return along the bottom;
  under it a line saying it is arithmetic, not a forecast or advice.
- **The sun's face** (`MoodSun`, asked for by the owner) follows the numbers:
  - at the best returns (12%) it giggles: eyes squeezed shut, tongue out, rays and sparkles;
  - below that it smiles and swells less and less, and blinks now and then;
  - at 6% it frowns, darkens and shakes once;
  - at 4% it turns red, trembles and steams;
  - at 2% it swells, explodes, and comes back up scorched and dazed. It explodes
    once each time the choices push it over the edge, not in a loop.

  The line under the controls says it only reacts to the numbers chosen.
  Visitors who ask for less motion get the faces without the movement, and
  the scorched face without the explosion.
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
demo** (when the `demo` source is on) and **Sign in with Google**, which opens Google in a pop-up ([sign-in.md](sign-in.md)); on the public demo, **See
the demo** alone; for someone already signed in, and on a private install without sign-in
(whose data may be real), **Open Miradhana**, which goes to `/overview`.

Who starts here: everyone who opens the main address, signed in or not
([decision 0021](../decisions/0021-three-addresses.md)), and a signed-out visitor
to any page of an install with sign-in. The page's first address, `/welcome`,
leads here.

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
choices into the sun's mood, 1 down to -2, mostly from the return, with every
point under 6% counting double (`SUN_GIGGLES_AT`, `SUN_EXPLODES_AT`); `isOutsideApp` names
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
  answer with the formula, checks the sun giggles at 12%, is angry at 6%, furious at 4% and scorched after exploding at 2%, opens every question, checks the SEBI and
  made-up-figure wording, that no menu shows, that no API is called and that
  nothing scrolls sideways.

- `scripts/agents/sign_in_check.py`: a signed-out visitor to `/` gets this page
  with both buttons; someone signed in gets it with Open Miradhana; the
  public demo gets it with the demo alone, also after See the demo.

## Open questions

None.
