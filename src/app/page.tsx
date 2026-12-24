"use client";

import { useEffect, useState } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio, usePortfolioStore } from "@/lib/portfolio";
import { firstName, useMe } from "@/lib/me";
import { parseISO, todayISO } from "@/lib/format";
import { useModuleHref, useModuleOn } from "@/lib/useModules";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { AlertsCard } from "@/components/alerts/AlertsCard";
import { MorningCard } from "@/components/overview/MorningCard";
import { WeeklyReview } from "@/components/overview/WeeklyReview";
import { PortfolioHero } from "@/components/overview/PortfolioHero";
import { StocksSummary } from "@/components/overview/StocksSummary";
import { ByBrokerCard } from "@/components/overview/ByBrokerCard";
import { NetWorth } from "@/components/finance/NetWorth";
import { Holdings } from "@/components/finance/Holdings";
import { BudgetCard } from "@/components/finance/budget/BudgetCard";
import { PageTabs } from "@/components/PageTabs";
import { PageSkeleton } from "@/components/ui";

const greeting = (hour: number) => (hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/** Overview in three tabs: Summary (where the money stands, what needs a look today, the budget and the week), Net worth, and Holdings (by broker, every fund, stocks). Projections live in Plan. */
export default function Overview() {
  const ok = useHydrated();
  const portfolio = usePortfolio();
  const unread = usePortfolioStore((state) => state.status === "error");
  const me = useMe((state) => state.me);
  const planHref = useModuleHref("plan");
  const stocksHref = useModuleHref("stocks");
  const budgetOn = useModuleOn("budget");
  const [hour, setHour] = useState(12);
  useEffect(() => setHour(new Date().getHours()), []);
  if (!ok) return <PageSkeleton />;

  const today = (
    <>
      <MorningCard />
      <AlertsCard />
      {budgetOn && <BudgetCard />}
      <WeeklyReview />
    </>
  );

  return (
    <>
      <header className="pagehead">
        <div>
          <h1>
            {greeting(hour)}
            {me?.access === "google" && firstName(me) ? `, ${firstName(me)}` : ""}
          </h1>
          <p className="sub">{parseISO(todayISO()).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
          <DataStatus />
        </div>
      </header>

      {portfolio.empty ? (
        <>
          <EmptyPortfolio />
          {/* When the data can't be read, "nothing due today" would be a guess. */}
          {!unread && today}
        </>
      ) : (
        <PageTabs
          label="Overview"
          tabs={[
            {
              key: "summary",
              label: "Summary",
              content: (
                <>
                  <PortfolioHero planHref={planHref} />
                  {today}
                </>
              ),
            },
            { key: "net-worth", label: "Net worth", content: <NetWorth /> },
            {
              key: "holdings",
              label: "Holdings",
              content: (
                <>
                  <ByBrokerCard />
                  <Holdings />
                  <StocksSummary stocksHref={stocksHref} />
                </>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
