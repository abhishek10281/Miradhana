"use client";

import { inr, inrFull } from "@/lib/format";
import { Stat } from "@/components/ui";
import { DataScope } from "./DataScope";

/** Where each fund's monthly SIP figure comes from. */
export interface SipSources {
  /** funds whose SIP comes from a Kite SIP (mandate) */
  fromKite: number;
  /** funds whose SIP was typed in by the person */
  typedIn: number;
}

/**
 * Plan → Portfolio snapshot: what you actually have today, kept
 * apart from what the plan proposes. Money put in (the base of every
 * projection), market value, unrealised gain and the current monthly SIP with
 * where it comes from. SIPs are never inferred from holdings: only Kite's SIPs
 * and amounts typed in count. Mutual funds only, labelled as such, with the
 * amount in stocks that isn't counted.
 */
export function PlanSnapshot({ invested, value, sipTotal, sources }: { invested: number; value: number; sipTotal: number; sources: SipSources }) {
  const gain = value - invested;
  const sourceText = [sources.fromKite ? `${sources.fromKite} from your saved SIPs` : "", sources.typedIn ? `${sources.typedIn} typed in by you` : ""].filter(Boolean).join(", ") || "no SIPs found";
  return (
    <section aria-labelledby="plan-actual-h" style={{ marginBottom: 24 }}>
      <h2 id="plan-actual-h" className="sr-only">
        Today, actual
      </h2>
      <p className="plan-scope">
        <DataScope covers="funds" showLeftOut />
      </p>
      <div className="figs">
        <Stat lead label="Put in so far" value={inrFull(invested)} sub="principal; projections start here" />
        <Stat label="Worth today" value={inrFull(value)} sub="market value" />
        <Stat
          label="Unrealised gain"
          value={
            <span className={gain >= 0 ? "gain" : "loss"}>
              {gain >= 0 ? "+" : "−"}
              {inr(Math.abs(gain))}
            </span>
          }
          sub={`${gain >= 0 ? "+" : "−"}${Math.abs((gain / (invested || 1)) * 100).toFixed(1)}% on what you put in`}
        />
        <Stat label="Monthly SIP today" value={inrFull(sipTotal)} sub={sourceText} />
      </div>
    </section>
  );
}
