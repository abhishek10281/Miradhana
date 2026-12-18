/** Compact rupees: ₹1.25 Cr, ₹4.5 L, ₹12.3 K, or the plain amount below a thousand. */
export const inr = (amount: number, digits = 2): string => {
  const absolute = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (absolute >= 1e7) return `${sign}₹${(absolute / 1e7).toFixed(digits)} Cr`;
  if (absolute >= 1e5) return `${sign}₹${(absolute / 1e5).toFixed(digits)} L`;
  return `${sign}₹${Math.round(absolute).toLocaleString("en-IN")}`;
};

/** Full rupees with Indian digit grouping: ₹1,25,000. */
/** Projections in lakh or crore without trailing zeros: ₹50 L, ₹1.25 Cr, ₹42.86 L; under a lakh in full rupees. */
export const inrCompact = (amount: number): string => inr(amount).replace(/\.00 (L|Cr)$/, " $1").replace(/(\.\d)0 (L|Cr)$/, "$1 $2");

export const inrFull = (amount: number): string => `₹${Math.round(amount).toLocaleString("en-IN")}`;

/** "+₹1,250" / "−₹300" */
export const signedInr = (amount: number): string => `${amount >= 0 ? "+" : "−"}${inrFull(Math.abs(amount))}`;

/** "+2.35%" from a percentage (2.35), or "—" for null. */
export const signedPct = (percent: number | null, digits = 2): string => (percent == null ? "—" : `${percent >= 0 ? "+" : "−"}${Math.abs(percent).toFixed(digits)}%`);

/** Indian-style date: "5 Dec" (short) or "5 Dec 2026" (full). */
export const fmtDate = (date: string | Date, withYear = true): string =>
  (typeof date === "string" ? new Date(date) : date).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });

/** "Dec 2026" for a "2026-12" month key. */
export const fmtMonth = (key: string, shortYear = false): string =>
  new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: shortYear ? "2-digit" : "numeric" });

/** Local calendar date as YYYY-MM-DD (never UTC). */
export const todayISO = (date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Parse YYYY-MM-DD as a local date. */
export const parseISO = (iso: string): Date => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

/** Short random id for items stored in the browser (assets, saved plans). */
export const newId = (): string => Math.random().toString(36).slice(2, 10);
