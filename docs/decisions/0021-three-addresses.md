# 0021: The landing page, the app and the demo each have their own address

- Status: Accepted
- Date: 2026-12-24

## Context

The main address showed the landing page, the app or the demo depending on a
session or on a cookie left by an earlier look at the demo
([0017](0017-demo-route.md)). The owner opened the main address, got the demo
and asked why. They then asked for the landing page at the root, the signed-in
app at `/overview` and the demo at `/demo/overview`.

## Decision

- `/` is the landing page for everyone. Someone signed in gets a button into the app there.
- The app starts at `/overview`. Its other addresses don't change.
- Every page of the demo has its address under `/demo`. Middleware serves
  `/demo/plan` with the page at `/plan`, so there is one page to maintain.
- Links inside the app go through `AppLink`, which keeps them under `/demo` in the demo.
- The demo cookie only answers the demo's requests to `/api`; it no longer
  decides what a page address opens.

0017 avoided a second address per page because one missed link would drop a
visitor out of the demo. Three things cover that now: one link component, a
redirect back for a plain link followed from a demo page, and a check that walks
every link in the demo. A missed link can't reach real data: the plain address
asks for sign-in.

## Consequences

- An address says what it opens, whatever the browser did before.
- A private install without sign-in starts with the landing page too, one press
  from the app. Bookmark `/overview` to skip it; an installed app starts there.
- Old bookmarks of `/?tab=holdings` open the landing page.
- New code must use `AppLink` and `useAppPath` instead of Next's `Link` and `usePathname`;
  ESLint refuses those two.
