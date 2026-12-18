"use client";

import { useSettings } from "@/lib/store";
import { inr, inrFull } from "@/lib/format";
import { SECTOR_SUGGESTIONS, UNTAGGED, sectorAllocation } from "@/lib/stockInsights";
import type { StockHolding } from "@/lib/portfolio";

/** Stocks → sector tags the person sets per stock (synced), allocation by sector and a concentration warning. */
export function SectorAllocation({ stocks }: { stocks: StockHolding[] }) {
  const sectors = useSettings((state) => state.stockSectors);
  const setSector = useSettings((state) => state.setStockSector);
  const allocation = sectorAllocation(stocks, sectors);
  const largest = allocation.rows[0]?.invested || 1;
  const choices = [...new Set([...SECTOR_SUGGESTIONS, ...Object.values(sectors)])].sort();
  return (
    <div className="split section">
      <section className="panel" aria-labelledby="sector-h">
        <div className="panel-head">
          <h2 id="sector-h">By sector</h2>
          <span className="small mute">share of money put in</span>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          {allocation.rows.map((row) => (
            <div className="hbar" key={row.sector}>
              <span className="small" style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", color: row.sector === UNTAGGED ? "var(--mute)" : undefined }}>
                {row.sector}
              </span>
              <span className="track" aria-hidden>
                <i style={{ width: `${(row.invested / largest) * 100}%`, background: row.sector === UNTAGGED ? "var(--d-invested)" : "var(--d-stocks)" }} />
              </span>
              <span className="v">
                {row.share.toFixed(0)}% <span className="mute">· {inr(row.invested)}</span>
              </span>
            </div>
          ))}
        </div>
        {allocation.warnings.length ? (
          <ul className="plain stack" style={{ gap: 8, marginTop: 12 }}>
            {allocation.warnings.map((warning) => (
              <li key={warning.text} className={`watch ${warning.level}`}>
                {warning.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="small mute" style={{ marginTop: 12 }}>
            {allocation.untagged.length === stocks.length ? "Tag your stocks to see how much sits in each sector." : `No sector is over ${allocation.limit}% of your stocks.`}
          </p>
        )}
      </section>
      <section className="panel" aria-labelledby="tags-h">
        <div className="panel-head">
          <h2 id="tags-h">Sector tags</h2>
          <span className="small mute">yours, synced across devices</span>
        </div>
        <datalist id="sector-choices">
          {choices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
        <div className="stack" style={{ gap: 8 }}>
          {[...stocks]
            .sort((left, right) => right.invested - left.invested)
            .map((stock) => (
              <label key={stock.symbol} className="sector-tag">
                <span>
                  <b>{stock.symbol}</b> <span className="small mute">{inrFull(stock.invested)}</span>
                </span>
                <input key={sectors[stock.symbol] ?? ""} list="sector-choices" defaultValue={sectors[stock.symbol] ?? ""} placeholder="Sector" aria-label={`Sector for ${stock.symbol}`} onBlur={(event) => setSector(stock.symbol, event.target.value)} />
              </label>
            ))}
        </div>
      </section>
    </div>
  );
}
