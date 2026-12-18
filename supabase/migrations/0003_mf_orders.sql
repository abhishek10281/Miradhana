-- Mutual fund orders (SIP instalments and one-off buys/sells), for SIP
-- history by financial year. Filled two ways:
--   source 'kite'   : captured from Kite Connect /mf/orders (last 7 days) on each sync
--   source 'import' : a Zerodha Console mutual fund tradebook (CSV) the user imports
-- Broker-neutral, so other brokers can add rows later.
create table if not exists mf_orders (
  user_id          text not null,
  order_key        text not null,            -- broker order id, or 'trade:<id>' when only a trade id is known
  broker           text not null default 'zerodha',
  source           text not null,            -- 'kite' | 'import'
  fund_id          text,                     -- ISIN / tradingsymbol
  fund             text,
  transaction_type text not null,            -- 'BUY' | 'SELL'
  is_sip           boolean,                  -- true when the broker says so; null when unknown
  status           text,                     -- broker status (COMPLETE, REJECTED, ...); imports are COMPLETE
  amount           numeric,
  units            numeric,
  nav              numeric,
  traded_on        date not null,
  folio            text,
  created_at       timestamptz not null default now(),
  primary key (user_id, order_key)
);
create index if not exists mf_orders_user_date on mf_orders (user_id, traded_on);

alter table mf_orders enable row level security;
-- No policies: only the server (service role) reads or writes this table.
