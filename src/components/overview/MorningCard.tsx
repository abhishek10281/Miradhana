"use client";

import { AppLink } from "@/components/AppLink";
import { useMemo } from "react";
import { HOME_PATH } from "@/lib/appPath";
import { useFunds, useSettings } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { BrokerSignInLink } from "@/components/brokers/BrokerSignInLink";
import { kiteConnected, kiteLoginHref, useMe } from "@/lib/me";
import { useFundOrders } from "@/lib/useFundOrders";
import { useOverviewData } from "@/lib/useOverviewData";
import { sipCalendar } from "@/lib/planning";
import { sipChecks } from "@/lib/insights";
import { splitName } from "@/lib/fundInsights";
import { billsDueSoon, portfolioChange, sipDebitsToday, suggestedAction } from "@/lib/overview";
import { fmtDate, inr, inrFull, signedInr, signedPct, todayISO } from "@/lib/format";
import { useAlerts } from "@/lib/useAlerts";
import { Stat } from "@/components/ui";

const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th"}`;

/**
 * Overview's today card: how the portfolio moved since the last snapshot,
 * SIPs debiting today, bills due this week, and one suggested action.
 */
export function MorningCard() {
  const today = useMemo(() => new Date(), []);
  const todayIso = todayISO(today);
  const month = todayIso.slice(0, 7);
  const { invested, current, asOf } = usePortfolio();
  const funds = useFunds();
  const me = useMe((state) => state.me);
  const setDays = useSettings((state) => state.sipDebitDays);
  const orders = useFundOrders();
  const { history, budgets } = useOverviewData([month]);
  const budget = budgets[month];

  const change = useMemo(() => (history ? portfolioChange({ invested, current, asOf }, history.snapshots, today) : null), [history, invested, current, asOf, today]);
  const debits = useMemo(() => sipDebitsToday(sipCalendar(funds.map((fund) => ({ id: fund.id, name: splitName(fund.name).short, sip: fund.sip })), setDays, orders.data?.debitDays ?? {}, today), today), [funds, setDays, orders.data, today]);
  const bills = useMemo(() => (budget ? billsDueSoon(budget.summary.planned, today) : []), [budget, today]);
  const missed = useMemo(() => (history ? sipChecks(history.sips, history.moves, history.snapshots[0]?.taken_at ?? null, today).missing : []), [history, today]);
  const everUsedKite = Boolean(me && (me.kite.hasKeys || me.kiteMcp.used));
  const action = suggestedAction({
    kiteExpired: Boolean(me && me.setup.database && everUsedKite && !kiteConnected(me)),
    kiteLoginHref: kiteLoginHref(me, HOME_PATH),
    missedSips: missed.map((sip) => ({ fund: sip.fund, gap: sip.gap })),
    bills,
    sipDebits: debits,
  });
  const { visible: alerts } = useAlerts();
  // The alerts below already name a missed SIP or an overdue bill, and "nothing needs you" would contradict them.
  const saidByAlerts = alerts.length > 0 && ["missed-sip", "bill", "all-clear"].includes(action.id);
  const billsTotal = bills.reduce((total, bill) => total + bill.amount, 0);

  return (
    <section className="section" aria-labelledby="morning-h">
      <div className="section-head">
        <h2 id="morning-h">Today</h2>
      </div>
      {!saidByAlerts && (
        <p className={`morning-action${action.id === "all-clear" ? " clear" : ""}`} role="status">
          <span className="morning-action-label">Next</span>
          <span>{action.text}</span>
          {action.href &&
            (action.id === "kite-login" ? (
              <BrokerSignInLink href={action.href} className="btn sm primary">
                Log in
              </BrokerSignInLink>
            ) : (
              <AppLink href={action.href} className="btn sm primary">
                Go
              </AppLink>
            ))}
        </p>
      )}
      <div className="figs morning-figs">
        {change && (
          <Stat
            className="tint tint-ink"
            label={change.asOf === todayIso ? "Today's change" : `Change on ${fmtDate(change.asOf, false)}`}
            value={<span className={change.change >= 0 ? "gain" : "loss"}>{signedInr(change.change)}</span>}
            sub={`${signedPct(change.share * 100, 2)} since ${fmtDate(change.since, false)} · money put in left out`}
          />
        )}
        <Stat className="tint tint-purple" label="SIPs debiting today" value={debits.amount ? inrFull(debits.amount) : "None"} sub={debits.amount ? debits.names.join(", ") : "nothing goes out today"} />
        <Stat
          className="tint tint-gold"
          label="Bills this week"
          value={bills.length ? inr(billsTotal) : "None due"}
          sub={bills.length ? bills.map((bill) => `${bill.name} ${bill.overdue ? "(overdue)" : bill.dueDay ? `(${ordinal(bill.dueDay)})` : ""}`).join(", ") : budget === null ? "no budget yet" : "nothing due in the next 7 days"}
        />
      </div>
    </section>
  );
}
