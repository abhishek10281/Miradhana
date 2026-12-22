import "server-only";
import { addMonths, isMonth, summariseMonth } from "@/lib/budget";
import { loadBudget } from "@/lib/budgetDb";
import { enabledModules } from "@/lib/config";
import { db } from "@/lib/db";
import { financeInsights, financeNetWorth, loadPortfolio, stocksInsights } from "@/lib/financeDb";
import { fmtMonth } from "@/lib/format";
import type { ModuleKey } from "@/lib/modules";
import type { Figure, FigureUnit } from "@/lib/askAnswers";
import type { AskTool } from "@/lib/askLoop";

/**
 * The read-only tools behind Ask Miradhana. Each runs for the signed-in
 * person, calls the same functions the pages use, and copies named fields into
 * figures, so folios, e-mail addresses, payees and statement lines never
 * reach an answer or a model.
 */

/** Most holdings listed one by one in a result. */
const LISTED = 12;

/** Today in India as YYYY-MM-DD, whatever time zone the server runs in. */
export const indiaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

/** Builds figures that share a date and a page. */
const figureMaker = (asOf: string | null, href: string) => (id: string, label: string, value: number | string, unit: FigureUnit = "rupees"): Figure => ({ id, label, value, unit, asOf, href });

const NO_HOLDINGS = "There are no holdings yet. Add them in Settings, under Brokers or Your holdings.";
const noArguments = { type: "object" as const, properties: {} };

const portfolioTool = (userId: string): AskTool => ({
  name: "get_portfolio",
  description: "What the person holds: money put in, value today and gain, in total and for each fund and stock. Use it for the portfolio, investments, or one fund.",
  parameters: { type: "object", properties: { category: { type: "string", enum: ["all", "Equity", "Debt", "Gold", "Stocks"], description: "Only this kind of holding. Default all." } } },
  check: (input) => {
    const category = String(input.category ?? "all");
    return ["all", "Equity", "Debt", "Gold", "Stocks"].includes(category) ? { category } : "category must be all, Equity, Debt, Gold or Stocks.";
  },
  status: () => "Reading your holdings",
  run: async ({ category }) => {
    const portfolio = await loadPortfolio(userId);
    const funds = category === "Stocks" ? [] : portfolio.funds.filter((fund) => category === "all" || fund.category === category);
    const stocks = category === "all" || category === "Stocks" ? portfolio.stocks : [];
    const holdings = [...funds.map((fund) => ({ name: fund.name, invested: fund.invested, current: fund.current })), ...stocks.map((stock) => ({ name: stock.symbol, invested: stock.invested, current: stock.current }))].sort((left, right) => right.current - left.current);
    if (!holdings.length) return { figures: [], note: portfolio.asOf ? "There are no holdings of that kind." : NO_HOLDINGS };
    const figure = figureMaker(portfolio.asOf, "/");
    const invested = holdings.reduce((total, holding) => total + holding.invested, 0);
    const current = holdings.reduce((total, holding) => total + holding.current, 0);
    const prefix = category === "all" ? "portfolio" : category.toLowerCase();
    const title = category === "all" ? "Portfolio" : category;
    return {
      figures: [
        figure(`${prefix}_current`, `${title}: worth today`, current),
        figure(`${prefix}_invested`, `${title}: money put in`, invested),
        figure(`${prefix}_gain`, `${title}: gain`, current - invested),
        ...(invested > 0 ? [figure(`${prefix}_gain_percent`, `${title}: gain on money put in`, ((current - invested) / invested) * 100, "percent")] : []),
        ...holdings.slice(0, LISTED).flatMap((holding, index) => [
          figure(`holding_${index + 1}_name`, `Holding ${index + 1} by value: name`, holding.name, "name"),
          figure(`holding_${index + 1}_current`, `${holding.name}: worth today`, holding.current),
          figure(`holding_${index + 1}_gain`, `${holding.name}: gain`, holding.current - holding.invested),
        ]),
      ],
    };
  },
});

const netWorthTool = (userId: string): AskTool => ({
  name: "get_net_worth",
  description: "Net worth: the portfolio plus other things owned (EPF, PPF, bank, gold, property) minus loans, each listed.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Adding up what you own and owe",
  run: async () => {
    const worth = await financeNetWorth(userId);
    if (!worth.asOf && !worth.assets.length) return { figures: [], note: NO_HOLDINGS };
    const figure = figureMaker(worth.asOf, "/");
    return {
      figures: [
        figure("net_worth", "Net worth", worth.total),
        figure("net_worth_portfolio", "Portfolio", worth.portfolio),
        figure("net_worth_owned", "Other things owned", worth.owned),
        figure("net_worth_owed", "Owed on loans", worth.owed),
        ...worth.assets.slice(0, LISTED).map((asset, index) => ({ ...figure(`asset_${index + 1}`, `${asset.kind}: ${asset.label || asset.kind}`, asset.value), asOf: asset.updated || worth.asOf })),
      ],
    };
  },
});

const returnsTool = (userId: string): AskTool => ({
  name: "get_returns",
  description: "Returns since Miradhana began tracking: gain in rupees and yearly return (XIRR), overall and for each holding. Use it for performance, best or worst holding.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Working out your returns",
  run: async () => {
    const { returns, asOf } = await financeInsights(userId);
    if (!returns.portfolio) return { figures: [], note: NO_HOLDINGS };
    const figure = figureMaker(asOf, "/insights");
    const ranked = [...returns.holdings].sort((left, right) => right.gain - left.gain);
    const listed = ranked.length > LISTED ? [...ranked.slice(0, LISTED / 2), ...ranked.slice(-LISTED / 2)] : ranked;
    return {
      note: returns.portfolio.xirr == null ? "The yearly return (XIRR) needs a longer history first." : undefined,
      figures: [
        figure("returns_since", "Tracked since", returns.portfolio.since, "date"),
        figure("returns_gain", "Gain since tracking began", returns.portfolio.gain),
        ...(returns.portfolio.xirr == null ? [] : [figure("returns_xirr", "Yearly return (XIRR)", returns.portfolio.xirr * 100, "percent")]),
        ...listed.flatMap((holding) => {
          const rank = ranked.indexOf(holding) + 1;
          return [
            figure(`return_${rank}_name`, `Rank ${rank} by gain${rank === 1 ? " (best)" : rank === ranked.length ? " (weakest)" : ""}: name`, holding.name, "name"),
            figure(`return_${rank}_gain`, `${holding.name}: gain since tracking began`, holding.gain),
            ...(holding.xirr == null ? [] : [figure(`return_${rank}_xirr`, `${holding.name}: yearly return (XIRR)`, holding.xirr * 100, "percent")]),
          ];
        }),
      ],
    };
  },
});

const sipsTool = (userId: string, insightsOn: boolean): AskTool => ({
  name: "get_sips",
  description: "The monthly SIPs that are running: the amount for each fund, the total, and SIPs whose instalment seems missed.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Reading your SIPs",
  run: async () => {
    const portfolio = await loadPortfolio(userId);
    const running = portfolio.funds.filter((fund) => fund.sip > 0).sort((left, right) => right.sip - left.sip);
    if (!running.length) return { figures: [], note: portfolio.asOf ? "No SIPs are running." : NO_HOLDINGS };
    const figure = figureMaker(portfolio.asOf, "/plan");
    const checks = insightsOn ? (await financeInsights(userId)).sipChecks : null;
    return {
      figures: [
        figure("sip_total", "All SIPs, a month", portfolio.monthlySip),
        figure("sip_count", "SIPs running", running.length, "count"),
        ...(checks?.ready ? [figure("sip_missed_count", "SIPs with no recent instalment", checks.missing.length, "count")] : []),
        ...running.slice(0, LISTED).flatMap((fund, index) => [figure(`sip_${index + 1}_name`, `SIP ${index + 1} by amount: fund`, fund.name, "name"), figure(`sip_${index + 1}_amount`, `${fund.name}: SIP a month`, fund.sip)]),
      ],
    };
  },
});

const budgetTool = (userId: string, today: string): AskTool => ({
  name: "get_budget_month",
  description: "One month's budget: salary, spent, saved, left, and spending by category (Food, Groceries, Rent, Travel and so on). Call it once for each month asked about.",
  parameters: { type: "object", properties: { month: { type: "string", description: `The month as YYYY-MM. This month is ${today.slice(0, 7)}, last month is ${addMonths(today.slice(0, 7), -1)}.` } } },
  check: (input) => {
    const month = input.month ?? today.slice(0, 7);
    if (!isMonth(month)) return "month must look like 2026-11.";
    return month > today.slice(0, 7) ? "That month hasn't started yet." : { month };
  },
  status: ({ month }) => `Reading the budget for ${fmtMonth(month)}`,
  run: async ({ month }) => {
    const { data, dataMonths } = await loadBudget(userId, month, { createDefaults: false });
    const summary = summariseMonth(data, month, new Date(`${today}T12:00:00`));
    if (!dataMonths.includes(month) && !summary.spent) return { figures: [], note: `There is no spending recorded for ${fmtMonth(month)}.` };
    const name = fmtMonth(month);
    // The month is part of each id, so two months in one answer don't overwrite each other.
    const suffix = month === today.slice(0, 7) ? "" : `_${month.replace("-", "_")}`;
    const figure = figureMaker(month === today.slice(0, 7) ? today : null, "/budget");
    return {
      figures: [
        figure(`budget_month${suffix}`, "Month", month, "month"),
        figure(`budget_spent${suffix}`, `Spent in ${name}`, summary.spent),
        ...(summary.salary ? [figure(`budget_salary${suffix}`, `Salary for ${name}`, summary.salary.amount)] : []),
        ...(summary.left == null ? [] : [figure(`budget_left${suffix}`, `Left in ${name}`, summary.left)]),
        figure(`budget_saved${suffix}`, `Saved or invested in ${name}`, summary.saved),
        ...summary.byCategory.filter((row) => row.amount > 0).map((row) => figure(`budget_${row.category.toLowerCase().replace(/\W+/g, "_")}${suffix}`, `${row.category} in ${name}`, row.amount)),
      ],
    };
  },
});

const stocksTool = (userId: string): AskTool => ({
  name: "get_stocks",
  description: "The person's stocks: value, gain, each stock's share, and how concentrated they are.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Reading your stocks",
  run: async () => {
    const stocks = await stocksInsights(userId);
    if (!stocks.concentration.rows.length) return { figures: [], note: "There are no stocks in your portfolio." };
    const figure = figureMaker(stocks.asOf, "/stocks");
    return {
      figures: [
        figure("stocks_current", "Stocks: worth today", stocks.current),
        figure("stocks_invested", "Stocks: money put in", stocks.invested),
        figure("stocks_gain", "Stocks: gain", stocks.current - stocks.invested),
        figure("stocks_top_count", "Largest stocks counted together", Math.min(3, stocks.concentration.rows.length), "count"),
        figure("stocks_top3_share", "Largest stocks together, share of stocks", stocks.concentration.top3, "percent"),
        figure("stocks_share_of_everything", "Stocks, share of the whole portfolio", stocks.concentration.ofEverything, "percent"),
        ...stocks.concentration.rows.slice(0, LISTED).flatMap((row, index) => [
          figure(`stock_${index + 1}_name`, `Stock ${index + 1} by value: name`, row.symbol, "name"),
          figure(`stock_${index + 1}_value`, `${row.symbol}: worth today`, row.value),
          figure(`stock_${index + 1}_share`, `${row.symbol}: share of stocks`, row.share, "percent"),
        ]),
      ],
    };
  },
});

/** The modules this person can use: on for the install and not hidden by them. */
export async function modulesFor(userId: string): Promise<ModuleKey[]> {
  const { data } = await db()!.from("app_state").select("value").eq("user_id", userId).eq("key", "hiddenModules").maybeSingle();
  const hidden: unknown[] = Array.isArray(data?.value) ? data.value : [];
  return enabledModules().filter((key) => !hidden.includes(key));
}

/** The tools for one person, leaving out those whose module is off or hidden. */
export function askTools(userId: string, modules: readonly ModuleKey[], today: string): AskTool[] {
  return [
    portfolioTool(userId),
    netWorthTool(userId),
    sipsTool(userId, modules.includes("insights")),
    ...(modules.includes("insights") ? [returnsTool(userId)] : []),
    ...(modules.includes("budget") ? [budgetTool(userId, today)] : []),
    ...(modules.includes("stocks") ? [stocksTool(userId)] : []),
  ];
}
