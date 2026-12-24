"use client";

import { AppLink } from "@/components/AppLink";
import { inr } from "@/lib/format";
import { usePortfolio } from "@/lib/portfolio";

/** Which holdings a Finance card counts: mutual funds only, or funds and stocks together. */
export type DataCoverage = "funds" | "fundsAndStocks";

const LABEL: Record<DataCoverage, string> = { funds: "Mutual funds", fundsAndStocks: "Funds + stocks" };
const EXPLANATION: Record<DataCoverage, string> = {
  funds: "Counts your mutual funds only. Stocks are on the Stocks page and in Overview's totals.",
  fundsAndStocks: "Counts your mutual funds and your stocks together.",
};

/**
 * A small label beside a Finance card's heading saying which holdings the card
 * counts, so a funds-only figure isn't mistaken for Overview's funds + stocks
 * total. With `showLeftOut`, a funds-only card also says how much is in stocks
 * and isn't counted, with a link to Stocks.
 */
export function DataScope({ covers, showLeftOut = false }: { covers: DataCoverage; showLeftOut?: boolean }) {
  const portfolio = usePortfolio();
  const stocksLeftOut = covers === "funds" && showLeftOut && portfolio.stocks.length > 0 ? portfolio.stockTotals.invested : 0;
  return (
    <span className="data-scope small mute">
      <span className="pill" title={EXPLANATION[covers]}>
        {LABEL[covers]}
      </span>
      {stocksLeftOut > 0 && (
        <span>
          {inr(stocksLeftOut)} put in stocks isn&apos;t counted here · <AppLink href="/stocks">Stocks</AppLink>
        </span>
      )}
    </span>
  );
}
