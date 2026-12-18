/** Store fields kept in Supabase so plans, dials and settings follow you across devices. */
export const SYNC_KEYS = ["sim", "sipOverrides", "fundPurpose", "customPurposes", "targetSplit", "fire", "bookedGains", "taxYears", "scenarios", "assets", "spending", "monthlyIncome", "sipPlan", "alertRules", "alertDismissals", "sipDebitDays", "exitLoads", "stockSectors", "fundSchemeCodes", "savedPlans", "hiddenModules"] as const;
/** A piece of settings that syncs to the database. */
export type SyncKey = (typeof SYNC_KEYS)[number];
