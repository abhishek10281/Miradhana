-- Equity trades (stocks and ETFs, segment EQ), for FIFO lots, realised gains
-- by financial year, tax per lot and returns since the first trade.
-- Filled from a Zerodha Console equity tradebook (CSV) the user imports; the
-- browser parses the file and sends the rows. Broker-neutral, so other
-- brokers can add rows later. Re-runnable.
create table if not exists stock_trades (
  user_id          text not null,
  trade_key        text not null,            -- '<exchange>:<trade date>:<trade id>', so a re-import never adds a trade twice
  broker           text not null default 'zerodha',
  source           text not null default 'import',
  symbol           text not null,            -- plain NSE/BSE symbol, series suffix dropped
  isin             text,
  exchange         text,
  transaction_type text not null,            -- 'BUY' | 'SELL'
  quantity         numeric not null,
  price            numeric not null,
  traded_on        date not null,
  order_id         text,
  trade_id         text,
  created_at       timestamptz not null default now(),
  primary key (user_id, trade_key)
);
create index if not exists stock_trades_user_symbol_date on stock_trades (user_id, symbol, traded_on);

alter table stock_trades enable row level security;
-- No policies: only the server (service role) reads or writes this table.
