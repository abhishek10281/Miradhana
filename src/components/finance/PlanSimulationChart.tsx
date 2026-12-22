"use client";

import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { inrCompact, inrFull } from "@/lib/format";
import type { SimulationLine } from "@/lib/goalSimulator";
import { planYears } from "@/lib/sipPlan";
import { PlanYearsTable } from "./PlanYearsTable";

/** First day of the month `monthsAhead` after this month. */
const monthDate = (monthsAhead: number) => new Date(new Date().getFullYear(), new Date().getMonth() + monthsAhead, 1);
/** "Jan 27" on the axis, "Jan 2027" in labels and the tooltip. */
const monthLabel = (monthsAhead: number, long = false) => monthDate(monthsAhead).toLocaleDateString("en-IN", { month: "short", year: long ? "numeric" : "2-digit" });

/** How each kind of line is drawn. */
const LINE_STYLE: Record<SimulationLine["role"], { stroke: string; width: number; dash?: string }> = {
  main: { stroke: "var(--strong)", width: 2.5 },
  compare: { stroke: "var(--mute)", width: 2 },
  needed: { stroke: "var(--strong)", width: 1.25, dash: "2 3" },
  putIn: { stroke: "var(--d-invested)", width: 2, dash: "6 4" },
};

/** A month on the chart: every line's value plus the band between money put in and the main line. */
type ChartRow = { month: number; returnsBand?: [number, number] } & Record<string, number | [number, number] | undefined>;

/** Axis ticks: every 3, 6, 12 or 24 months depending on how long the chart runs. */
function axisTicks(horizon: number): number[] {
  const step = horizon <= 24 ? 3 : horizon <= 72 ? 6 : horizon <= 180 ? 12 : 24;
  const ticks: number[] = [];
  for (let month = step; month <= horizon; month += step) ticks.push(month);
  return ticks;
}

/** Y axis from ₹0 to a round number above the highest line and the target, in four or five steps (₹15 L, ₹30 L…). */
function axisValues(lines: SimulationLine[], target: number): number[] {
  const highest = Math.max(target * 1.05, ...lines.flatMap((line) => line.values));
  const roughStep = highest / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(1, roughStep))));
  const step = ([1, 2, 2.5, 5, 10].find((multiple) => multiple * magnitude >= roughStep) ?? 10) * magnitude;
  return Array.from({ length: Math.ceil(highest / step) + 1 }, (_, index) => index * step);
}

/** Label for the "reach by" line, anchored so it stays inside the chart near either edge. */
function ReachByLabel({ viewBox, text, side }: { viewBox?: { x: number; y: number }; text: string; side: "start" | "middle" | "end" }) {
  if (!viewBox) return null;
  const shift = side === "start" ? -4 : side === "end" ? 4 : 0;
  return (
    <text x={viewBox.x + shift} y={viewBox.y - 8} textAnchor={side} fill="var(--ink-2)" fontSize={12}>
      {text}
    </text>
  );
}

/** One swatch of the legend, drawn like its line. */
function LegendSwatch({ role }: { role: SimulationLine["role"] }) {
  const style = LINE_STYLE[role];
  return (
    <svg width="22" height="10" aria-hidden="true">
      <line x1="0" y1="5" x2="22" y2="5" stroke={style.stroke} strokeWidth={style.width} strokeDasharray={style.dash} />
    </svg>
  );
}

/** Tooltip listing every line for the month under the pointer. */
function MonthTooltip({ active, payload, lines }: { active?: boolean; payload?: { payload: ChartRow }[]; lines: SimulationLine[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-month">{monthLabel(row.month, true)}</div>
      {lines.map((line) => (
        <div key={line.key} className="chart-tooltip-row">
          <LegendSwatch role={line.role} />
          <span>{line.name}</span>
          <span className="num">{inrFull(Number(row[line.key] ?? 0))}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Plan: the card under the question with the simulation behind its
 * answer, as a chart ("Worth over time") or a year-by-year table. Draws exactly the `lines` it is given (the same arrays
 * the answer comes from): the target as a horizontal line, the "reach by"
 * month as a vertical one, a dot and month where each line first reaches the
 * target, the gap at the "reach by" month for the line named in `gap`, and a
 * light band between money put in and the main line for the returns.
 */
export function PlanSimulationChart({
  lines,
  target,
  targetMonth,
  startPutIn,
  gap,
  caption,
  summary,
}: {
  lines: SimulationLine[];
  target: number;
  /** the "reach by" month (1 = next month) */
  targetMonth: number;
  /** money put in before next month (so far plus any lump sum), for the table's first year */
  startPutIn: number;
  /** a line's shortfall to show at the "reach by" month; omitted when nothing is short */
  gap?: { lineKey: string; amount: number };
  caption: string;
  /** one-sentence text equivalent of the chart */
  summary: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const mainLine = lines.find((line) => line.role === "main");
  const putInLine = lines.find((line) => line.role === "putIn");
  const horizon = mainLine?.values.length ?? 0;

  const rows = useMemo<ChartRow[]>(
    () =>
      Array.from({ length: horizon }, (_, index) => {
        const row: ChartRow = { month: index + 1 };
        for (const line of lines) row[line.key] = line.values[index];
        if (mainLine && putInLine) row.returnsBand = [putInLine.values[index], Math.max(putInLine.values[index], mainLine.values[index])];
        return row;
      }),
    [lines, horizon, mainLine, putInLine],
  );

  const years = useMemo(() => {
    if (!mainLine || !putInLine) return [];
    const months = putInLine.values.map((putIn, index) => ({ date: monthDate(index + 1), sip: putIn - (index ? putInLine.values[index - 1] : startPutIn), invested: putIn }));
    return planYears(months, mainLine.values, startPutIn);
  }, [mainLine, putInLine, startPutIn]);

  const gapValue = gap ? lines.find((line) => line.key === gap.lineKey)?.values[targetMonth - 1] : undefined;
  const bandLabelMonth = Math.max(1, Math.round(horizon * 0.82));
  const bandMiddle = mainLine && putInLine ? (mainLine.values[bandLabelMonth - 1] + putInLine.values[bandLabelMonth - 1]) / 2 : 0;
  const yTicks = useMemo(() => axisValues(lines, target), [lines, target]);
  const reachBySide = targetMonth < horizon * 0.25 ? "start" : targetMonth > horizon * 0.75 ? "end" : "middle";
  // The gap dot is only drawn when it is far enough from the target line to read; the sentence above says it either way.
  const showGap = !!gap && gapValue != null && gap.amount < 0 && -gap.amount > target * 0.04;
  const showBandLabel = !!mainLine && !!putInLine && mainLine.values[bandLabelMonth - 1] - putInLine.values[bandLabelMonth - 1] > target * 0.06;

  return (
    <section className="panel section plan-sim" aria-labelledby="plan-sim-h">
      <div className="panel-head">
        <h2 id="plan-sim-h">{view === "chart" ? "Worth over time" : "Year by year"}</h2>
        <div className="seg" role="group" aria-label="Show as">
          <button type="button" aria-pressed={view === "chart"} onClick={() => setView("chart")}>
            Chart
          </button>
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
            Table
          </button>
        </div>
      </div>
      {view === "chart" && (
        <ul className="plan-sim-legend" aria-label="Lines">
          {lines.map((line) => (
            <li key={line.key}>
              <LegendSwatch role={line.role} />
              {line.name}
            </li>
          ))}
        </ul>
      )}
      {view === "table" ? (
        <PlanYearsTable years={years} target={target} caption={`${mainLine?.name ?? "The plan"}, year by year`} />
      ) : (
        <div className="plan-sim-chart" role="img" aria-label={summary}>
          <ResponsiveContainer>
            <ComposedChart data={rows} margin={{ top: 24, right: 24, bottom: 0, left: 4 }}>
              <CartesianGrid stroke="var(--hairline)" vertical={false} />
              <XAxis dataKey="month" type="number" domain={[1, horizon]} ticks={axisTicks(horizon)} tickFormatter={(month: number) => monthLabel(month)} tick={{ fill: "var(--mute)", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis tickFormatter={(value: number) => inrCompact(value)} tick={{ fill: "var(--mute)", fontSize: 12 }} tickLine={false} axisLine={false} width={68} domain={[0, yTicks.at(-1) ?? "auto"]} ticks={yTicks} />
              <Tooltip content={<MonthTooltip lines={lines} />} />
              {mainLine && putInLine && <Area dataKey="returnsBand" stroke="none" fill="var(--accent)" fillOpacity={0.08} isAnimationActive={false} activeDot={false} />}
              {target > 0 && <ReferenceLine y={target} stroke="var(--ink-2)" strokeDasharray="4 4" label={{ value: `Target ${inrCompact(target)}`, fill: "var(--ink-2)", fontSize: 12, position: "insideTopLeft" }} />}
              {targetMonth >= 1 && targetMonth <= horizon && <ReferenceLine x={targetMonth} stroke="var(--ink-2)" strokeDasharray="2 4" label={<ReachByLabel text={`Reach by ${monthLabel(targetMonth, true)}`} side={reachBySide} />} />}
              {lines.map((line) => {
                const style = LINE_STYLE[line.role];
                return <Line key={line.key} type="monotone" dataKey={line.key} name={line.name} stroke={style.stroke} strokeWidth={style.width} strokeDasharray={style.dash} dot={false} isAnimationActive={false} />;
              })}
              {lines.map((line, index) =>
                line.crossingMonth != null && line.crossingMonth <= horizon ? (
                  <ReferenceDot key={`${line.key}-crossing`} x={line.crossingMonth} y={target} r={4} fill={LINE_STYLE[line.role].stroke} stroke="var(--surface)" label={{ value: monthLabel(line.crossingMonth, true), fill: "var(--ink)", fontSize: 12, position: index % 2 ? "bottom" : "top" }} />
                ) : null,
              )}
              {showGap && gap && gapValue != null && (
                <ReferenceDot x={targetMonth} y={gapValue} r={4} fill="var(--warn)" stroke="var(--surface)" label={{ value: `${inrCompact(-gap.amount)} short`, fill: "var(--warn)", fontSize: 12, position: targetMonth > horizon * 0.6 ? "left" : "right" }} />
              )}
              {showBandLabel && <ReferenceDot x={bandLabelMonth} y={bandMiddle} r={0} label={{ value: "returns", fill: "var(--strong)", fontSize: 12, position: "center" }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="small mute plan-sim-caption">{caption}</p>
    </section>
  );
}
