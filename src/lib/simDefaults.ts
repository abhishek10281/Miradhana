import type { SimParams } from "./types";

/** Simulator defaults, shared by the browser store and the server APIs. */
export const DEFAULT_SIM: SimParams = {
  years: 20,
  extraEquity: 20000,
  stepUp: 0,
  returns: { Equity: 12, Debt: 7, Gold: 9 },
  singleReturn: 10,
  inflation: 6,
};
