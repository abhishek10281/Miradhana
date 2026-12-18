"use client";

import { THRESHOLDS, type SimResult } from "@/lib/sim";
import { inr } from "@/lib/format";

const now = new Date();
const BASE = now.getFullYear();
const monthDate = (monthsAhead: number) => new Date(now.getFullYear(), now.getMonth() + monthsAhead, 1);
const fmtMonth = (monthsAhead: number) => monthDate(monthsAhead).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
const markLabel = (amount: number) => (amount >= 1e7 ? `₹${+(amount / 1e7).toFixed(2)} Cr` : `₹${+(amount / 1e5).toFixed(2)} L`);

/**
 * "The road ahead": corpus milestones placed on a time axis from today to the horizon.
 * Crossings are pins; labels alternate above and below so they never collide.
 * Under 720px it turns into a vertical list (CSS).
 */
export function RoadAhead({ projection, years, start }: { projection: SimResult; years: number; start: number }) {
  const total = years * 12;
  const marks = THRESHOLDS.filter((threshold) => threshold > start).map((threshold) => ({ threshold, month: projection.crossings[threshold] }));
  const reached = marks.filter((mark) => mark.month !== undefined);
  const next = marks.find((mark) => mark.month === undefined);
  const lastM = reached.length ? reached[reached.length - 1].month! : 0;
  const pct = (months: number) => `${Math.min(100, (months / total) * 100)}%`;
  const ticks = Array.from({ length: Math.floor(years / 5) + 1 }, (_, index) => index * 5);
  // Labels alternate above/below; a label is skipped (dot only) when it would
  // sit too close to the previous label in the same row. The last one always shows.
  const GAP = 9; // % of the road width
  const lastAt: [number, number] = [-Infinity, -Infinity];
  const rows = reached.map((mark, index) => {
    const position = Math.min(100, (mark.month! / total) * 100);
    const isLast = index === reached.length - 1;
    const preferred = index % 2;
    for (const share of [preferred, 1 - preferred]) {
      if (position - lastAt[share] >= GAP) {
        lastAt[share] = position;
        return share;
      }
    }
    if (isLast) {
      lastAt[preferred] = position;
      return preferred;
    }
    return -1;
  });
  return (
    <div>
      <div className="road" role="img" aria-label={`Corpus milestones: ${reached.map((mark) => `${markLabel(mark.threshold)} by ${fmtMonth(mark.month!)}`).join(", ")}`}>
        <div className="road-line" />
        <div className="road-fill" style={{ width: pct(lastM) }} />
        <div className="road-now" title="Today" />
        {ticks.map((tick) => (
          <span key={tick} className="road-tick" style={{ left: pct(tick * 12) }}>
            {tick === 0 ? "Now" : BASE + tick}
          </span>
        ))}
        {reached.map((mark, index) => (
          <div
            key={mark.threshold}
            className={`road-pin reached${rows[index] === 1 ? " low" : ""}`}
            style={{ left: pct(mark.month!) }}
            title={`${markLabel(mark.threshold)} · ${fmtMonth(mark.month!)}`}
          >
            <span className="road-dot" />
            {rows[index] !== -1 && (
              <span className="road-label">
                <b>{markLabel(mark.threshold)}</b>
                {fmtMonth(mark.month!)}
              </span>
            )}
          </div>
        ))}
      </div>
      <ol className="road-list">
        {reached.map((mark) => (
          <li key={mark.threshold}>
            <b>{markLabel(mark.threshold)}</b>
            <span className="small mute">{fmtMonth(mark.month!)}</span>
          </li>
        ))}
      </ol>
      {next && <p className="small mute" style={{ marginTop: 12 }}>Next after that: {markLabel(next.threshold)}, beyond {BASE + years} on these settings.</p>}
    </div>
  );
}

/** Proportional bar + legend. Values must be non-negative. */
export function AllocationBar({ parts, format = inr, label }: { parts: { key: string; label: string; value: number; color: string }[]; format?: (value: number) => string; label: string }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  const shown = parts.filter((part) => part.value > 0);
  return (
    <div>
      <div className="alloc" role="img" aria-label={`${label}: ${shown.map((part) => `${part.label} ${Math.round((part.value / total) * 100)}%`).join(", ")}`}>
        {shown.map((part) => (
          <span key={part.key} style={{ width: `${(part.value / total) * 100}%`, background: part.color }} title={`${part.label}: ${format(part.value)}`} />
        ))}
      </div>
      <div className="legend">
        {shown.map((part) => (
          <span key={part.key}>
            <i className="sw" style={{ background: part.color }} />
            {part.label} <b>{format(part.value)}</b>
            <span className="mute">{Math.round((part.value / total) * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

