# Brokers settings page

- Status: Shipped
- Owner agent: finance-brokers
- Last updated: 2026-12-22

## Problem

Broker connections were spread over the long Settings page: the Brokers
list, the Kite app keys, the Kite sync token and the holdings CSV each sat in
their own section among modules, alerts and account settings, and the
"Add a broker" list only showed connectors switched on for the install. The
owner asked for one settings page for every broker connector.

## User flow

1. Settings has two tabs: **General** and **Brokers**. Overview's By-broker
   card and every "connect" link go straight to Settings → Brokers.
2. Settings → Brokers shows, top to bottom: what's connected (status, holdings,
   last sync, Sync now, Upload again, Disconnect), then **All connectors**:
   every way Miradhana can read holdings, one card each.
3. Each connector card says what it reads and where it stands: Connected, Not
   connected with its Connect / Upload / Read button, or Off on this install
   with the data source the owner switches on. Upload connectors (Angel One,
   CAS) keep their button once connected, to upload a newer file.
4. Below: your own Kite app (keys), the Kite sync token, and manual holdings.

## Screens

- `src/app/settings/brokers/page.tsx` (thin) with `SettingsTabs` (new, also
  on `/settings`).
- `BrokersSection` keeps the connected list; its "Add a broker" list becomes
  **All connectors**: a grid of cards (two columns on desktop, one on phone),
  each with the broker pill, the connector's name, a state pill, one line on
  what it reads, and one action.
- General settings loses the broker, Kite and holdings sections.
- Desktop 1440 px and phone 390 px: the same order; cards stack on phone.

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
