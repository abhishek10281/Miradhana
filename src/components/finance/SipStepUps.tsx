"use client";

import { useMemo } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { inrFull } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { fundStepUp, normalizeSipPlan } from "@/lib/sipPlan";

/**
 * Plan → Fine-tune → Step-up per fund: a fund's own yearly step-up,
 * used instead of the planner's step-up for every SIP. Empty means "same as
 * every SIP".
 */
export function SipStepUps() {
  const funds = useFunds();
  const savedPlan = useSettings((state) => state.sipPlan);
  const plan = useMemo(() => normalizeSipPlan(savedPlan), [savedPlan]);
  const setPlan = useSettings((state) => state.setSipPlan);
  const running = funds.filter((fund) => fund.sip > 0);

  const setOne = (fundId: string, percent: number | null) => {
    const next = { ...plan.stepUps };
    if (percent == null) delete next[fundId];
    else next[fundId] = Math.min(50, Math.max(0, percent));
    setPlan({ stepUps: next });
  };

  return (
    <section aria-labelledby="stepup-h">
      <div className="spread">
        <h3 id="stepup-h">Step-up per fund</h3>
        {Object.keys(plan.stepUps).length > 0 && (
          <button type="button" className="btn ghost sm" onClick={() => setPlan({ stepUps: {} })}>
            All at {plan.stepUp}%
          </button>
        )}
      </div>
      {running.length === 0 ? (
        <p className="small mute" style={{ marginTop: 0 }}>
          No running SIPs to step up yet.
        </p>
      ) : (
        <ul className="stepups">
          {running.map((fund) => {
            const name = splitName(fund.name).short;
            const own = plan.stepUps[fund.id];
            const percent = fundStepUp(plan, fund.id);
            return (
              <li key={fund.id}>
                <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                  <span className="fund-name">{name}</span>
                  <div className="small mute num">
                    {inrFull(fund.sip)}/mo{percent > 0 ? ` → ${inrFull(Math.round(fund.sip * (1 + percent / 100)))} next year` : ""}
                  </div>
                </div>
                <label className="row small" style={{ gap: 6 }}>
                  <input
                    className="cell-input"
                    style={{ width: 72 }}
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    inputMode="numeric"
                    value={own ?? ""}
                    placeholder={String(plan.stepUp)}
                    onChange={(event) => setOne(fund.id, event.target.value === "" ? null : Number(event.target.value) || 0)}
                    aria-label={`${name}: yearly step-up %`}
                  />
                  % a year
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
