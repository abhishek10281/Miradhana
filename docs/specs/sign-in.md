# Sign in with Google

- Status: Shipped
- Owner agent: platform
- Last updated: 2026-12-23

## Problem

Real holdings must not sit on an address anyone can open. A person needs to
prove who they are before they connect a broker, without Miradhana keeping a
password. Single sign-on with Google does that; the owner chose it on
23 Dec 2026.

## User flow

1. The owner fills in four settings once: `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
   `AUTH_GOOGLE_SECRET` and `MIRADHANA_OWNER_EMAILS`
   ([self-hosting.md](../self-hosting.md#set-up-google-sign-in)).
2. A visitor to any page lands on `/signin` and clicks Continue with Google.
3. Google confirms the account and sends them back to the page they asked for.
4. They see their own portfolio, empty at first, and connect a broker in
   Settings → Brokers.
5. Account menu → Sign out ends the session.

An account that is neither an owner nor invited returns to `/signin` with a
line saying it hasn't been invited.

## Screens

- `/signin`: what Miradhana is, a card with Continue with Google, privacy
  facts. One column on the phone.
- The account menu (bottom of the side menu; inside More on the phone) has
  Sign out whenever the install isn't the open demo.
- With sign-in half set up there is no screen: every address answers 503 with
  one line naming the settings still needed.

## Data model

None new. Invited people are in `members`; sign-ins are written to the audit log.

## API

No route changed. Auth.js owns `/api/auth/*`. With sign-in on, every other
route answers `401` without a session, except the two that check their own
Kite sync token.

## Logic

- `signInSetup` in `src/lib/signIn.ts` reads the settings and answers `off`,
  `incomplete` or `ready`, with the names still missing. `AUTH_SECRET` alone is
  `off`: an install without sign-in uses it to encrypt broker tokens.
- `accessMode` in `src/lib/config.ts`: `ready` is `google`; otherwise
  `MIRADHANA_ALLOW_OPEN=true` is `open`; `incomplete`, or a hosted database, is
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
- With the built-in database only owners can sign in; invites need Supabase.

## Checks

- `scripts/test-sign-in.ts`: each missing setting makes sign-in incomplete and
  is named; which access mode follows, with and without a hosted database and
  `MIRADHANA_ALLOW_OPEN`.
- `scripts/agents/sign_in_check.py` (in `npm run verify` and CI) runs the build
  with test settings at desktop and phone width: a visitor is sent to sign in
  and gets no data; the button asks Google with the right client, return address
  and scopes; the owner gets in, sees no demo data, has Connect, and signs out;
  an uninvited account gets no data; half set up answers 503; the demo still
  opens and has no Sign out. It stops at Google's door, so the return from
  Google needs one try with a real client.

## Open questions

- **Sign in, connect, then switch the demo off** as one guided path is planned,
  not built. Still to decide: whether switching the demo off is a setting for
  each person or for the install, and whether it also removes the example
  budget and net worth.
- Whether the public demo stays open with private use on its own address, or
  the one address asks for sign-in. The owner decides.
