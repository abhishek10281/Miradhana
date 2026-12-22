"use client";

import type { ReactNode } from "react";

/** One key figure in a page's `.figs` strip. `lead` marks the single figure that matters most; `trend` is a small trend line under it. */
export function Stat({ label, value, sub, lead, trend }: { label: string; value: ReactNode; sub?: ReactNode; lead?: boolean; trend?: ReactNode }) {
  return (
    <div className={`fig${lead ? " lead" : ""}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
      {trend}
    </div>
  );
}

/** Shape-matched placeholder while saved data loads, instead of a bare "Loading…". */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="sk" style={{ width: 220, height: 30, marginBottom: 10 }} />
      <div className="sk" style={{ width: "min(520px, 80%)", height: 14, marginBottom: 24 }} />
      <div className="sk" style={{ height: 92, marginBottom: 24 }} />
      <div className="sk" style={{ height: 260 }} />
    </div>
  );
}
