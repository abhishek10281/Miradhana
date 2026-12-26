# Miradhana system design

How the parts of Miradhana that carry risk are designed, and why: sign-in,
broker connections, stored data, secrets, and what happens when something
fails. Read this to understand or change the design. For routes, tables and
files, use the [architecture document](architecture.md) and the
[API reference](api.md); this page links to them instead of repeating them.

**Contents:** [Goals](#1-goals-and-limits) · [Trust boundaries](#2-trust-boundaries) ·
[Authentication](#3-authentication-and-access) · [Broker connections](#4-broker-connections) ·
[Portfolio sync](#5-portfolio-sync) · [Data storage](#6-data-storage) ·
[Secrets](#7-secrets-and-keys) · [Statements and Ask](#8-statements-and-ask) ·
[Failures](#9-when-something-fails) · [Where it runs](#10-where-it-runs) ·
[Known limits](#11-known-limits) · [Changing the design](#12-changing-the-design)

## 1. Goals and limits

| Goal | What the design does about it |
| --- | --- |
| Works with nothing set up | Every outside service is optional; with no settings it runs on made-up data in a built-in database |
| Never touches a person's money | Brokers are read-only, enforced by one check every broker tool call passes through |
| Never opens by accident | A half-finished setup locks the app instead of serving it without sign-in |
| One person never sees another's data | The server works out who is asking and filters every query by that person; invited people's data is in databases of their own |
| Miradhana holds as little as it can | Invited people keep their money data in a database they own; the install keeps the encrypted way to it |
| A leaked database is not a leaked broker account | Tokens and keys are encrypted with a key kept outside the database |
| A broker being down never looks like a sale | Holdings that couldn't be read keep their last saved values |

Not goals: placing orders, personal investment advice, live prices by the
second, and serving many unrelated customers from one install. Miradhana is for
one person, a family or a small group on their own server.

## 2. Trust boundaries

Each line crossing a box is a place where something is checked.

```mermaid
flowchart LR
  subgraph browser["Browser (not trusted)"]
    page["Pages"]
    pdf["Statement reader<br/>files stay here"]
  end
  subgraph server["Miradhana server (trusted)"]
    gate["middleware<br/>who is this, is this part on?"]
    routes["API routes<br/>who is this, checked again"]
    readonly["read-only check"]
    vault["encrypt and decrypt"]
  end
  google["Google"]
  brokers["Brokers"]
  database[("Database<br/>secrets arrive encrypted")]
  key["Master key<br/>server environment"]

  page -->|session cookie| gate --> routes
  pdf -->|fund rows only| gate
  gate <-->|sign-in| google
  routes --> readonly -->|person's own token| brokers
  routes -->|always filtered by person| database
  routes --> vault --> database
  key --> vault
```

- The browser talks only to Miradhana. It never holds a broker token, a
  database key or another person's rows.
- The database has row level security on with no policies, so its public key
  reads nothing. The server uses its own key, so **the filter by person in each
  query is the real guard**. Every new query needs one.
- An invited person's database is outside Miradhana. Its answers are data, its
  address is checked before connecting, and the connection is encrypted over the internet.
- Whoever can read the server's environment can read everything. That machine
  is the thing to protect.

## 3. Authentication and access

### Who can ask for something

| Who | How they prove it | What they can do |
| --- | --- | --- |
| Owner | Google sign-in, e-mail in `MIRADHANA_OWNER_EMAILS` | Everything, including people, setup and the database |
| Invited member | Google sign-in, e-mail in the `members` table | Their own data only, once they connect their own database |
| Demo visitor | An address under `/demo`, whose cookie also covers its data requests | Look at made-up data; nothing is saved |
| Sync script | A personal Kite sync token in the `Authorization` header | Send holdings or withdrawal records for the token's owner, on two routes |
| Local user | Nothing, on an install with no sign-in | Everything, as the one local person |

Miradhana keeps no passwords. Google confirms the person, and Miradhana decides
whether that person is allowed in.

### Which mode an install is in

```mermaid
flowchart TD
  start([Settings on the server]) --> ready{All four sign-in<br/>settings there?}
  ready -- yes --> google[google<br/>owners and invited people]
  ready -- no --> purpose{MIRADHANA_ALLOW_OPEN<br/>is true?}
  purpose -- yes --> open[open<br/>one local user, no sign-in]
  purpose -- no --> partly{Some sign-in settings there,<br/>or a database of its own?}
  partly -- yes --> locked[locked<br/>every request answers 503]
  partly -- no --> open
```

The lock is deliberate. If one forgotten setting opened the app, its owner
would believe it was protected while anyone could read it.

### Signing in

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant M as Miradhana
  participant G as Google
  participant D as Database
  P->>M: Sign in with Google
  M->>G: send the person to Google
  G-->>M: e-mail, and whether Google verified it
  M->>M: verified? owner?
  opt not an owner
    M->>D: invited?
  end
  alt allowed
    M-->>P: session cookie, 30 days
    M->>D: activity log: signed in
  else not allowed
    M-->>P: not invited
  end
  P->>M: any later request
  M->>M: middleware reads the cookie
  M->>D: the route checks the invite again (kept 60 seconds)
```

| Choice | Why |
| --- | --- |
| The session is an encrypted cookie, not a database row | Middleware can check it with no database, and sign-in works on any of the supported databases |
| The invite is checked again on every data request | The cookie lasts 30 days, so removing someone has to work without waiting for it to end. It takes effect within 60 seconds |
| Owners come from the server's environment | Nobody can make themselves an owner through the app or the database |
| Only opening a page renews the session | An answer still on its way could otherwise undo a sign-out |
| The demo has a separate database in memory | One place, `src/lib/db.ts`, decides this for every query, so a route can't send a demo visitor to real data |
| Sync tokens are stored as a hash | The database can't be used to recover them. Wrong tokens are limited to ten per address in 15 minutes |

Connecting a database is stricter: the install's is for owners only, each
invited person can change only their own, and both take requests from Miradhana's own
pages only, ten tries in ten minutes.

More: [architecture, section 2](architecture.md#2-sign-in-and-access),
[sign-in record](../specs/sign-in.md), decisions [0010](../decisions/0010-plug-and-play.md)
and [0017](../decisions/0017-demo-route.md).

## 4. Broker connections

### The ways in

| Broker | How it connects | What is stored | How long it lasts |
| --- | --- | --- | --- |
| Zerodha, quick connect | Sign-in on Zerodha's page (Kite MCP) | Encrypted access token | Until 6 AM India time at the latest |
| Zerodha, own Kite app | Your API key and secret, then sign-in | API key, encrypted secret and access token | Until 6 AM India time |
| INDmoney, Upstox, FYERS, Dhan | Sign-in on the broker's page (its MCP server) | Encrypted access token, and refresh token when the broker gives one | As long as the broker says; renewed when it can be |
| Groww, Angel One | Upload the broker's holdings file, read in the browser | Holdings only | Until the next upload |
| CAS statement | Read in the browser | Fund rows only | Until the next upload |
| Sync script | Personal Kite sync token | Hash of the token | Until it is replaced or removed |

MCP is the protocol brokers offer for assistants to read an account. Miradhana
never sees a broker password: people type it on the broker's own page.

### Signing in to a broker

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant M as Miradhana
  participant B as Broker
  participant D as Database
  P->>M: Connect
  M->>B: find its sign-in addresses, register once
  M->>M: make a one-time state and a secret verifier
  M-->>P: go to the broker (state and verifier in cookies, 10 minutes)
  P->>B: sign in on the broker's page
  B-->>M: back with a code and the state
  M->>M: same state? then open the verifier
  M->>B: code and verifier
  B-->>M: token
  M->>D: save the token, encrypted for this person and connection
  M->>B: read holdings once
  M-->>P: connected
```

- **State** proves the answer belongs to the sign-in this browser started.
- **The verifier** (PKCE) makes a stolen code useless without the cookie. The
  verifier is encrypted, and page scripts can't read the cookies.
- After sign-in people only return to a page inside Miradhana, never to an
  address someone put in the link.
- The own Kite app uses Zerodha's older login: a state, then a checksum made
  with the API secret in place of the verifier.

### The life of a connection

| State | How it gets there | What people see | How it leaves |
| --- | --- | --- | --- |
| `connected` | Signed in, and holdings could be read | Holdings, and when they were last read | A read that fails |
| `expired` | The broker refused the token and it couldn't be renewed | "Sign in again"; holdings stay | Signing in again |
| `error` | The broker didn't answer, or not in a shape Miradhana can read | The reason; holdings stay | The next read that works |
| `no-holdings-tool` | The broker offers no tool Miradhana may read holdings with | The reason; holdings stay | The next read that works |
| `uploaded` | A file was uploaded (Groww, Angel One, CAS) | Holdings from that file | Disconnecting |

Zerodha keeps no state: its token is valid or it isn't.
Disconnecting deletes the tokens and takes that broker's holdings out of the
current portfolio. Earlier snapshots keep them, so history stays true.

### Read-only

Kite MCP also offers tools that place orders. Every MCP tool call
passes `assertReadOnlyCall` before anything is sent, which refuses the call unless:

1. the tool is on a fixed list of read tools,
2. its mode, if it has one, is on the list for that tool, and
3. no name or argument mentions an action such as order, sell or transfer.

A list of allowed tools is safer than a list of forbidden ones: a tool the
broker adds tomorrow is refused until someone allows it. The own Kite app
doesn't use MCP; its code only has calls that read, sign in and sign out.

More: [architecture, sections 3](architecture.md#3-connecting-kite) and
[4k](architecture.md#4k-brokers-one-portfolio-from-several),
[brokers record](../specs/brokers.md), decisions [0003](../decisions/0003-kite-mcp-quick-connect.md),
[0011](../decisions/0011-brokers.md) and [0015](../decisions/0015-sign-in-brokers-on-by-default.md).

## 5. Portfolio sync

There is no background job. A sync runs when someone opens the app, comes back
to it after a minute, or presses sync; the sync script can also send holdings.

```mermaid
flowchart TD
  open([App opened]) --> read["Read every connected broker<br/>at the same time"]
  read --> any{Any answered?}
  any -- no --> last["Show the last saved portfolio<br/>and say so"]
  any -- yes --> merge["Replace those brokers' holdings,<br/>keep the others as last saved"]
  merge --> twice["Leave out what a second broker<br/>only shows as a linked account"]
  twice --> changed{Anything changed?}
  changed -- no --> show([Show it])
  changed -- yes --> save["Save one snapshot<br/>and the money moves it implies"] --> show
```

| Choice | Why |
| --- | --- |
| Save whole snapshots | History, returns and SIP checks all come from comparing one with the next |
| Save only on a change | Opening the app twenty times a day must not make twenty copies |
| Keep unread brokers | A signed-out broker would otherwise look like selling everything. For the same reason a sync that can't read what is saved now stops, and saves nothing |
| A direct connection beats a linked one | INDmoney also shows accounts from other brokers; counting both would double the money |
| Zerodha quick connect saves no SIP list | It doesn't offer one, and an empty list would look like every SIP was cancelled |

## 6. Data storage

The rest of the code can't tell which database it is using. `src/lib/db.ts` picks
it for each query, in this order:

1. a demo visitor: the demo's own database, always in memory;
2. an invited person's money data and settings: the database they connected
   ([decision 0020](../decisions/0020-personal-databases.md)). With none connected the query is refused;
3. Supabase, when its settings are there;
4. your own Postgres, MySQL, MariaDB or SQLite: the address in the environment first, then the one saved in Settings;
5. the built-in Postgres, in a folder or in memory.

From 3 on it is the install's database. It holds the owners' data and what runs the
service: invites, activity, errors and invited people's encrypted connections. With
`MIRADHANA_SHARED_DATABASE=true` it holds everyone's data and step 2 doesn't apply.

A saved address that can't be opened is an error. Miradhana never falls back to
another database, because an empty portfolio would look like lost data.

- **Whose rows**: every personal table has the person's lower-case e-mail as
  `user_id`. Export and deletion find these tables from the migrations, so a new
  table is covered without extra code.
- **History**: settings keep every earlier value, and snapshots are added,
  not overwritten.
- **Money in a transaction**: a snapshot, its holdings and its money moves are
  saved together or not at all.

More: [database reference](../database/README.md), decisions
[0001](../decisions/0001-supabase-server-only.md), [0018](../decisions/0018-database-in-settings.md)
and [0019](../decisions/0019-own-sql-per-database.md).

## 7. Secrets and keys

```mermaid
flowchart LR
  master["Master key<br/>server environment"] -->|locks| data["Data key<br/>new for each secret"]
  data -->|locks| secret["Broker token, API secret<br/>or database address"]
  place["Table, column and person"] -->|bound into both| secret
```

- Each secret has its own data key, and the master key only locks data keys.
- A secret opens only in the row it was saved for. Copied to another person's
  row, it doesn't open.
- To change the master key, the old one stays readable beside it until
  **Encrypt again** in Settings has moved every secret.
- Without `MIRADHANA_ENCRYPTION_KEY` the master key is made from `AUTH_SECRET`.
  Changing `AUTH_SECRET` then makes saved broker sign-ins unreadable, and people
  connect again.
- Losing the master key loses the saved sign-ins, not the portfolio.

The saved database address can't live in the database it points to, so it is
one encrypted file on the server. An invited person's address is a secret in the
install's database, bound to that person. More: [secure settings record](../specs/secure-settings.md).

## 8. Statements and Ask

**Statements.** A CAS statement holds a PAN, an address and every folio. It is
read in the browser, and only fund rows are sent. The server refuses an upload
containing anything shaped like a PAN or e-mail address, and the page's security
policy stops it from sending data to another site.

**Ask.** Ready-made questions run a fixed look-up. Typed questions use a model
only when the install has set one up on its own machine or private network. The
model picks read-only look-ups for the person asking; numbers in the answer come
from those look-ups, and a sentence with any other number is dropped. More:
[Ask record](../specs/ask-miradhana.md), [decision 0013](../decisions/0013-ask-tool-calling.md).

## 9. When something fails

| What fails | What the person sees | How it recovers |
| --- | --- | --- |
| A broker is slow or down | Last saved holdings, and the problem on its connection | The next sync |
| A broker sign-in ended | "Sign in again"; holdings stay | Signing in again |
| A broker changed its answer | The connection says it can't be read; holdings stay | A code change |
| The database is down, the install's or an invited person's own, or a read of it fails | "Your portfolio couldn't be loaded" and Try again (with the reason, and a link to their settings, for a person's own), never an empty portfolio or another database's data. A sync saves nothing | When it is back |
| The database answers but refuses the server its tables | "Your portfolio couldn't be loaded", and that the owner can fix it in Setup check | The owner runs `npm run db:migrate`, which gives access |
| The invite can't be checked | People checked before stay in; others are refused | When the database is back |
| Fund price history (mfapi.in) is down | Pages without those figures | The next visit |
| The local model is down | Ready-made questions still work | When it is back |
| Sign-in is half set up | 503 naming the missing settings | Adding them |
| The master key is wrong | Broker sign-ins stop working; a saved database address reports an error | Putting the old key back |

Miradhana gives up on Supabase after 10 seconds and on a broker's MCP server
after 20 seconds per call. Errors are saved without the person, e-mail
addresses, long numbers or tokens, and owners see them in the setup check.

## 10. Where it runs

| | Your own machine or server | Vercel or similar |
| --- | --- | --- |
| Database | Any, including built-in on disk and SQLite | One reached over the network; files are not kept |
| Database address | Settings or environment | Environment only |
| Local model for Ask | Yes | No |
| Size limits | None | Vercel's free plan takes 12 functions a deployment. Routes share 6 as long as `npm run traces:check` passes |
| Several copies at once | One, for the built-in database and SQLite | Yes, sharing nothing but the database |

The server keeps no state that matters. Copies hold only short-lived notes in
memory: invites (60 seconds), broker sign-in addresses (an hour) and counters
for failed tries.

## 11. Known limits

Found by reading the code on 24 Dec 2026. None is known to have happened to
anyone. The most important comes first. A fix starts as a row in
[features.md](../planning/features.md#plan-a-new-feature).

| Limit | What could happen | What would fix it |
| --- | --- | --- |
| Two syncs at the same moment aren't kept apart | Two open tabs could each save the same change, counting a money move twice | A lock per person around compare-and-save |
| Two token renewals at the same moment aren't kept apart | With a broker that replaces its refresh token each time, the slower one could mark the connection signed out | The same lock around renewal |
| The own Kite app has no time limit on its calls | A stalled Kite could hold up the portfolio | The same 20-second limit as the MCP brokers |
| Disconnecting a sign-in broker or quick connect deletes the token here only | The token stays valid at the broker until it ends | Ask the broker to cancel it, where it offers that |
| A session can't be ended from the server | A stolen cookie works until it ends, the person's access is removed, or `AUTH_SECRET` changes | A session list in the database |
| Counters for failed tries are per copy of the server | Several copies allow more tries in total | Keep the counters in the database |
| A database on someone's own computer can't be reached from a hosted install | An invited person needs a cloud database, or has to run Miradhana themselves | A helper program on that computer, planned next |
| Nothing syncs while the app is closed | History has gaps on days nobody opens it, unless the sync script runs | A scheduled sync, only for brokers whose sign-in lasts |

## 12. Changing the design

1. A choice between real alternatives gets a [decision record](../decisions/README.md).
2. A feature gets a [design record](../specs/TEMPLATE.md) before its code.
3. A change to anything on this page updates it in the same pull request.

**Adding a broker?** Add it to the registry in `src/lib/brokers.ts`, a data
source in `src/lib/dataSources.ts`, its read tools to the read-only list, and
its row in [section 4](#4-broker-connections).

**Adding a table?** Say in `src/lib/personTables.ts` if it belongs to the service; anything
else is a person's. **A personal one?** Give it a `user_id`, filter every query by it, list
any secret column in `src/lib/secretColumns.ts`, and follow
[Change a table](../database/README.md#change-a-table).
