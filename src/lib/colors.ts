import type { Category } from "./types";
import type { BudgetCategory } from "./budget";

/** Fund category colours, from the design tokens. */
export const CATEGORY_COLOR: Record<Category, string> = { Equity: "var(--d-equity)", Debt: "var(--d-debt)", Gold: "var(--d-gold)" };

/** Gain / loss text colour for a signed number. */
export const toneOf = (value: number) => ({ color: value > 0 ? "var(--accent)" : value < 0 ? "var(--bad)" : undefined });

/** Budget category colours (spending categories match Budget). */
export const BUDGET_COLOR: Record<BudgetCategory, string> = {
  Food: "#b4533c",
  Groceries: "#2f7a5c",
  Shopping: "#6a5fb0",
  Travel: "#4b6fa8",
  Bills: "#7a8b3a",
  Rent: "#a64d6e",
  Health: "#2c7a7b",
  Fun: "#b07a1f",
  Fuel: "#8a6a3a",
  Education: "#3a6a8a",
  Other: "#8a8a8a",
  "Home loan": "#7d3f5c",
  Family: "#c0704a",
  Insurance: "#3f7d6e",
  Subscriptions: "#8a5fa0",
  Household: "#a8741a",
  "Card bill": "#5e6673",
  Investments: "var(--d-equity)",
  Transfers: "#b9ae9c",
  Income: "var(--accent)",
};
