"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isOutsideApp } from "@/lib/landing";
import { usePortfolioStore } from "@/lib/portfolio";

/** Fetches the portfolio when Miradhana opens, and again when you come back to the tab after a minute away. */
export function PortfolioLoader() {
  const path = usePathname();
  const off = isOutsideApp(path);
  useEffect(() => {
    if (off) return;
    const { load, loadedAt } = usePortfolioStore.getState();
    if (!loadedAt) load();
    const onFocus = () => {
      const portfolioState = usePortfolioStore.getState();
      if (document.visibilityState === "visible" && Date.now() - portfolioState.loadedAt > 60_000) portfolioState.load({ quiet: true });
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [off]);
  return null;
}
