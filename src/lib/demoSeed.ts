/**
 * Demo data: a made-up investor with five monthly snapshots up to this month
 * (holdings spread across Zerodha, Groww and Angel One),
 * running SIPs and one missed instalment, saved settings, a net worth, equity
 * trades over three financial years, an ELSS SWP and an STP with recorded
 * instalments, and three months of budget (bills, statement lines, an extra
 * and a rule). Every name, number and id here is invented. Dates are worked
 * out from `today`, so the demo always looks current.
 *
 * Returns SQL statements for a database with every migration applied; used by
 * the built-in database (src/lib/embeddedDb.ts) and `npm run db:fake`.
 * Tested in scripts/test-demo-seed.ts.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The fund holdings in the demo portfolio (made-up schemes and ISINs), spread
 * across three brokers: `at` gives each broker's share, so the flexi cap fund
 * sits at Zerodha and Groww and shows two pills.
 */
const FUNDS = [
  { id: "INF000DEMO01", name: "SUNRISE FLEXI CAP FUND - DIRECT PLAN", category: "Equity", sip: 15000, invested: 320000, growth: 0.012, at: { zerodha: 0.6, groww: 0.4 } },
  { id: "INF000DEMO02", name: "HORIZON MID CAP FUND - DIRECT PLAN", category: "Equity", sip: 8000, invested: 140000, growth: 0.015, at: { groww: 1 } },
  { id: "INF000DEMO03", name: "BANYAN ELSS TAX SAVER FUND - DIRECT PLAN", category: "Equity", sip: 0, invested: 300000, growth: 0.01, at: { zerodha: 1 } },
  { id: "INF000DEMO04", name: "STEADY ARBITRAGE FUND - DIRECT PLAN", category: "Debt", sip: 5000, invested: 90000, growth: 0.006, at: { zerodha: 1 } },
  { id: "INF000DEMO05", name: "LOTUS SMALL CAP FUND - DIRECT PLAN", category: "Equity", sip: 4000, invested: 45000, growth: 0.02, at: { groww: 1 } },
] as const;

/** The stock holdings (well-known tickers, invented quantities and prices); `at` gives each broker's shares. */
const STOCKS = [
  { id: "INFY", invested: 8820, qty: 6, growth: 0.008, dayChangePct: 1.2, at: { zerodha: 4, groww: 2 } },
  { id: "HDFCBANK", invested: 9900, qty: 6, growth: 0.004, dayChangePct: -0.8, at: { angelone: 6 } },
  { id: "ITC", invested: 4300, qty: 10, growth: -0.002, dayChangePct: -1.6, at: { angelone: 10 } },
  { id: "GOLDBEES", invested: 3600, qty: 60, growth: 0.006, dayChangePct: 0.4, at: { groww: 60 } },
] as const;

/** The broker each demo trade went through: the last INFY buy was at Groww, the rest follow the holdings. */
const TRADE_BROKER: Record<string, string> = { INFY: "zerodha", HDFCBANK: "angelone", ITC: "angelone", GOLDBEES: "groww" };

/** Equity trades behind the stock holdings: symbol, date, side, quantity, price. */
const TRADES: [string, string, "BUY" | "SELL", number, number][] = [
  ["INFY", "2024-06-10", "BUY", 5, 1400],
  ["INFY", "2025-03-15", "BUY", 4, 1470],
  ["INFY", "2025-09-22", "SELL", 5, 1520],
  ["INFY", "2026-02-12", "BUY", 2, 1470],
  ["HDFCBANK", "2024-11-05", "BUY", 3, 1600],
  ["HDFCBANK", "2025-05-08", "BUY", 3, 1650],
  ["HDFCBANK", "2025-08-14", "SELL", 3, 1700],
  ["HDFCBANK", "2026-06-15", "BUY", 3, 1650],
  ["ITC", "2025-10-03", "BUY", 6, 470],
  ["ITC", "2026-09-10", "SELL", 6, 405],
  ["ITC", "2026-09-11", "BUY", 10, 430],
  ["ITC", "2026-11-03", "BUY", 5, 412],
  ["ITC", "2026-11-03", "SELL", 5, 415],
  ["GOLDBEES", "2023-07-03", "BUY", 40, 50],
  ["GOLDBEES", "2024-01-15", "BUY", 60, 60],
  ["GOLDBEES", "2026-05-12", "SELL", 40, 75],
];

/** The trade key of the demo trade at `index` (also its trade id, from 70000001). */
const tradeKey = (index: number) => `NSE:${TRADES[index][1]}:${70000001 + index}`;
/** How many monthly ELSS buys the demo records, and the order key of each. */
const ELSS_BUYS = 12;
const elssOrderKey = (month: number) => `demo-elss-${month}`;
const PLAN_IDS = ["demo-swp", "demo-stp"];

const ELSS = FUNDS[2];
const ARBITRAGE = FUNDS[3];
const FLEXI = FUNDS[0];
const MISSING_SIP_FUND = FUNDS[4].id;

const pad = (value: number) => String(value).padStart(2, "0");
/** YYYY-MM of the month `monthsBack` before `today`'s month. */
const monthKey = (today: Date, monthsBack: number) => {
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth() - monthsBack, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
};
/** SQL literal for a string, number or null. */
const literal = (value: string | number | boolean | null | undefined) => (value == null ? "null" : typeof value === "number" || typeof value === "boolean" ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
const jsonLiteral = (value: unknown) => `${literal(JSON.stringify(value))}::jsonb`;

/** The SQL that loads the demo data for `user`. Safe to run once on an empty database; inserts skip rows that exist. */
export function demoSeedSql(user: string, today = new Date()): string[] {
  const sql: string[] = [];
  const thisMonth = monthKey(today, 0);
  // Snapshots on the 5th of the last five months (this month only once the 5th has passed).
  const snapshotMonths = [5, 4, 3, 2, 1, 0].map((back) => monthKey(today, back)).filter((month) => month !== thisMonth || today.getDate() >= 5).slice(-5);
  const fundStates = FUNDS.map((fund) => ({ ...fund, investedNow: fund.invested as number, current: fund.invested * 1.08 }));
  const stockStates = STOCKS.map((stock) => ({ ...stock, current: stock.invested * 1.03 }));
  snapshotMonths.forEach((month, index) => {
    if (index > 0)
      for (const fund of fundStates) {
        fund.current *= 1 + fund.growth;
        // The small cap fund misses its latest instalment.
        if (fund.sip && !(fund.id === MISSING_SIP_FUND && index === snapshotMonths.length - 1)) {
          fund.investedNow += fund.sip;
          fund.current += fund.sip;
        }
      }
    for (const stock of stockStates) stock.current *= 1 + stock.growth;
    const payload = {
      taken_at: `${month}-05T10:00:00+05:30`,
      source: "demo",
      // One row per holding and broker, as a consolidated sync saves them.
      funds: fundStates.flatMap((fund) =>
        Object.entries(fund.at).map(([broker, share]) => ({ id: fund.id, name: fund.name, category: fund.category, broker, units: Math.round((fund.current * share) / 50), invested: Math.round(fund.investedNow * share), current: Math.round(fund.current * share), extra: { folio: "1", avgNav: 45, lastNav: 50 } })),
      ),
      stocks: stockStates.flatMap((stock) =>
        Object.entries(stock.at).map(([broker, quantity]) => ({ id: stock.id, name: stock.id, category: stock.id === "GOLDBEES" ? "Gold ETF" : "Stock", broker, units: quantity, invested: Math.round((stock.invested * quantity) / stock.qty), current: Math.round((stock.current * quantity) / stock.qty), extra: { exchange: "NSE", isin: "", avgPrice: stock.invested / stock.qty, lastPrice: stock.current / stock.qty, dayChangePct: stock.dayChangePct } })),
      ),
      sips: FUNDS.filter((fund) => fund.sip).map((fund) => ({ fund_id: fund.id, fund: fund.name, amount: fund.sip, status: "active", step_up: false })),
    };
    sql.push(`select ingest_snapshot(${literal(user)}, ${jsonLiteral(payload)});`);
  });

  const financialYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  const fyLabel = `${financialYear}-${pad((financialYear + 1) % 100)}`;
  const settings: Record<string, unknown> = {
    targetSplit: { Equity: 70, Debt: 20, Gold: 10 },
    fire: { monthlyExpense: 60000, withdrawalRate: 3.5 },
    bookedGains: { [fyLabel]: 30000 },
    assets: [
      { id: "a1", kind: "EPF", label: "EPF", value: 640000, updated: `${thisMonth}-01` },
      { id: "a2", kind: "Bank", label: "Savings account", value: 250000, updated: `${thisMonth}-01` },
      { id: "a3", kind: "Loan", label: "Car loan", value: 180000, updated: `${thisMonth}-01` },
    ],
    spending: { [monthKey(today, 1)]: { Food: 9000, Groceries: 12000, Rent: 28000, Travel: 4000, Bills: 3500 }, [monthKey(today, 2)]: { Food: 11000, Groceries: 10000, Rent: 28000, Shopping: 8000 } },
    monthlyIncome: 180000,
    scenarios: [{ id: "s1", name: "10% step-up", sim: { years: 20, extraEquity: 15000, stepUp: 10, returns: { Equity: 12, Debt: 7, Gold: 9 }, singleReturn: null, inflation: 6 }, extra: 15000, saved: `${thisMonth}-01T00:00:00Z` }],
    stockSectors: { INFY: "IT services", HDFCBANK: "Banks", ITC: "FMCG", GOLDBEES: "Gold ETF" },
  };
  for (const [key, value] of Object.entries(settings)) sql.push(`insert into app_state (user_id, key, value) values (${literal(user)}, ${literal(key)}, ${jsonLiteral(value)}) on conflict (user_id, key) do nothing;`);

  // Equity trades behind the stock holdings (FIFO leaves the same quantities and cost), with sales
  // across financial years: long- and short-term gains, a loss and an intraday trade.
  TRADES.forEach(([symbol, tradedOn, type, quantity, price], index) => {
    const tradeId = String(70000001 + index);
    const broker = symbol === "INFY" && tradedOn === "2026-02-12" ? "groww" : TRADE_BROKER[symbol];
    sql.push(
      `insert into stock_trades (user_id, trade_key, broker, symbol, exchange, transaction_type, quantity, price, traded_on, order_id, trade_id) values (${[user, tradeKey(index), broker, symbol, "NSE", type, quantity, price, tradedOn, String(1300000001 + index), tradeId].map(literal).join(", ")}) on conflict do nothing;`,
    );
  });

  // A year of ELSS buys, so lots unlock month by month, an SWP from that fund large enough to
  // run into the lock-in, an STP from the arbitrage fund, and instalments recorded from Coin.
  for (let month = 0; month < ELSS_BUYS; month++) {
    const date = new Date(Date.UTC(2023, 6 + month, 5)).toISOString().slice(0, 10);
    sql.push(
      `insert into mf_orders (user_id, order_key, source, fund_id, fund, transaction_type, is_sip, status, amount, units, nav, traded_on) values (${[user, elssOrderKey(month), "import", ELSS.id, ELSS.name, "BUY", true, "COMPLETE", 25000, 555.5, 45, date].map(literal).join(", ")}) on conflict do nothing;`,
    );
  }
  const lastMonth = monthKey(today, 1);
  sql.push(`insert into mf_plans (user_id, id, kind, from_fund_id, from_fund, amount, day_of_month, starts_on) values (${[user, PLAN_IDS[0], "swp", ELSS.id, ELSS.name, 50000, 10, `${lastMonth}-01`].map(literal).join(", ")}) on conflict do nothing;`);
  sql.push(`insert into mf_plans (user_id, id, kind, from_fund_id, from_fund, to_fund_id, to_fund, amount, day_of_month, starts_on, ends_on) values (${[user, PLAN_IDS[1], "stp", ARBITRAGE.id, ARBITRAGE.name, FLEXI.id, FLEXI.name, 5000, 7, `${lastMonth}-01`, `${monthKey(today, -11)}-28`].map(literal).join(", ")}) on conflict do nothing;`);
  const planRows: [string, string, string, string, string, number, number, number, string][] = [
    ["DEMO-SWP-1", "redemption", `${lastMonth}-10`, ELSS.id, ELSS.name, 50000, 998.1, 50.1, PLAN_IDS[0]],
    ["DEMO-STP-1", "switch_out", `${lastMonth}-07`, ARBITRAGE.id, ARBITRAGE.name, 5000, 380.2, 13.15, PLAN_IDS[1]],
    ["DEMO-STP-1", "switch_in", `${lastMonth}-07`, FLEXI.id, FLEXI.name, 5000, 57.3, 87.26, PLAN_IDS[1]],
  ];
  for (const [orderId, kind, tradedOn, fundId, fund, amount, units, nav, planId] of planRows) {
    sql.push(`insert into mf_plan_transactions (user_id, order_id, kind, traded_on, fund_id, fund, amount, units, nav, plan_id, source) values (${[user, orderId, kind, tradedOn, fundId, fund, amount, units, nav, planId, "coin"].map(literal).join(", ")}) on conflict do nothing;`);
  }

  sql.push(...budgetSeed(user, today));
  return sql;
}

/**
 * Where the seed put its made-up stocks and funds: each table, the column
 * that tells a seeded row apart, and the values the seed wrote there. Built
 * from the same lists as the seed, so the two can't drift apart.
 */
function seededHoldingRows(): { table: string; column: string; values: string[] }[] {
  const fundIds = FUNDS.map((fund) => fund.id);
  return [
    // holding rows and money in or out go with their snapshot (on delete cascade)
    { table: "snapshots", column: "source", values: ["demo"] },
    // a save made before the demo was dropped records its made-up funds as sold
    { table: "investments", column: "instrument_id", values: fundIds },
    { table: "sips", column: "fund_id", values: fundIds },
    { table: "sip_events", column: "fund_id", values: fundIds },
    { table: "mf_orders", column: "order_key", values: Array.from({ length: ELSS_BUYS }, (_, month) => elssOrderKey(month)) },
    { table: "mf_plan_transactions", column: "plan_id", values: PLAN_IDS },
    { table: "mf_plans", column: "id", values: PLAN_IDS },
    { table: "stock_trades", column: "trade_key", values: TRADES.map((_, index) => tradeKey(index)) },
  ];
}

/**
 * Deletes the made-up stocks and funds the demo seeded for `user`: its
 * snapshots (with their holdings and money in or out), SIPs, fund orders,
 * SWP and STP, and stock trades. Real rows are never touched: each table is
 * matched on the exact keys the seed wrote. Budget and settings stay.
 * Returns false, doing nothing more, when no demo snapshot is left, so it is
 * cheap to call before every save. Throws when a delete fails.
 */
export async function dropDemoHoldings(client: SupabaseClient, user: string): Promise<boolean> {
  const { data, error } = await client.from("snapshots").select("id").eq("user_id", user).eq("source", "demo").limit(1);
  if (error) throw new Error(error.message);
  if (!data?.length) return false;
  for (const { table, column, values } of seededHoldingRows()) {
    const { error: deleteError } = await client.from(table).delete().eq("user_id", user).in(column, values);
    if (deleteError) throw new Error(`${table}: ${deleteError.message}`);
  }
  return true;
}

/** Three months of budget: fixed costs in groups, a salary, bank and card statement lines, an extra and a rule. */
function budgetSeed(user: string, today: Date): string[] {
  const sql: string[] = [];
  const months = [monthKey(today, 2), monthKey(today, 1), monthKey(today, 0)];
  const [firstMonth, secondMonth, thisMonth] = months;
  const items = [
    { id: "home", name: "Home", parent: null, group: true, category: "Bills", due: null, payee: null, amounts: [] },
    { id: "rent", name: "Rent", parent: "home", category: "Rent", due: 5, payee: "rent", amounts: [[firstMonth, 26000], [secondMonth, 28000]] },
    { id: "maintenance", name: "Maintenance", parent: "home", category: "Rent", due: 10, payee: "maintenance, society", amounts: [] },
    { id: "family", name: "Family", parent: null, group: true, category: "Bills", due: null, payee: null, amounts: [] },
    { id: "parents", name: "Parents", parent: "family", category: "Family", due: 2, payee: "to parents", amounts: [[firstMonth, 12000]] },
    { id: "utilities", name: "Utilities", parent: null, group: true, category: "Bills", due: null, payee: null, amounts: [] },
    { id: "cook", name: "Cook", parent: "utilities", category: "Household", due: 1, payee: "cook", amounts: [[firstMonth, 5000]] },
    { id: "wifi", name: "Wi-Fi", parent: "utilities", category: "Bills", due: 10, payee: "broadband, fibernet", amounts: [[firstMonth, 999]] },
    { id: "electricity", name: "Electricity", parent: "utilities", category: "Bills", due: 15, payee: "electricity, power", amounts: [[firstMonth, 1400]] },
    { id: "mobile", name: "Mobile", parent: "utilities", category: "Bills", due: 25, payee: "postpaid, recharge", amounts: [[firstMonth, 499]] },
    { id: "subscriptions", name: "Subscriptions", parent: null, group: true, category: "Bills", due: null, payee: null, amounts: [] },
    { id: "streaming", name: "Streaming", parent: "subscriptions", category: "Subscriptions", due: null, payee: "streaming, music", amounts: [[firstMonth, 649]] },
    { id: "card-bill", name: "Credit card bill", parent: null, category: "Card bill", due: 20, payee: "credit card, card payment, cc payment", amounts: [[firstMonth, 20000]] },
  ] as { id: string; name: string; parent: string | null; group?: boolean; category: string; due: number | null; payee: string | null; amounts: [string, number][] }[];
  items.forEach((item, position) => {
    sql.push(`insert into budget_items (user_id, id, name, parent_id, category, due_day, payee, starts_month, position, is_group) values (${[user, item.id, item.name, item.parent, item.category, item.due, item.payee, firstMonth, position, Boolean(item.group)].map(literal).join(", ")}) on conflict do nothing;`);
    for (const [fromMonth, amount] of item.amounts) sql.push(`insert into budget_item_amounts (user_id, item_id, from_month, amount) values (${[user, item.id, fromMonth, amount].map(literal).join(", ")}) on conflict do nothing;`);
  });
  sql.push(`insert into budget_salary (user_id, from_month, amount, credit_day) values (${[user, firstMonth, 180000, 1].map(literal).join(", ")}) on conflict do nothing;`);

  // [day, description, merchant, amount, direction, category]; bank lines carry a running balance.
  type Line = [number, string, string, number, "in" | "out", string];
  const bankMonth = (label: string, rent: number, invest: number): Line[] => [
    [1, `NEFT CR-EXAMPLE EMPLOYER PVT LTD-SALARY ${label}`, "Example Employer Pvt Ltd", 180000, "in", "Income"],
    [1, "UPI-HOME COOK-cook@upi-PAY", "Home Cook", 5000, "out", "Household"],
    [2, "IMPS-TO PARENTS-0000000009", "Parents", 12000, "out", "Family"],
    [5, "UPI-LANDLORD RENT-landlord@upi-RENT", "Landlord Rent", rent, "out", "Rent"],
    [5, "ACH D- BROKER SIP", "Broker", invest, "out", "Investments"],
    [10, "UPI-CITY FIBERNET BROADBAND-BILL", "City Fibernet Broadband", 999, "out", "Bills"],
    [14, "CITY POWER ELECTRICITY BILLPAY", "City Power Electricity", 1380, "out", "Bills"],
    [16, "UPI-CORNER STORES-store@upi-PAY", "Corner Stores", 2300, "out", "Groceries"],
    [20, "CC PAYMENT XX0000 BILLDESK", "Cc", 19800, "out", "Card bill"],
  ];
  const cardMonth = (): Line[] => [
    [3, "FOOD DELIVERY*ORDER", "Food Delivery", 3800, "out", "Food"],
    [8, "ONLINE STORE*ORDER", "Online Store", 6400, "out", "Shopping"],
    [12, "CAB RIDE*TRIP", "Cab Ride", 1900, "out", "Travel"],
    [17, "GROCERY APP*ORDER", "Grocery App", 3100, "out", "Groceries"],
    [24, "PAYMENT RECEIVED THANK YOU", "Payment Received Thank You", 19800, "in", "Card bill"],
  ];
  const label = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleString("en-IN", { month: "short", timeZone: "UTC" }).toUpperCase();
  const isPast = (month: string, day: number) => month !== thisMonth || day <= today.getDate();
  let balance = 85000;
  for (const [monthIndex, month] of months.entries()) {
    bankMonth(label(month), monthIndex === 0 ? 26000 : 28000, monthIndex === 2 ? 28000 : 32000)
      .filter(([day]) => isPast(month, day))
      .forEach(([day, description, merchant, amount, direction, category], index) => {
        balance += direction === "in" ? amount : -amount;
        const date = `${month}-${pad(day)}`;
        sql.push(`insert into budget_transactions (user_id, txn_key, account, occurred_on, description, merchant, amount, direction, category, balance, sequence) values (${[user, `bank-${date}-seed${index}`, "bank", date, description, merchant, amount, direction, category, balance, index].map(literal).join(", ")}) on conflict do nothing;`);
      });
    cardMonth()
      .filter(([day]) => isPast(month, day))
      .forEach(([day, description, merchant, amount, direction, category], index) => {
        const date = `${month}-${pad(day)}`;
        sql.push(`insert into budget_transactions (user_id, txn_key, account, occurred_on, description, merchant, amount, direction, category, sequence) values (${[user, `card-${date}-seed${index}`, "card", date, description, merchant, amount, direction, category, index].map(literal).join(", ")}) on conflict do nothing;`);
      });
  }
  sql.push(`insert into budget_months (user_id, month, paid_by_hand) values (${literal(user)}, ${literal(thisMonth)}, '["cook"]'::jsonb) on conflict do nothing;`);
  sql.push(`insert into budget_extras (user_id, id, month, name, category, amount) values (${[user, "gift", thisMonth, "Wedding gift", "Shopping", 5000].map(literal).join(", ")}) on conflict do nothing;`);
  sql.push(`insert into budget_rules (user_id, pattern, category) values (${[user, "corner stores", "Groceries"].map(literal).join(", ")}) on conflict do nothing;`);
  return sql;
}
