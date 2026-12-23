"use client";

import type { ReactNode } from "react";
import { useHydrated } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { DataStatus, EmptyPortfolio } from "@/components/DataStatus";
import { PageSkeleton } from "@/components/ui";

/**
 * The frame every module page shares: title, one line on what it answers,
 * where the numbers come from (and how to connect Kite when it isn't), and an
 * empty state for modules that need holdings before they can say anything.
 */
export function ModulePage({ title, sub, needsPortfolio = false, children }: { title: string; sub: string; needsPortfolio?: boolean; children: ReactNode }) {
  const ok = useHydrated();
  const portfolio = usePortfolio();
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
      {needsPortfolio && portfolio.empty ? <EmptyPortfolio /> : children}
    </>
  );
}
