"use client";

import { Suspense, useEffect, useState } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { firstName, kiteAvailable, useMe } from "@/lib/me";
import { parseISO, todayISO } from "@/lib/format";
import { useModuleHref, useModuleOn } from "@/lib/useModules";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { KiteConnect } from "@/components/KiteConnect";
import { AlertsCard } from "@/components/alerts/AlertsCard";
import { MorningCard } from "@/components/overview/MorningCard";
import { WeeklyReview } from "@/components/overview/WeeklyReview";
import { PortfolioHero } from "@/components/overview/PortfolioHero";
import { StocksSummary } from "@/components/overview/StocksSummary";
import { ByBrokerCard } from "@/components/overview/ByBrokerCard";
import { NetWorth } from "@/components/finance/NetWorth";
import { Holdings } from "@/components/finance/Holdings";
import { BudgetCard } from "@/components/finance/budget/BudgetCard";
import { PageSkeleton } from "@/components/ui";

const greeting = (hour: number) => (hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/** Overview: today's card, where the money stands (projections live in Plan), net worth, the split by broker, every fund, stocks, the budget and the weekly review. */
export default function Overview() {
  const ok = useHydrated();
  const portfolio = usePortfolio();
  const me = useMe((state) => state.me);
  const planHref = useModuleHref("plan");
  const stocksHref = useModuleHref("stocks");
  const budgetOn = useModuleOn("budget");
  const [hour, setHour] = useState(12);
  useEffect(() => setHour(new Date().getHours()), []);
  if (!ok) return <PageSkeleton />;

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

      <MorningCard />

      {kiteAvailable(me) && (
        <Suspense fallback={null}>
          <KiteConnect compact />
        </Suspense>
      )}

      <AlertsCard />

      {portfolio.empty ? (
        <EmptyPortfolio />
      ) : (
        <>
          <PortfolioHero planHref={planHref} />
          <NetWorth />
          <ByBrokerCard />
          <Holdings />
          <StocksSummary stocksHref={stocksHref} />
        </>
      )}

      {budgetOn && <BudgetCard />}

      <WeeklyReview />
    </>
  );
}
