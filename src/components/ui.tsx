"use client";

import type { ReactNode } from "react";

/** One key figure in a page's `.figs` strip. `trend` is a small trend line under it; `className` adds a card colour (`tint tint-…`) when the figure is a card of its own. */
export function Stat({ label, value, sub, trend, className = "" }: { label: string; value: ReactNode; sub?: ReactNode; trend?: ReactNode; className?: string }) {
  return (
    <div className={`fig ${className}`.trim()}>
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
