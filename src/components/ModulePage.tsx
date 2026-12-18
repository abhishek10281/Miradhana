"use client";

import { Suspense, type ReactNode } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { kiteAvailable, useMe } from "@/lib/me";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { KiteConnect } from "@/components/KiteConnect";
import { PageSkeleton } from "@/components/ui";

/**
 * The frame every module page shares: title, one line on what it answers,
 * where the numbers come from, the Kite banner when a Kite source is on, and
 * an empty state for modules that need holdings before they can say anything.
 */
export function ModulePage({ title, sub, needsPortfolio = false, children }: { title: string; sub: string; needsPortfolio?: boolean; children: ReactNode }) {
  const ok = useHydrated();
  const portfolio = usePortfolio();
  const me = useMe((state) => state.me);
  if (!ok) return <PageSkeleton />;
  return (
    <>
      <header className="pagehead">
        <div>
          <h1>{title}</h1>
          <p className="sub">{sub}</p>
          <DataStatus />
        </div>
      </header>
      {kiteAvailable(me) && (
        <Suspense fallback={null}>
          <KiteConnect compact />
        </Suspense>
      )}
      {needsPortfolio && portfolio.empty ? <EmptyPortfolio /> : children}
    </>
  );
}
