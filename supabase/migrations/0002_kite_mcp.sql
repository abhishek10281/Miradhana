-- Kite quick connect: sign in through Zerodha's hosted Kite MCP server with
-- OAuth, so a user needs no Kite Connect app or API keys.

-- Miradhana registers itself once per redirect URL with the MCP server
-- (OAuth dynamic client registration) and reuses that client id for everyone.
create table if not exists kite_mcp_clients (
  redirect_uri text primary key,
  client_id    text not null,
  created_at   timestamptz not null default now()
);

-- One row per Miradhana user. The OAuth access token is AES-256-GCM encrypted
-- by the app (src/lib/crypto.ts) before it is stored.
create table if not exists kite_mcp_connections (
  user_id          text primary key,
  access_token_enc text,
  token_expires_at timestamptz,
  kite_user_id     text,
  kite_user_name   text,
  connected_at     timestamptz,
  last_sync_at     timestamptz,
  updated_at       timestamptz not null default now()
);

alter table kite_mcp_clients enable row level security;
alter table kite_mcp_connections enable row level security;
-- No policies: only the server (service role) reads or writes these tables.
