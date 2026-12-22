"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSettings } from "@/lib/store";
import { fmtDate, inrFull, parseISO, signedPct } from "@/lib/format";
import { NAV_RANGES, dayOneReturn, navSeries, trailingReturns, type FundScheme, type NavPoint, type NavRange, type SchemeCandidate } from "@/lib/fundData";
import type { FundOrders } from "@/lib/useFundOrders";
import type { Fund } from "@/lib/types";

/** What /api/finance/fund-data answers for a scheme code. */
interface HistoryAnswer {
  available: boolean;
  error?: string;
  navs?: [string, number][];
}
/** What /api/finance/fund-data answers for a match by ISIN and name. */
interface MatchAnswer {
  available: boolean;
  error?: string;
  match?: SchemeCandidate | null;
  candidates?: SchemeCandidate[];
}

const day = (iso: string) => fmtDate(parseISO(iso));

/** GET a fund-data answer; a network failure reads as "not available". */
async function getAnswer<Answer>(query: string): Promise<Answer> {
  try {
    const response = await fetch(`/api/finance/fund-data?${query}`);
    return (await response.json()) as Answer;
  } catch {
    return { available: false, error: "Couldn't reach Miradhana." } as Answer;
  }
}

/**
 * Overview → a fund's details: its NAV over 1, 3 or 5 years (or
 * since launch) and trailing returns from public data (mfapi.in), and your
 * XIRR in it from the first saved purchase. The fund is matched to its scheme
 * by ISIN; when that fails the person picks it from a name search once (a
 * synced setting).
 */
export function FundDetail({ fund, orders }: { fund: Fund; orders: FundOrders | null }) {
  const scheme = useSettings((state) => state.fundSchemeCodes[fund.id]);
  const setFundScheme = useSettings((state) => state.setFundScheme);
  const dayOne = useMemo(() => dayOneReturn(orders?.orders ?? [], fund), [orders, fund]);
  const [choosing, setChoosing] = useState(false);
  const pick = useCallback(
    (picked: FundScheme) => {
      setFundScheme(fund.id, picked);
      setChoosing(false);
    },
    [fund.id, setFundScheme],
  );

  return (
    // Pinned to the visible part of the scrolling fund table, which is wider than the screen.
    <div style={{ display: "grid", gap: 4, padding: "4px 0 8px", position: "sticky", left: 0, width: "min(860px, calc(100vw - 72px))" }}>
      <DayOneLine dayOne={dayOne} loading={!orders} />
      {scheme && !choosing ? (
        <NavHistory scheme={scheme} onChange={() => setChoosing(true)} />
      ) : (
        <SchemePicker fund={fund} automatic={!scheme} onPick={pick} onCancel={scheme ? () => setChoosing(false) : undefined} />
      )}
    </div>
  );
}

/** Your XIRR in this fund from the first saved purchase, or why it isn't known. */
function DayOneLine({ dayOne, loading }: { dayOne: ReturnType<typeof dayOneReturn>; loading: boolean }) {
  if (loading) return <p className="small mute">Loading your orders…</p>;
  const text =
    dayOne.reason === "no-orders"
      ? "Your return from day one shows once Miradhana has this fund's orders (import the Console tradebook in History)."
      : dayOne.reason === "unknown-units"
        ? `Some units were bought before the first saved order (${day(dayOne.since!)}), so a return from day one would be wrong. Import older tradebooks in History to fill them in.`
        : dayOne.reason === "too-short"
          ? `Your return from day one shows 90 days after the first purchase (${day(dayOne.since!)}).`
          : null;
  return (
    <p className="small" style={{ marginTop: 0 }}>
      {text ?? (
        <>
          Your XIRR from day one (<span className="mute">{day(dayOne.since!)}</span>): <b className={dayOne.xirr != null && dayOne.xirr < 0 ? "loss" : "gain"}>{dayOne.xirr == null ? "—" : signedPct(dayOne.xirr * 100, 1)}</b>
          <span className="mute">
            {" "}
            a year, on {inrFull(dayOne.putIn)} put in{dayOne.takenOut ? ` and ${inrFull(dayOne.takenOut)} taken out` : ""}
          </span>
        </>
      )}
    </p>
  );
}

/** Find the fund's scheme: by ISIN automatically (the first time), else the person picks from a name search. */
function SchemePicker({ fund, automatic, onPick, onCancel }: { fund: Fund; automatic: boolean; onPick: (scheme: FundScheme) => void; onCancel?: () => void }) {
  const [answer, setAnswer] = useState<MatchAnswer | null>(null);
  const [choice, setChoice] = useState("");
  useEffect(() => {
    let cancelled = false;
    getAnswer<MatchAnswer>(`isin=${encodeURIComponent(fund.id)}&name=${encodeURIComponent(fund.name)}`).then((found) => {
      if (cancelled) return;
      if (automatic && found.available && found.match) onPick({ code: found.match.schemeCode, name: found.match.schemeName, by: "isin" });
      else {
        setAnswer(found);
        setChoice(String(found.match?.schemeCode ?? found.candidates?.[0]?.schemeCode ?? ""));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fund.id, fund.name, automatic, onPick]);

  if (!answer) return <p className="small mute">Finding this fund on mfapi.in…</p>;
  if (!answer.available) return <p className="small mute">{answer.error ?? "NAV history isn't available right now."}</p>;
  const candidates = answer.candidates ?? [];
  if (!candidates.length) return <p className="small mute">mfapi.in has no scheme with a name like this one, so there&apos;s no NAV history for it.</p>;
  const picked = candidates.find((candidate) => String(candidate.schemeCode) === choice);
  return (
    <div className="row small" style={{ gap: 8, alignItems: "end", flexWrap: "wrap" }}>
      <label className="field" style={{ minWidth: 260, flex: 1 }}>
        <span>{automatic ? "No scheme matched this fund's ISIN. Which one is it?" : "Which scheme is this fund?"}</span>
        <select value={choice} onChange={(event) => setChoice(event.target.value)}>
          {candidates.map((candidate) => (
            <option key={candidate.schemeCode} value={candidate.schemeCode}>
              {candidate.schemeName} ({candidate.schemeCode})
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn sm" disabled={!picked} onClick={() => picked && onPick({ code: picked.schemeCode, name: picked.schemeName, by: "picked" })}>
        Use this scheme
      </button>
      {onCancel && (
        <button type="button" className="btn ghost sm" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

/** NAV chart with a range switch, and the fund's trailing returns. */
function NavHistory({ scheme, onChange }: { scheme: FundScheme; onChange: () => void }) {
  const [answer, setAnswer] = useState<HistoryAnswer | null>(null);
  const [range, setRange] = useState<NavRange>("3Y");
  useEffect(() => {
    let cancelled = false;
    setAnswer(null);
    getAnswer<HistoryAnswer>(`code=${scheme.code}`).then((found) => !cancelled && setAnswer(found));
    return () => {
      cancelled = true;
    };
  }, [scheme.code]);
  const navs: NavPoint[] = useMemo(() => (answer?.navs ?? []).map(([date, nav]) => ({ date, nav })), [answer]);
  const series = useMemo(() => navSeries(navs, range), [navs, range]);
  const trailing = useMemo(() => trailingReturns(navs), [navs]);
  const latest = navs.at(-1);

  return (
    <div>
      <div className="spread small" style={{ flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <span className="mute">
          {scheme.name} · scheme {scheme.code}
          {scheme.by === "picked" ? " (picked by you)" : ""}
        </span>
        <button type="button" className="linkbtn small" onClick={onChange}>
          Change scheme
        </button>
      </div>
      {!answer ? (
        <p className="small mute">Loading NAV history…</p>
      ) : !answer.available || !latest ? (
        <p className="small mute">{answer.error ?? "No NAV history for this scheme."}</p>
      ) : (
        <>
          <div className="row" style={{ gap: 16, flexWrap: "wrap", marginBottom: 8 }}>
            {trailing.map((period) => (
              <span key={period.years} className="small">
                {period.years}Y <b className={period.percent != null && period.percent < 0 ? "loss" : ""}>{period.percent == null ? "—" : signedPct(period.percent, 1)}</b>
                {period.years > 1 && period.percent != null && <span className="mute"> a year</span>}
              </span>
            ))}
            <span className="small mute">
              NAV ₹{latest.nav.toLocaleString("en-IN", { maximumFractionDigits: 2 })} on {day(latest.date)}
            </span>
          </div>
          <div className="seg" role="tablist" aria-label="NAV chart range" style={{ marginBottom: 8 }}>
            {NAV_RANGES.map((option) => (
              <button key={option.id} type="button" role="tab" aria-selected={range === option.id} onClick={() => setRange(option.id)}>
                {option.id === "MAX" ? "Max" : option.id}
              </button>
            ))}
          </div>
          <div style={{ width: "100%", height: 200 }}>
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--hairline)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(date: string) => parseISO(date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })} stroke="var(--mute)" tickLine={false} fontSize={12} minTickGap={40} />
                <YAxis tickFormatter={(value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`} stroke="var(--mute)" tickLine={false} axisLine={false} fontSize={12} width={60} domain={["auto", "auto"]} />
                <Tooltip formatter={(value: number) => [`₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, "NAV"]} labelFormatter={(date) => day(String(date))} contentStyle={{ background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-sm)" }} />
                <Area type="monotone" dataKey="nav" stroke="var(--d-b)" fill="var(--d-b)" fillOpacity={0.1} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="small mute" style={{ marginBottom: 0 }}>
            The fund&apos;s own returns from public NAV data (mfapi.in, updated daily): what anyone who held it the whole time got, not your money-weighted return.
          </p>
        </>
      )}
    </div>
  );
}
