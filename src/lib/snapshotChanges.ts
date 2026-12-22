import type { SipInfo } from "@/lib/portfolioData";
import type { MfOrder } from "@/lib/sipHistory";

/**
 * Deciding whether a portfolio fetch is worth saving. Miradhana writes to the
 * database only when something changed since the last saved snapshot:
 * holdings added or removed (at any broker), units or money invested, or a SIP's amount,
 * status or step-up. Market value moves with every price tick, so a
 * value-only change is saved at most once per day (India time), which keeps
 * one point a day for the value-over-time chart. Pure functions, tested in
 * scripts/test-snapshot-changes.ts.
 */

/** One holding at one broker as compared between fetches (the same fund at two brokers is two of these). */
export interface ComparableHolding {
  kind: "mf" | "stock";
  id: string;
  /** the broker it sits at; holdings without one compare as one place */
  broker?: string;
  units: number;
  invested: number;
  current: number;
}

/** A SIP as compared between fetches. */
export interface ComparableSip {
  fundId: string;
  amount: number;
  status: string;
  stepUp: boolean;
}

/** The last saved state: the latest snapshot's holdings and the saved SIP list. */
export interface SavedPortfolio {
  takenAt: string;
  holdings: ComparableHolding[];
  sips: ComparableSip[];
}

/** Units closer than this are the same (Kite rounds fund units to 3 decimals). */
const UNIT_TOLERANCE = 0.0005;
/** Rupee amounts closer than this are the same. */
const RUPEE_TOLERANCE = 1;

/** The calendar day in India for a timestamp, as YYYY-MM-DD. */
export function indiaDay(timestamp: Date | string): string {
  const time = typeof timestamp === "string" ? new Date(timestamp) : timestamp;
  return new Date(time.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
}

/** SIPs from a fetch in the comparable shape. */
export function comparableSips(sips: Record<string, SipInfo>): ComparableSip[] {
  return Object.entries(sips).map(([fundId, sip]) => ({ fundId, amount: sip.amount, status: sip.status, stepUp: sip.stepUp }));
}

const holdingKey = (holding: ComparableHolding) => `${holding.kind}:${holding.id}:${holding.broker ?? ""}`;
const totalValue = (holdings: ComparableHolding[]) => holdings.reduce((sum, holding) => sum + holding.current, 0);

/**
 * Reasons a fetch differs from what is saved; an empty list means nothing
 * changed and nothing should be written. `sips` is null when the fetch had no
 * SIP list (quick connect), so SIPs aren't compared then.
 */
export function snapshotChanges(saved: SavedPortfolio | null, holdings: ComparableHolding[], sips: ComparableSip[] | null, now: Date): string[] {
  if (!saved) return ["first snapshot"];
  const reasons: string[] = [];
  const savedByKey = new Map(saved.holdings.map((holding) => [holdingKey(holding), holding]));
  const fetchedKeys = new Set(holdings.map(holdingKey));

  for (const holding of holdings) {
    const previous = savedByKey.get(holdingKey(holding));
    if (!previous) reasons.push(`new holding ${holding.id}`);
    else if (Math.abs(previous.units - holding.units) > UNIT_TOLERANCE) reasons.push(`units changed for ${holding.id}`);
    else if (Math.abs(previous.invested - holding.invested) >= RUPEE_TOLERANCE) reasons.push(`invested changed for ${holding.id}`);
  }
  for (const previous of saved.holdings) if (!fetchedKeys.has(holdingKey(previous))) reasons.push(`holding gone ${previous.id}`);

  if (sips) {
    const savedSips = new Map(saved.sips.map((sip) => [sip.fundId, sip]));
    for (const sip of sips) {
      const previous = savedSips.get(sip.fundId);
      if (!previous) reasons.push(`new SIP ${sip.fundId}`);
      else if (Math.abs(previous.amount - sip.amount) >= RUPEE_TOLERANCE || previous.status !== sip.status || previous.stepUp !== sip.stepUp) reasons.push(`SIP changed ${sip.fundId}`);
    }
    const fetchedSips = new Set(sips.map((sip) => sip.fundId));
    for (const previous of saved.sips) if (previous.status !== "stopped" && !fetchedSips.has(previous.fundId)) reasons.push(`SIP gone ${previous.fundId}`);
  }

  if (!reasons.length && indiaDay(saved.takenAt) !== indiaDay(now) && Math.abs(totalValue(saved.holdings) - totalValue(holdings)) >= RUPEE_TOLERANCE) {
    reasons.push("value moved (first change today)");
  }
  return reasons;
}

/** The order fields that can change after an order is first seen. */
type SavedOrderState = Pick<MfOrder, "order_key" | "status" | "amount" | "units" | "nav">;

/** Orders from a fetch that are new or whose status, amount, units or NAV changed since they were saved. */
export function ordersToSave(fetched: MfOrder[], saved: SavedOrderState[]): MfOrder[] {
  const savedByKey = new Map(saved.map((order) => [order.order_key, order]));
  const differs = (left: number | null, right: number | null) => (left ?? 0) !== (right ?? 0) && Math.abs((left ?? 0) - (right ?? 0)) > 1e-6;
  return fetched.filter((order) => {
    const previous = savedByKey.get(order.order_key);
    if (!previous) return true;
    return previous.status !== order.status || differs(Number(previous.amount), order.amount) || differs(previous.units === null ? null : Number(previous.units), order.units) || differs(previous.nav === null ? null : Number(previous.nav), order.nav);
  });
}
