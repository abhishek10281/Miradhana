# Sign in with Google, and the demo at /demo

- Status: Shipped (PR #24); sign-in moved to the landing page on 24 Dec 2026
- Owner agent: platform
- Last updated: 2026-12-24

## Problem

Real holdings must not sit on an address anyone can open. A person needs to
prove who they are before they connect a broker, without Miradhana keeping a
password. Single sign-on with Google does that; the owner chose it on
23 Dec 2026.

## User flow

1. The owner fills in four settings once: `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
   `AUTH_GOOGLE_SECRET` and `MIRADHANA_OWNER_EMAILS`
   ([self-hosting.md](../self-hosting.md#set-up-google-sign-in)).
2. A visitor to any page lands on the [landing page](landing.md) and presses Sign in with Google.
   On a desktop Google opens in a pop-up; on a phone, or when the browser blocks
   the pop-up, it opens in the same tab.
3. Google confirms the account. The pop-up closes and the page they asked for opens.
4. An invited person first [connects their own database](personal-databases.md). Then they see their own portfolio, empty at first, and connect a broker in
   Settings → Brokers.
5. Account menu → Sign out ends the session.

A visitor without an account presses See the demo on the landing page, or opens `/demo`, and gets the whole app with made-up numbers at `/demo/overview`. The bar on
top leads back to sign in. Someone signed in who opens `/demo` is asked to sign
out first.

An account that is neither an owner nor invited returns to the landing page with a
line saying it hasn't been invited.

## Screens

- The [landing page](landing.md) (`/`) is the sign-in page too: the
  owner asked on 24 Dec 2026 to drop the separate one. Above the headline it says
  why the last try failed, or "Sign in to open that page" to someone sent there
  from another page. The old `/signin` and `/welcome` addresses lead there. After sign-in the app opens at `/overview`, or at the page they asked for.
- `/signin/done`: where Google's sign-in ends. It closes the pop-up; nobody stays on it.
- The demo: every page as usual under a bar, "Demo. Every number here is made up,
  and changes aren't saved", with Sign in. No Connect Kite line, export or delete.
- `/demo` when signed in: one line and "Sign out and see the demo".
- The account menu (bottom of the side menu; inside More on the phone) has
  Sign out whenever the install isn't the open demo.
- With sign-in half set up there is no screen: every address answers 503 with
  one line naming the settings still needed.

## Data model

None new. Invited people are in `members`; sign-ins are written to the audit log.

## API

No route added. `GET /api/me` can answer `access: "demo"`. Auth.js owns `/api/auth/*`. With sign-in on, every other
route answers `401` without a session, except the two that check their own
Kite sync token, and the demo's reads below.

## Logic

- `src/middleware.ts` alone decides who is a demo visitor: no session, `demo`
  among the data sources, and a page under `/demo` or, for `/api`, the
  `miradhana-demo` cookie that those pages set.
  It marks their requests with `x-miradhana-demo` and strips that header from
  every other request. Anything but reading (and `POST /api/ask`, ready-made
  questions only) answers 403; broker sign-ins and setup are shut.
- The pop-up (`SignInButton`) opens empty within the click, because browsers
  block one that opens later; a server action then returns Google's address for
  it. `/signin/done` reports back over a `BroadcastChannel`, since Google's pages
  may cut the link between the two windows. A pop-up rather than Google's own
  button: that needs a script from Google, which the content security policy
  forbids, and Google doesn't allow its sign-in inside a frame.
- `safeReturnPath` drops any address that would leave Miradhana after sign-in.
- `src/lib/db.ts` picks the database per request, so no route can send a demo
  visitor to real data. The demo's own database is always in memory: rows left
  by the no-sign-in user in `MIRADHANA_DATA_DIR` may be real, so they are not reused.
- Going from your own data to the demo is a full page load, because a move
  inside the app would keep your holdings in the page's memory.
- Only opening a page renews the 30-day session (`opensPage`,
  `withoutSessionRenewal`). Auth.js renews it on every request, so an answer
  still on its way when someone pressed Sign out signed them back in.
- The demo never uploads settings, and signing in clears its cookie and copy.
- `signInSetup` in `src/lib/signIn.ts` reads the settings and answers `off`,
  `incomplete` or `ready`, with the names still missing. `AUTH_SECRET` alone is
  `off`: an install without sign-in uses it to encrypt broker tokens.
- `accessMode` in `src/lib/config.ts`: `ready` is `google`; otherwise
  `MIRADHANA_ALLOW_OPEN=true` is `open`; `incomplete`, or a database of its own
  (Supabase or your own database), is
  `locked`; anything else is `open`. Before 23 Dec 2026 `incomplete` was `open`,
  so one forgotten setting served the app to everyone.
- Demo data belongs to the open demo's local user, so a signed-in person never
  sees it, whether or not `demo` is among the data sources.
- `SignOut` reads no settings: pages are prerendered, so what it read would be
  the build's settings, and Sign out went missing on an app built before
  sign-in was set up. The account menu decides from `/api/me` instead.

## Privacy and security

- Google is asked for `openid email profile` only. No password reaches Miradhana.
- Only a verified Google email that is an owner or invited gets a session, and
  every API route checks that again.
- The locked message names settings, never their values.
- Invites work with every database, the built-in one included. On a server that keeps no
  files they need a hosted one. Invited people [bring their own database](personal-databases.md).

## Checks

- `scripts/test-sign-in.ts`: each missing setting makes sign-in incomplete and
  is named; which access mode follows, with and without Supabase or your own database and
  `MIRADHANA_ALLOW_OPEN`.
- `scripts/agents/sign_in_check.py` (in `npm run verify` and CI) runs the build
  with test settings at desktop and phone width: a visitor is sent to sign in
  and gets no data; the button asks Google with the right client, return address
  and scopes; the owner gets in, sees no demo data, has Connect, and signs out;
  an uninvited account gets no data; the demo
  shows only made-up data, refuses every save (Settings → Database included), never replaces a session and never asks the install's own database; half set up answers 503; the demo still
  opens and has no Sign out. It stops at Google's door, so the return from
  Google needs one try with a real client.

## Open questions

- **Sign in, connect, then switch the demo off** as one guided path is planned,
  not built. Still to decide: whether switching the demo off is a setting for
  each person or for the install, and whether it also removes the example
  budget and net worth.
