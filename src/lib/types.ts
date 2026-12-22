import type { BrokerId } from "./brokers";

/** Fund categories. Arbitrage funds count as Debt. */
export type Category = "Equity" | "Debt" | "Gold";

/** A holding (fund or stock): units, money invested and value today. */
export interface Holding {
  id: string;
  name: string;
  folio: string;
  category: Category;
  units: number;
  avgNav: number;
  lastNav: number;
  invested: number;
  current: number;
  /** where the holding sits: one part per broker, adding up to the totals above (see src/lib/brokers.ts) */
  brokers?: BrokerPart[];
}

/** One broker's part of a holding: the same fund or stock at two brokers has two parts. */
export interface BrokerPart {
  broker: BrokerId;
  units: number;
  invested: number;
  current: number;
}

/** A fund with its category, monthly SIP and purpose. */
export interface Fund extends Holding {
  sip: number;
  sipEstimated: boolean;
  sipStatus?: string;
  sipStepUp?: boolean;
  sipPausedAmount?: number;
}

/** Simulator dials: years, returns per category, step-up, inflation and the plan B extra SIP. */
export interface SimParams {
  years: number;
  extraEquity: number;
  stepUp: number;
  /** Annual return % by fund type, used when `singleReturn` is null. */
  returns: Record<Category, number>;
  /** One annual return % for every fund type (Plan); null = use `returns` by type. */
  singleReturn: number | null;
  inflation: number;
}

