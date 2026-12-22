/* Unit tests for src/lib/snapshotChanges.ts and src/lib/kiteSync.ts */
import { indiaDay, ordersToSave, snapshotChanges, type ComparableHolding, type SavedPortfolio } from "../src/lib/snapshotChanges";
import { parseIngest } from "../src/lib/kiteSync";
import type { MfOrder } from "../src/lib/sipHistory";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const fund = (id: string, units: number, invested: number, current: number): ComparableHolding => ({ kind: "mf", id, units, invested, current });
const saved: SavedPortfolio = {
  takenAt: "2026-12-15T04:00:00Z", // 09:30 IST on 15 Dec
  holdings: [fund("INF1", 100, 10000, 12000), { kind: "stock", id: "TITAN", units: 2, invested: 6000, current: 6400 }],
  sips: [{ fundId: "INF1", amount: 5000, status: "active", stepUp: false }],
};
const sameDay = new Date("2026-12-15T10:00:00Z"); // 15:30 IST, same day
const nextDay = new Date("2026-12-16T04:00:00Z");
const unchanged = saved.holdings.map((holding) => ({ ...holding }));

ok(snapshotChanges(null, unchanged, null, sameDay).join() === "first snapshot", "no saved snapshot: save");
ok(snapshotChanges(saved, unchanged, null, sameDay).length === 0, "nothing changed: no write");
ok(snapshotChanges(saved, unchanged.map((holding) => ({ ...holding, current: holding.current * 1.02 })), null, sameDay).length === 0, "value moved, same day: no write");
ok(snapshotChanges(saved, unchanged.map((holding) => ({ ...holding, current: holding.current * 1.02 })), null, nextDay).join() === "value moved (first change today)", "value moved on a new day: one write");
ok(snapshotChanges(saved, unchanged, null, nextDay).length === 0, "new day but value identical: no write");
ok(snapshotChanges(saved, [fund("INF1", 110, 11000, 13200), unchanged[1]], null, sameDay).join() === "units changed for INF1", "SIP instalment (units and invested up): write");
ok(snapshotChanges(saved, [fund("INF1", 100.0004, 10000, 12000), unchanged[1]], null, sameDay).length === 0, "unit rounding noise: no write");
ok(snapshotChanges(saved, [unchanged[0]], null, sameDay).join() === "holding gone TITAN", "sold a stock: write");
ok(snapshotChanges(saved, [...unchanged, fund("INF2", 1, 100, 100)], null, sameDay).join() === "new holding INF2", "new fund: write");
ok(snapshotChanges(saved, unchanged, [{ fundId: "INF1", amount: 5000, status: "active", stepUp: false }], sameDay).length === 0, "same SIPs: no write");
ok(snapshotChanges(saved, unchanged, [{ fundId: "INF1", amount: 7000, status: "active", stepUp: false }], sameDay).join() === "SIP changed INF1", "SIP amount changed: write");
ok(snapshotChanges(saved, unchanged, [{ fundId: "INF1", amount: 5000, status: "paused", stepUp: false }], sameDay).join() === "SIP changed INF1", "SIP paused: write");
ok(snapshotChanges(saved, unchanged, [], sameDay).join() === "SIP gone INF1", "SIP cancelled: write");
const atTwo = [{ ...unchanged[0], broker: "zerodha" }, { ...unchanged[0], broker: "groww", units: 10, invested: 1000, current: 1200 }];
const savedAtTwo = { ...saved, holdings: atTwo };
ok(snapshotChanges(savedAtTwo, atTwo.map((holding) => ({ ...holding })), null, sameDay).length === 0, "same fund at two brokers, nothing changed: no write");
ok(snapshotChanges(savedAtTwo, [atTwo[0]], null, sameDay).join() === "holding gone INF1", "the fund sold at one of two brokers: write");
ok(snapshotChanges(savedAtTwo, [atTwo[0], { ...atTwo[1], broker: "angelone" }], null, sameDay).join() === "new holding INF1,holding gone INF1", "moved from one broker to another: write");
ok(indiaDay("2026-12-15T19:00:00Z") === "2026-12-16", "indiaDay: after 18:30 UTC is the next day in India");

const order = (key: string, status: string, amount: number): MfOrder => ({ order_key: key, source: "kite", fund_id: "INF1", fund: "Fund", transaction_type: "BUY", is_sip: true, status, amount, units: amount / 100, nav: 100, traded_on: "2026-12-10" });
const savedOrders = [{ order_key: "A", status: "COMPLETE", amount: 5000, units: 50, nav: 100 }, { order_key: "B", status: "OPEN", amount: 3000, units: null, nav: null }];
const toSave = ordersToSave([order("A", "COMPLETE", 5000), { ...order("B", "COMPLETE", 3000) }, order("C", "COMPLETE", 2000)], savedOrders);
ok(toSave.map((entry) => entry.order_key).join() === "B,C", `ordersToSave: only changed and new (${toSave.map((entry) => entry.order_key).join()})`);
ok(ordersToSave([order("A", "COMPLETE", 5000)], savedOrders).length === 0, "ordersToSave: identical order not written");

const good = parseIngest({ fundHoldings: [{ tradingsymbol: "INF1", fund: "Flexi Cap", folio: "123", quantity: 10, average_price: 50, last_price: 55 }], stockHoldings: [{ tradingsymbol: "TITAN", exchange: "NSE", isin: "INE280A01028", quantity: 2, average_price: 3000, last_price: 3200, day_change_percentage: 0.4 }] });
ok(good.error === undefined && good.fundHoldings.length === 1 && good.stockHoldings[0].tradingsymbol === "TITAN", "parseIngest: Kite-shaped holdings accepted");
ok(parseIngest({ fundHoldings: [] }).error !== undefined, "parseIngest: both lists required");
ok(parseIngest({ fundHoldings: [{ tradingsymbol: "X", fund: "Y", quantity: -1, average_price: 1, last_price: 1 }], stockHoldings: [] }).error !== undefined, "parseIngest: negative quantity refused");
ok(parseIngest("nope").error !== undefined, "parseIngest: not an object refused");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
