"use client";

import { EMPTY_TAX_INPUTS, normalizeTaxYears, type TaxYearSettings } from "./incomeTax";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SIM } from "./simDefaults";
import type { Asset, FireInputs, MonthlySpend, Scenario, Split } from "./insights";
import type { ExitLoadRule } from "./planning";
import type { FundScheme } from "./fundData";
import { DEFAULT_SIP_PLAN, normalizeSavedPlans, normalizeSipPlan, type SavedPlan, type SipPlan } from "./sipPlan";
import { DEFAULT_ALERT_RULES, normalizeAlertRules, normalizeDismissals, withDismissal, type AlertDismissals, type AlertRules } from "./alerts";
import type { Fund, SimParams } from "./types";
import { usePortfolio } from "./portfolio";

export const PURPOSES = ["Long term", "Retirement", "Travel", "Car", "Marriage", "Home", "Emergency", "Tax saving"];


interface FinanceState {
  sipOverrides: Record<string, number>;
  fundPurpose: Record<string, string>;
  customPurposes: string[];
  setPurpose: (id: string, purpose: string) => void;
  sim: SimParams;
  /** Finance insights */
  targetSplit: Split | null;
  fire: FireInputs;
  /** long-term gains already booked, per financial year ("2026-27") */
  bookedGains: Record<string, number>;
  /** Tax: figures typed per financial year (salary, other income, deductions, tax paid) and the regime looked at */
  taxYears: Record<string, TaxYearSettings>;
  setTaxYear: (fy: string, changes: Partial<TaxYearSettings>) => void;
  scenarios: Scenario[];
  assets: Asset[];
  /** monthly spending totals by category, from statement imports */
  spending: MonthlySpend;
  monthlyIncome: number;
  setTargetSplit: (split: Split | null) => void;
  setFire: (fire: Partial<FireInputs>) => void;
  setBookedGains: (fy: string, gains: number) => void;
  saveScenario: (scenario: Scenario) => void;
  removeScenario: (id: string) => void;
  upsertAsset: (asset: Asset) => void;
  removeAsset: (id: string) => void;
  setSpending: (monthlySpend: MonthlySpend) => void;
  setMonthlyIncome: (income: number) => void;
  sipPlan: SipPlan;
  setSipPlan: (changes: Partial<SipPlan>) => void;
  /** Plan: saved versions of the plan, newest first */
  savedPlans: SavedPlan[];
  /** Adds a saved plan, or replaces the one with the same id. */
  savePlan: (savedPlan: SavedPlan) => void;
  deleteSavedPlan: (id: string) => void;
  /** sector the person tagged each stock with, by symbol */
  stockSectors: Record<string, string>;
  setStockSector: (symbol: string, sector: string) => void;
  /** Mutual funds: SIP debit day per fund (1-31), exit-load rule per fund, and the today's-rupees toggle */
  sipDebitDays: Record<string, number>;
  setSipDebitDay: (fundId: string, day: number | null) => void;
  exitLoads: Record<string, ExitLoadRule>;
  setExitLoad: (fundId: string, rule: ExitLoadRule | null) => void;
  /** Mutual funds: each fund's AMFI scheme code on mfapi.in, matched by ISIN or picked by the person */
  fundSchemeCodes: Record<string, FundScheme>;
  setFundScheme: (fundId: string, scheme: FundScheme | null) => void;
  setSip: (id: string, amount: number) => void;
  resetSips: () => void;
  setSim: (patch: Partial<SimParams>) => void;
  resetSim: () => void;
  /** Settings → Modules: modules this person hid from their menu */
  hiddenModules: string[];
  /** hide or show one module in this person's menu */
  setModuleHidden: (key: string, hidden: boolean) => void;
  /** Alerts: which rules are on and their thresholds */
  alertRules: AlertRules;
  setAlertRules: (changes: Partial<AlertRules>) => void;
  /** Alerts dismissed or snoozed, by alert id */
  alertDismissals: AlertDismissals;
  /** dismiss (`snoozeDays` null) or snooze an alert */
  dismissAlert: (id: string, snoozeDays: number | null) => void;
  /** bring every dismissed and snoozed alert back */
  clearDismissals: () => void;
}

/** Client store for everything the person edits (plans, dials, settings, ...). Persisted in the browser and synced to the database. */
export const useSettings = create<FinanceState>()(
  persist(
    (set) => ({
      sipOverrides: {},
      fundPurpose: {},
      customPurposes: [],
      setPurpose: (id, purpose) =>
        set((state) => {
          const trimmed = purpose.trim();
          const builtIn = PURPOSES.includes(trimmed);
          return {
            fundPurpose: { ...state.fundPurpose, [id]: trimmed },
            customPurposes: trimmed && !builtIn && !state.customPurposes.includes(trimmed) ? [...state.customPurposes, trimmed] : state.customPurposes,
          };
        }),
      sim: DEFAULT_SIM,
      targetSplit: null,
      fire: { monthlyExpense: 0, withdrawalRate: 3.5 },
      bookedGains: {},
      taxYears: {},
      scenarios: [],
      assets: [],
      spending: {},
      monthlyIncome: 0,
      setTargetSplit: (targetSplit) => set({ targetSplit }),
      setFire: (fire) => set((state) => ({ fire: { ...state.fire, ...fire } })),
      setBookedGains: (fy, amount) => set((state) => ({ bookedGains: { ...state.bookedGains, [fy]: amount } })),
      setTaxYear: (fy, changes) =>
        set((state) => {
          const current = state.taxYears[fy] ?? { inputs: EMPTY_TAX_INPUTS, regime: null, slips: [] };
          return { taxYears: { ...state.taxYears, [fy]: { ...current, ...changes } } };
        }),
      saveScenario: (saved) => set((state) => ({ scenarios: [...state.scenarios.filter((scenario) => scenario.id !== saved.id), saved] })),
      removeScenario: (id) => set((state) => ({ scenarios: state.scenarios.filter((scenario) => scenario.id !== id) })),
      upsertAsset: (asset) =>
        set((state) => {
          const position = state.assets.findIndex((existing) => existing.id === asset.id);
          const assets = [...state.assets];
          if (position >= 0) assets[position] = asset;
          else assets.push(asset);
          return { assets };
        }),
      removeAsset: (id) => set((state) => ({ assets: state.assets.filter((asset) => asset.id !== id) })),
      setSpending: (spending) => set({ spending }),
      setMonthlyIncome: (monthlyIncome) => set({ monthlyIncome }),
      sipPlan: DEFAULT_SIP_PLAN,
      setSipPlan: (changes) => set((state) => ({ sipPlan: { ...state.sipPlan, ...changes } })),
      savedPlans: [],
      savePlan: (savedPlan) => set((state) => ({ savedPlans: [savedPlan, ...state.savedPlans.filter((existing) => existing.id !== savedPlan.id)].slice(0, 30) })),
      deleteSavedPlan: (id) => set((state) => ({ savedPlans: state.savedPlans.filter((existing) => existing.id !== id) })),
      stockSectors: {},
      setStockSector: (symbol, sector) =>
        set((state) => {
          const stockSectors = { ...state.stockSectors };
          const trimmed = sector.trim().slice(0, 40);
          if (trimmed) stockSectors[symbol] = trimmed;
          else delete stockSectors[symbol];
          return { stockSectors };
        }),
      sipDebitDays: {},
      setSipDebitDay: (fundId, day) =>
        set((state) => {
          const sipDebitDays = { ...state.sipDebitDays };
          if (day == null) delete sipDebitDays[fundId];
          else sipDebitDays[fundId] = Math.min(31, Math.max(1, Math.round(day)));
          return { sipDebitDays };
        }),
      exitLoads: {},
      setExitLoad: (fundId, rule) =>
        set((state) => {
          const exitLoads = { ...state.exitLoads };
          if (rule == null) delete exitLoads[fundId];
          else exitLoads[fundId] = rule;
          return { exitLoads };
        }),
      fundSchemeCodes: {},
      setFundScheme: (fundId, scheme) =>
        set((state) => {
          const fundSchemeCodes = { ...state.fundSchemeCodes };
          if (scheme == null) delete fundSchemeCodes[fundId];
          else fundSchemeCodes[fundId] = scheme;
          return { fundSchemeCodes };
        }),
      setSip: (id, amount) => set((state) => ({ sipOverrides: { ...state.sipOverrides, [id]: amount } })),
      resetSips: () => set({ sipOverrides: {} }),
      setSim: (patch) => set((state) => ({ sim: { ...state.sim, ...patch } })),
      resetSim: () => set({ sim: DEFAULT_SIM }),
      hiddenModules: [],
      setModuleHidden: (key, hidden) => set((state) => ({ hiddenModules: hidden ? [...new Set([...state.hiddenModules, key])] : state.hiddenModules.filter((hiddenKey) => hiddenKey !== key) })),
      alertRules: DEFAULT_ALERT_RULES,
      setAlertRules: (changes) => set((state) => ({ alertRules: normalizeAlertRules({ ...state.alertRules, ...changes }) })),
      alertDismissals: {},
      dismissAlert: (id, snoozeDays) => set((state) => ({ alertDismissals: withDismissal(state.alertDismissals, id, snoozeDays) })),
      clearDismissals: () => set({ alertDismissals: {} }),
    }),
    {
      name: "miradhana-v1",
      version: 1,
      /** Older saves keep working: anything missing falls back to today's defaults. */
      migrate: (persisted) => (persisted ?? {}) as FinanceState,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<FinanceState>;
        return {
          ...current,
          ...saved,
          sim: { ...current.sim, ...(saved.sim ?? {}), returns: { ...current.sim.returns, ...(saved.sim?.returns ?? {}) } },
          customPurposes: Array.isArray(saved.customPurposes) ? saved.customPurposes : current.customPurposes,
          fundPurpose: saved.fundPurpose && typeof saved.fundPurpose === "object" ? saved.fundPurpose : current.fundPurpose,
          sipOverrides: saved.sipOverrides && typeof saved.sipOverrides === "object" ? saved.sipOverrides : current.sipOverrides,
          targetSplit: saved.targetSplit && typeof saved.targetSplit === "object" ? saved.targetSplit : current.targetSplit,
          fire: { ...current.fire, ...(saved.fire && typeof saved.fire === "object" ? saved.fire : {}) },
          bookedGains: saved.bookedGains && typeof saved.bookedGains === "object" ? saved.bookedGains : current.bookedGains,
          taxYears: saved.taxYears && typeof saved.taxYears === "object" ? normalizeTaxYears(saved.taxYears) : current.taxYears,
          scenarios: Array.isArray(saved.scenarios) ? saved.scenarios : current.scenarios,
          assets: Array.isArray(saved.assets) ? saved.assets : current.assets,
          spending: saved.spending && typeof saved.spending === "object" ? saved.spending : current.spending,
          monthlyIncome: typeof saved.monthlyIncome === "number" ? saved.monthlyIncome : current.monthlyIncome,
          sipPlan: normalizeSipPlan(saved.sipPlan),
          savedPlans: normalizeSavedPlans(saved.savedPlans),
          stockSectors: saved.stockSectors && typeof saved.stockSectors === "object" ? saved.stockSectors : current.stockSectors,
          sipDebitDays: saved.sipDebitDays && typeof saved.sipDebitDays === "object" ? saved.sipDebitDays : current.sipDebitDays,
          exitLoads: saved.exitLoads && typeof saved.exitLoads === "object" ? saved.exitLoads : current.exitLoads,
          hiddenModules: Array.isArray(saved.hiddenModules) ? saved.hiddenModules.filter((key): key is string => typeof key === "string") : current.hiddenModules,
          alertRules: normalizeAlertRules(saved.alertRules),
          alertDismissals: normalizeDismissals(saved.alertDismissals),
          fundSchemeCodes: saved.fundSchemeCodes && typeof saved.fundSchemeCodes === "object" ? saved.fundSchemeCodes : current.fundSchemeCodes,
        };
      },
    },
  ),
);

/** Avoids hydration mismatches: persisted state is only read after mount. */
export function useHydrated(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => setOk(true), []);
  return ok;
}

/** This user's funds (fresh from Kite, or the last snapshot) with SIP amounts from Kite, plus your own edits. */
export function useFunds(): Fund[] {
  const overrides = useSettings((state) => state.sipOverrides);
  const { funds, sips } = usePortfolio();
  return useMemo(
    () =>
      funds.map((fund) => {
        const seed = sips[fund.id];
        const own = overrides[fund.id];
        return {
          ...fund,
          sip: own ?? seed?.amount ?? 0,
          sipEstimated: false,
          sipStatus: seed?.status,
          sipStepUp: seed?.stepUp ?? false,
          sipPausedAmount: seed?.pausedAmount,
        };
      }),
    [overrides, funds, sips],
  );
}

