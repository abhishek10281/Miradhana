/**
 * How Miradhana names and groups the instruments brokers send: a fund's
 * readable title and category from its scheme name, and a stock's kind
 * (stock or which sort of ETF) from its symbol. Shared by every broker
 * adapter (Kite, Kite MCP, INDmoney MCP, uploaded files). Pure.
 */
import type { Category } from "./types";

/** A fund's scheme name as a readable title: "SBI SMALL CAP FUND - DIRECT PLAN" → "SBI Small Cap Fund". */
export const fundTitle = (text: string) =>
  text
    .replace(/\s*-\s*DIRECT PLAN.*$/i, "")
    .toLowerCase()
    .replace(/\b(\w)/g, (letter) => letter.toUpperCase())
    .replace(/\bElss\b/g, "ELSS")
    .replace(/\bHdfc\b/g, "HDFC")
    .replace(/\bSbi\b/g, "SBI")
    .replace(/\bIcici\b/g, "ICICI");

/** A fund's category from its name: liquid, arbitrage and other debt funds are Debt; gold and silver are Gold; the rest Equity. */
export const fundCategory = (name: string): Category =>
  /liquid|arbitrage|debt|gilt|bond|overnight|money market|duration/i.test(name) ? "Debt" : /gold|silver/i.test(name) ? "Gold" : "Equity";

/** A demat holding's kind from its symbol: Gold, Silver, Liquid or Index ETF, otherwise Stock. */
export const stockKind = (symbol: string) =>
  /GOLD/i.test(symbol) ? "Gold ETF" : /SILVER/i.test(symbol) ? "Silver ETF" : /LIQUID/i.test(symbol) ? "Liquid ETF" : /BEES$/i.test(symbol) ? "Index ETF" : "Stock";
