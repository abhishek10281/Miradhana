# Brokers settings page

- Status: Shipped
- Owner agent: finance-brokers
- Last updated: 2026-12-23

## Problem

Broker connections were spread over the long Settings page: the Brokers
list, the Kite app keys, the Kite sync token and the holdings CSV each sat in
their own section among modules, alerts and account settings, and the
"Add a broker" list only showed connectors switched on for the install. The
owner asked for one settings page for every broker connector.

## User flow

1. Settings has two tabs: **General** and **Brokers**. Overview's By-broker
   card and every "connect" link go straight to Settings → Brokers.
2. Settings → Brokers shows two panels. **Your brokers** opens with one line
   of totals (connections, holdings, value today), then a row per connection
   (status, holdings, last sync, Sync now, Upload again, Disconnect).
3. **Add a broker** says up front that Miradhana only reads. It lists the
   connectors this install switches on, each with what it reads and one
   action (Connect, Upload, Read a CAS statement, or a Connected pill). Upload
   connectors (Angel One, CAS) keep their button once connected, to upload a
   newer file.
4. The connectors that are off fold under "N more connectors are off on this
   install", with one line naming the `MIRADHANA_DATA_SOURCES` keys that
   switch them on. The group opens by itself when nothing else is on.
5. Below: your own Kite app (keys), the Kite sync token, and manual holdings.

## Screens

- `src/app/settings/brokers/page.tsx` (thin) with `SettingsTabs` (also on
  `/settings`).
- `BrokersSection` renders both panels as rows (the Data sources row pattern
  in DESIGN.md), never cards inside a card. Made-up demo connections show one
  notice instead of a line each, and no Sync or Disconnect buttons. A missing
  database or encryption key is a notice with a link to the setup check.
  Loading shows skeleton rows.
- General settings has no broker, Kite or holdings sections.
- Desktop 1440 px and phone 390 px: the same order; on phones each row's
  action moves under its text.
- 23 Dec 2026: reworked from a grid of connector cards after a design review
  (Impeccable's critique, layout and polish playbooks): nested cards, a line
  repeated on every made-up connection, buttons that could never work on the
  demo, and the same setting hint on three cards.

## Data model

None.

## API

- `GET /api/brokers` (changed): `options` is replaced by `connectors`: every
  connector with `id`, `broker`, `label`, `method`, `reads`, `dataSource`,
  `on` (its data source is enabled) and `disabled` (the public demo, except
  the CAS statement).
- Sign-in callbacks (`/api/brokers/<broker>/callback`, `/api/kite/callback`,
  `/api/kite-mcp/callback`) and `/api/kite/login` without keys now return to
  `/settings/brokers` by default, where their messages show.

## Logic

`src/lib/brokers.ts`: `CONNECTORS` lists the five connectors (Kite quick
connect, your own Kite app, Groww MCP, Angel One holdings file, CAS
statement) with the data source each needs; `connectorCatalog(sources)`
marks which are on, which are disabled on the demo (all but the CAS, which
counts as on there), and which have a connection of their own (the demo's
made-up connections don't count). It replaces
`addOptions`, which only listed the connectors that were on.

## Privacy and security

Nothing new is read or stored. Tokens stay encrypted; the page only shows
status. "Off on this install" names the environment setting, never a value.

## Checks

- Unit: `scripts/test-brokers.ts` covers `connectorCatalog` (on, off, demo).
- Feature: `scripts/agents/features/brokers.py` opens Settings → Brokers,
  checks every connector from `/api/brokers` has a card with its state, that
  the General tab no longer carries the broker list, and that Overview's
  "Manage brokers" link lands on the page. `cas.py` reads its statement there.
- Smoke: `/settings/brokers` is in the page list.

## Open questions

- A connected-broker health summary on General settings (count and any that
  need signing in again) if people miss the tab.
