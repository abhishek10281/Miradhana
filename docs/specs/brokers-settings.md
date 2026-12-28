# Brokers settings page

- Status: Shipped (PRs #10, #13, #15)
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
2. Settings → Brokers is one list, **Brokers**, under one line of totals
   (connections, holdings, value today). It has a row per broker, in order:
   Zerodha, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One, then the CAS statement (funds bought
   anywhere).
   Each row says what it reads and how it connects.
3. Every row has one action, **Connect** (**Import** for the CAS), until it
   has a real connection. Connect does what the install allows:
   - Zerodha, INDmoney, Upstox, FYERS and Dhan: open the broker's own sign-in page in a
     pop-up, which closes at the end while this page reloads with the outcome
     (Kite quick connect, INDmoney MCP). On a phone, or when the browser blocks
     the pop-up, the same tab goes there and comes back. With only your
     own Kite app on, it opens
     the Kite keys form instead.
   - Groww, Angel One and the CAS: open the upload under the row.
   - Where it can't work here, it opens a note under the row saying why and
     what fixes it: the public demo ("run your own"), the broker switched off
     (the `MIRADHANA_DATA_SOURCES` key to add), no database or encryption key
     (link to the setup check), or the brokers migration not applied.
4. A broker's connections sit under its row: status, account, holdings,
   value, last sync, and their own Sign in again, Sync now, Upload again and
   Disconnect. The demo's made-up connections carry a Demo pill, no buttons,
   and don't hide Connect.
5. Zerodha with both Kite sources on also offers "Or use your own Kite app",
   which adds SIPs. Below the list: your own Kite app's keys (when `kite` is
   on), the Kite sync token, and manual holdings.

## Screens

- `src/app/settings/brokers/page.tsx` (thin) with `SettingsTabs` (also on
  `/settings`).
- `BrokersSection` renders the list as rows (the Data sources row pattern in
  DESIGN.md), never cards inside a card. Notes and uploads open inline under
  their row. Loading shows skeleton rows.
- Each row starts with the broker's logo tile (`BrokerLogo`), so you see
  which broker Connect signs you in to: Zerodha's mark (Simple Icons, a CC0
  collection), and the others' from the logos their
  own websites serve (downloaded on the owner's Mac on 23 Dec 2026, at his
  pick, and inlined as code, not image files). The CAS statement and your
  own holdings get a document and a list icon in their colour. Names and
  logos are their owners' trademarks and aren't covered by the MIT licence
  (README, "More").
- General settings has no broker, Kite or holdings sections.
- Desktop 1440 px and phone 390 px: the same order; on phones a connection's
  buttons move under its facts.
- 23 Dec 2026: reworked from a grid of connector cards after a design review
  (Impeccable's critique, layout and polish playbooks).
- 23 Dec 2026, later: distilled (Impeccable's distill playbook) after the
  owner asked to click and connect every broker. Two panels (Your brokers,
  Add a broker) and a folded "off on this install" group became one list
  with one Connect per broker. Removed: the read-only line repeated under the
  page title, the made-up-connections notice (the Demo pill says it), the
  setup notice shown before anyone asked (each Connect explains instead), and
  a second row per connector for brokers with two ways in.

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

`src/lib/brokers.ts`: `CONNECTORS` lists the six connectors (Kite quick
connect, your own Kite app, Groww's holdings file, INDmoney MCP, Upstox MCP, FYERS MCP, Dhan MCP, Angel One's holdings file, CAS
statement) with the data source each needs; `connectorCatalog(sources)`
marks which are on, which are disabled on the demo (all but the CAS, which
counts as on there), and which have a connection of their own (the demo's
made-up connections don't count). `brokerRows(connectors, ready)` turns them
into one row per broker: the connector Connect uses (the first this install
can use) and what Connect does (`sign-in` with its address from
`signInPath`, `keys`, `upload`, or `blocked` with the reason and the data
source that switches it on).

Since 23 Dec 2026 the default data sources include `kite-mcp` and
`indmoney-mcp`, `upstox-mcp`, `fyers-mcp`, `dhan-mcp` ([decision 0015](../decisions/0015-sign-in-brokers-on-by-default.md)),
so on a normal install with a database and an encryption key every broker
connects in one click.

## Privacy and security

Nothing new is read or stored. Tokens stay encrypted; the page only shows
status. A switched-off broker's note names the environment setting, never a value.

## Checks

- Unit: `scripts/test-brokers.ts` covers `connectorCatalog` (on, off, demo)
  and `brokerRows` (each reason Connect can't work, the CAS on the demo,
  Zerodha's two ways in, made-up connections); `scripts/test-modules.ts` the
  new defaults; `scripts/test-platform.ts` keeps an empty environment free of
  warnings.
- Feature: `scripts/agents/features/brokers.py` opens Settings → Brokers,
  checks the four rows in order, clicks every Connect and expects a sign-in
  address, an upload or a note that says why, checks each connection sits
  under its broker with no buttons when made up, that the General tab no
  longer carries brokers, and that Overview's "Manage brokers" link lands on
  the page. `cas.py` imports its statement from the CAS row.
- `scripts/test-broker-sign-in.ts` and `scripts/agents/broker_sign_in_check.py`:
  the pop-up's addresses, and a whole sign-in against a stand-in broker that
  cuts its link to the opening window; agreed, refused, blocked and on a phone.
- Smoke: `/settings/brokers` is in the page list.

## Open questions

- A connected-broker health summary on General settings (count and any that
  need signing in again) if people miss the tab.
