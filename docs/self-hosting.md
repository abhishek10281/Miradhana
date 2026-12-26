# Self-hosting Miradhana

Miradhana runs with nothing configured, then grows with you. Pick the level you
need; each one adds to the one before. Nothing in the code is tied to one owner:
owners, domains and keys come from environment variables.

| Level | What you get | What you set |
| --- | --- | --- |
| 0. Demo | The whole app with made-up data, in memory, no sign-in | nothing |
| 1. Personal, on your machine | Your own data kept on disk, no sign-in | `MIRADHANA_DATA_DIR`, `MIRADHANA_DATA_SOURCES` |
| 2. Live from Kite | Holdings, SIPs and fund orders from Zerodha | `MIRADHANA_ENCRYPTION_KEY`, add `kite` and/or `kite-mcp` to the sources |
| 3. Hosted, for several people | Supabase, Google sign-in, invites, deploy on Vercel | the Supabase and `AUTH_*` variables, `MIRADHANA_OWNER_EMAILS` |

## 0. Demo

```bash
git clone https://github.com/<you>/miradhana.git && cd miradhana
npm install
npm run dev          # http://localhost:3000
```

The built-in database (PGlite, Postgres compiled to WebAssembly) starts inside
the server with every migration applied and the demo data loaded. A restart
starts over.

## 1. Personal, on your machine

```bash
cp .env.example .env.local
```

In `.env.local`:

```bash
MIRADHANA_DATA_DIR=.miradhana-data       # any folder; created on first start
MIRADHANA_DATA_SOURCES=manual            # drop "demo" to start empty
# MIRADHANA_MODULES=overview,plan,insights,history   # only what you use
```

Then `npm run build && npm start` (or `npm run dev`). Add your holdings in
**Settings → Your holdings** (paste or upload a CSV; there's a template), and import a
Console tradebook, statements and salary slips in their modules. Back up the
data folder like any other file. Only one server process may open it at a time.

Anyone who can reach the port can use the app, so keep it on your machine or
private network, or add Google sign-in (level 3).

### Everything local: your own database and model

Nothing here leaves your computer. Tried on a Mac with 24 GB of memory.

**Model.** Install [Ollama](https://ollama.com), then `ollama pull qwen3:14b`
(9 GB; `qwen3:8b` with 16 GB of memory). In `.env.local`:

```bash
MIRADHANA_ASK_ENGINE=local
MIRADHANA_ASK_MODEL=qwen3:14b
```

**Database.** The built-in one (`MIRADHANA_DATA_DIR`) is the simplest. For a
local Supabase instead, install Docker and the
[Supabase CLI](https://supabase.com/docs/guides/local-development), then in a
folder outside this one:

```bash
supabase init
docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 miradhana-local
supabase start --network-id miradhana-local
```

Keep `--network-id`: without it the database listens on your whole network
with a well-known password. `supabase status` prints the values for
`.env.local`; sign-in is off, so say so on purpose:

```bash
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_SERVICE_ROLE_KEY=<service role key from supabase status>
MIRADHANA_ALLOW_OPEN=true
```

Apply the migrations with
`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run db:migrate`,
then `npm run build && npx next start -H 127.0.0.1`. Demo data loads only into the
built-in database. Its made-up stocks and funds go as soon as you connect a broker,
upload a file or import a CSV, or when you take `demo` out of `MIRADHANA_DATA_SOURCES`
and restart; budget and settings examples stay until you change them.

## 2. Live from Kite

```bash
MIRADHANA_DATA_SOURCES=manual,kite-mcp,kite
MIRADHANA_ENCRYPTION_KEY=<openssl rand -base64 32>
```

- **Quick connect** (`kite-mcp`): nothing else to configure. Each person clicks
  "Connect with Kite" and signs in on Zerodha's page. No SIP list.
- **Own app** (`kite`): each person creates a free Kite Connect **Personal** app
  at developers.kite.trade with Redirect URL `https://<your-domain>/api/kite/callback`
  (shown on `/setup`), then pastes the API key and secret in Settings → Kite.
  The secret is encrypted (AES-256-GCM) before it is stored.

Keep the encryption key safe: lose it and people re-enter their Kite secrets.
Miradhana only reads from Kite; it never places orders.

## 3. Hosted, for several people

### Create a database


A hosted deployment (Vercel, or several server processes) needs a database that
outlives the server. Miradhana talks to it through Supabase's API from the
server only, so use a **Supabase** project (free tier is enough).

**Supabase (recommended)**

1. Create a project at supabase.com. Pick a region near you.
2. Project settings → API: copy the **Project URL** (`SUPABASE_URL`). Under
   API Keys, copy the **secret** key, which starts with `sb_secret_`
   (`SUPABASE_SERVICE_ROLE_KEY`; the older **service_role** key works too). It
   bypasses row-level security: keep it server-side, never prefix it with
   `NEXT_PUBLIC_`. The publishable (anon) key doesn't work here: pages load
   empty and nothing can be saved. The setup check says so when it finds one.
3. Project settings → Database → Connection string: copy the URI (session
   pooler or direct). This is `DATABASE_URL`, used only by `npm run db:migrate`.

Projects created since 30 May 2026 don't give the service role key access to new
tables by themselves. `npm run db:migrate` does it (`0013_server_access.sql`).
Without it sign-in works but nothing loads, and the setup check says that the
database won't let Miradhana use its tables.

**Postgres in Docker (for local work)**

```bash
docker run -d --name miradhana-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=miradhana -p 5432:5432 postgres:16
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/miradhana npm run db:migrate
```

`npm run db:migrate` works against plain Postgres too: it creates the role
names Supabase has (`anon`, `authenticated`, `service_role`) from
`supabase/plain-postgres-roles.sql` first. The Next.js app still needs a Supabase
URL; plain Postgres is for testing the migrations.

**Postgres, MySQL or MariaDB, by connection string**

Neon, RDS, Supabase's pooler or your own server; MySQL 8 or MariaDB 10.6 and
newer. The address starts with `postgresql://`, `mysql://` or `mariadb://`. Two ways, both checked and
encrypted in transit:

- **On a server that keeps files** (your machine, a VPS, Docker with a volume):
  set `MIRADHANA_ENCRYPTION_KEY` and Google sign-in (or `MIRADHANA_ALLOW_OPEN=true`
  on a private network), then Settings → Database → Connect. Miradhana tests the
  connection, creates its tables if you agree, and saves the string encrypted in
  `MIRADHANA_SECRETS_DIR`. In Docker, mount a volume there. Back up the key
  apart from that folder.
- **On Vercel and other hosts without a disk**: set `MIRADHANA_DATABASE_URL` as a
  secret environment variable, run `npm run db:migrate` against it, and redeploy.

For MySQL and MariaDB, create an empty database first, name it in the address,
and use a user with all rights on that database. The connection is encrypted and
the server's certificate checked, so connect by the host name on the certificate,
not an IP address, and paste the CA certificate if it isn't a public one.
`?ssl-mode=DISABLED` works only for a server on your own private network.

**A SQLite file**

`sqlite:miradhana.db`, in Settings or `MIRADHANA_DATABASE_URL`, keeps everything in
one file in `MIRADHANA_SQLITE_DIR` (default `.miradhana-sqlite` in the app's
folder). It needs Node.js 22.13 or newer and a server that keeps files, so not
Vercel; in Docker, mount a volume there. Only a file name is accepted, never a
path. The file isn't encrypted apart from the broker secrets in it, so protect
the disk. To back it up, copy it while Miradhana is stopped. Run one copy of
Miradhana per file.

For any server: use the user that owns the tables. A server on a private network can be saved in
Settings only with `MIRADHANA_ALLOW_OPEN=true`; otherwise name it in
`MIRADHANA_DATABASE_URL`. Existing data isn't copied between databases.

### Change the encryption key

1. Put the old key in `MIRADHANA_ENCRYPTION_KEY_PREVIOUS` and a new one
   (`openssl rand -base64 32`) in `MIRADHANA_ENCRYPTION_KEY`, then restart.
2. Settings → Database → Encryption → **Encrypt again**.
3. Remove `MIRADHANA_ENCRYPTION_KEY_PREVIOUS` and restart.

### Apply the migrations

```bash
DATABASE_URL='postgresql://postgres:<password>@<host>:5432/postgres' npm run db:migrate
```

- Applies every file in `supabase/migrations/` in order, each in its own
  transaction, and records it in `schema_migrations`. Run it again after
  every update: files already applied are skipped.
- SQLite: `DATABASE_URL=sqlite:miradhana.db` applies `database/sqlite/` the same way.
- MySQL and MariaDB: the same command with a `mysql://` or `mariadb://` address
  applies `database/mysql/` instead (CA certificate in `MIRADHANA_DATABASE_CA`).
  A file that fails there can be half applied; fix the cause and run it again.
- `npm run db:migrate -- --dry-run` shows what would run.
- Set up by hand in the SQL editor before? Record what's there without running
  it again: `npm run db:migrate -- --mark-applied=0004` (up to that number), or
  `--mark-applied` for all.
- If a file fails, it's rolled back and nothing after it runs; the message
  says which file and why. The connection string is never printed.

Every table has row-level security on with no policies, so only the service
role key (the server) can read or write.

### Set up Google sign-in

1. Google Cloud Console → APIs & Services → **OAuth consent screen**: External,
   app name "Miradhana", your email as support contact.
2. **Credentials** → Create credentials → OAuth client ID → **Web application**.
3. Authorized redirect URIs:
   - `https://<your-domain>/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (local development)
4. Copy the client ID (`AUTH_GOOGLE_ID`, ends in `.apps.googleusercontent.com`)
   and secret (`AUTH_GOOGLE_SECRET`).
5. While the consent screen is in **Testing**, only listed test users can sign
   in: add each person you invite, or publish the app.

Then generate the session secret: `openssl rand -base64 33` → `AUTH_SECRET`.

### Deploy

**Vercel**

1. Import your repository at vercel.com → Add New → Project. The defaults work
   (the build includes the built-in database's files, so a preview with no
   variables runs the demo).
2. Settings → Environment Variables: add the Supabase, sign-in and
   encryption variables below, plus `MIRADHANA_DATA_SOURCES` (e.g.
   `manual,kite-mcp`) and, if you like, `MIRADHANA_MODULES`. Production and Preview.
3. Deploy. Your domain is the one in the Google redirect URI; add it there if
   it changed.

**Any Node host, or Docker**

```bash
npm ci && npm run build
npm start            # port 3000; set PORT to change it
```

Put it behind HTTPS (Caddy, nginx, a platform's proxy). Any Node 22 image
works for Docker: copy the repo, `npm ci && npm run build`, run `npm start`
with the environment variables set. Keep `supabase/migrations/` in the image:
the setup check and account export read it.

With Supabase set and sign-in missing, or with only some of sign-in's four
settings filled in, Miradhana answers 503 to everything and names the settings
it still needs, instead of opening to anyone (`MIRADHANA_ALLOW_OPEN=true`
overrides this, for private networks only). `AUTH_SECRET` on its own is fine:
an install without sign-in uses it to encrypt broker tokens.

### The demo at `/demo`

With sign-in on, people without an account can still look around at
`https://<your-domain>/demo/overview`: made-up numbers in a separate in-memory database,
read-only. It is there while `demo` is in `MIRADHANA_DATA_SOURCES` (it is by
default); for a private install with no demo, set for example
`MIRADHANA_DATA_SOURCES=manual,kite-mcp,indmoney-mcp`.

### Sign in as the first owner

1. Set `MIRADHANA_OWNER_EMAILS` to your Google email (comma-separate several
   owners) and redeploy.
2. Sign in. Open the account menu (your name, bottom of the side menu) →
   **Setup check**. Every line is green, "Optional" or shows its fix.
3. Settings → Account → People: invite others by Google email, then send the ready-written
   invitation from your own mail app. Each person first connects an empty MySQL,
   MariaDB or Postgres database of their own that accepts connections from the
   internet, sees only their own data, connects their own Kite and can hide modules from their menu.

## Every environment variable

All optional. Sign-in needs its four together.

| Variable | What it is |
| --- | --- |
| `MIRADHANA_MODULES` | Comma-separated module keys on for this install: `overview`, `plan`, `insights`, `budget`, `tax`, `stocks`, `history`, `ask`. Default: all. |
| `MIRADHANA_DATA_SOURCES` | Comma-separated data sources: `demo`, `manual`, `kite`, `kite-mcp`, `indmoney-mcp`, `upstox-mcp`, `fyers-mcp`, `dhan-mcp`; or `all` / `none`. Default: `demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp`. |
| `MIRADHANA_DATA_DIR` | Folder for the built-in database. Unset: in memory. Ignored with Supabase. |
| `SUPABASE_URL` | Supabase project URL, `https://<project>.supabase.co` (a `/rest/v1` at the end is left out). `NEXT_PUBLIC_SUPABASE_URL` (set by Vercel's Supabase integration) also works. Replaces the built-in database. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key. Server only. |
| `MIRADHANA_DATABASE_URL` | your own Postgres, MySQL, MariaDB or SQLite file by connection string, instead of Supabase's API or the built-in database. An owner can also save one in Settings → Database |
| `MIRADHANA_SQLITE_DIR` | the folder SQLite files are kept in. Default `.miradhana-sqlite` in the app's folder |
| `MIRADHANA_DATABASE_CA` | the CA certificate (PEM) for that server, when it doesn't use a public one (Supabase) |
| `MIRADHANA_SECRETS_DIR` | folder for the encrypted connection saved in Settings. Default: `.miradhana-secrets` |
| `MIRADHANA_ENCRYPTION_KEY_PREVIOUS` | earlier encryption keys, comma-separated, while you change the key |
| `AUTH_SECRET` | Signs session cookies. `openssl rand -base64 33`. Changing it signs everyone out (and, without `MIRADHANA_ENCRYPTION_KEY`, makes saved Kite secrets unreadable). |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth client. |
| `MIRADHANA_OWNER_EMAILS` | Comma-separated owner Google emails. Owners invite people, see everyone's activity and open `/setup`. |
| `MIRADHANA_SHARED_DATABASE` | `true` keeps invited people's data in this install's database, for a family that shares one. Unset: each invited person connects their own. |
| `MIRADHANA_ENCRYPTION_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`): encrypts Kite secrets and tokens. Unset, a key is derived from `AUTH_SECRET`; with neither, Kite can't be connected. |
| `MIRADHANA_ALLOW_OPEN` | `true` lets Supabase run without sign-in (one shared local user). Private networks only. |
| `KITE_MCP_URL` | Your own Kite MCP server for quick connect, instead of `https://mcp.kite.trade`. |
| `INDMONEY_MCP_URL` | Another INDmoney MCP address, instead of `https://mcp.indmoney.com/mcp`. |
| `UPSTOX_MCP_URL` | Another Upstox MCP address, instead of `https://mcp.upstox.com/mcp`. |
| `FYERS_MCP_URL` | Another FYERS MCP address, instead of `https://mcp.fyers.in/mcp`. |
| `DHAN_MCP_URL` | Another Dhan MCP address, instead of `https://mcp.dhan.co/mcp`. |
| `MFAPI_URL` | Fund NAV data instead of `https://api.mfapi.in`. |
| `MIRADHANA_ASK_ENGINE` | `local` lets people type their own questions in Ask, answered by a model in Ollama. Default: `builtin`, suggested questions only |
| `MIRADHANA_ASK_MODEL` | the Ollama model, e.g. `qwen3:14b`. Default: `qwen3:8b` |
| `MIRADHANA_OLLAMA_URL` | where Ollama listens: this machine or a private network only. Default: `http://127.0.0.1:11434` |
| `DATABASE_URL` | Postgres, MySQL, MariaDB or SQLite connection string, used only by `npm run db:migrate`. The app doesn't read it. |

`/setup` checks each of these (present or missing, never the value) and says
how to fix what's wrong.

## Updating

Pull the latest code. The built-in database applies new migrations on start;
with Supabase, run `npm run db:migrate` against it, then deploy. `/setup` shows any migration that isn't
applied yet.
