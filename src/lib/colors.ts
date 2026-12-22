import type { Category } from "./types";
import type { BudgetCategory } from "./budget";

/** Fund category colours, from the design tokens. */
export const CATEGORY_COLOR: Record<Category, string> = { Equity: "var(--d-equity)", Debt: "var(--d-debt)", Gold: "var(--d-gold)" };

/** Gain / loss text colour for a signed number. */
export const toneOf = (value: number) => ({ color: value > 0 ? "var(--gain)" : value < 0 ? "var(--loss)" : undefined });

/** A lighter step of a category colour, for lists with more categories than colours. */
const faded = (color: string) => `color-mix(in oklab, ${color} 50%, var(--sunken))`;

/** Budget category colours (spending categories match Budget). None is green or red: those mean profit and loss. */
export const BUDGET_COLOR: Record<BudgetCategory, string> = {
  Food: "var(--c-6)",
  Groceries: "var(--c-2)",
  Shopping: "var(--c-1)",
  Travel: "var(--c-5)",
  Bills: "var(--c-3)",
  Rent: "var(--c-4)",
  Health: "var(--c-8)",
  Fun: faded("var(--c-3)"),
  Fuel: faded("var(--c-6)"),
  Education: faded("var(--c-5)"),
  Other: "var(--c-7)",
  "Home loan": faded("var(--c-4)"),
  Family: faded("var(--c-1)"),
  Insurance: faded("var(--c-2)"),
  Subscriptions: faded("var(--c-8)"),
  Household: "color-mix(in oklab, var(--c-3) 60%, var(--c-4))",
  "Card bill": "color-mix(in oklab, var(--c-5) 55%, var(--c-7))",
  Investments: "color-mix(in oklab, var(--c-1) 55%, var(--c-4))",
  Transfers: faded("var(--c-7)"),
  Income: "var(--accent-2)",
};
