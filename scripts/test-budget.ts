/* Unit tests for src/lib/budget.ts and src/lib/xlsx.ts */
import { deflateRawSync } from "node:zlib";
import {
  addMonths,
  amountFor,
  categoriseTransaction,
  cleanTransaction,
  defaultItems,
  detectSalary,
  matchPlanned,
  merchantOf,
  missingFromDatabase,
  monthTotals,
  nextSalaryChange,
  monthsToShow,
  openingBalanceFrom,
  parseStatement,
  salaryFor,
  spendingPatterns,
  starterPlan,
  summariseMonth,
  summariseSetup,
  transactionKey,
  withAmountFrom,
  withSalaryFrom,
  type BudgetData,
  type BudgetItem,
  type BudgetTransaction,
} from "../src/lib/budget";
import { dateOf, parseCsv } from "../src/lib/insights";
import { readXlsx } from "../src/lib/xlsx";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

// ---------------------------------------------------------------- months and amounts
ok(addMonths("2026-12", 1) === "2027-01" && addMonths("2026-01", -1) === "2025-12" && addMonths("2026-06", -12) === "2025-06", "addMonths across years");
const rentItem: BudgetItem = { ...defaultItems("2026-01").find((item) => item.id === "rent")!, amounts: [{ fromMonth: "2026-01", amount: 30000 }] };
const raised = { ...rentItem, amounts: withAmountFrom(rentItem.amounts, "2026-11", 32000) };
ok(amountFor(raised, "2026-10") === 30000 && amountFor(raised, "2026-11") === 32000 && amountFor(raised, "2027-03") === 32000, "amount change applies from its month onward");
ok(withAmountFrom([{ fromMonth: "2026-01", amount: 1 }, { fromMonth: "2026-12", amount: 3 }], "2026-06", 2).map((change) => change.amount).join(",") === "1,2", "a new amount drops later changes");
ok(amountFor({ ...rentItem, amounts: [] }, "2026-12") === 0, "no amount set yet is 0");
const starters = defaultItems("2026-12");
const childNames = (groupId: string) => starters.filter((item) => item.parentId === groupId).map((item) => item.name).join(",");
ok(
  starters.filter((item) => item.isGroup).map((item) => item.name).join(",") === "Home,Family,Utilities,Subscriptions,Insurance" &&
    childNames("home") === "Rent,Home loan EMI,Maintenance" &&
    childNames("family") === "Parents" &&
    childNames("utilities") === "Cook,Wi-Fi,Electricity,Gas,Water,Mobile" &&
    starters.some((item) => item.id === "card-bill" && !item.parentId) &&
    starters.every((item) => item.amounts.length === 0),
  "starter items: Home, Family, Utilities, Subscriptions and Insurance groups with granular items, the card bill on its own, no amounts",
);
ok(starters.find((item) => item.id === "home-loan")!.category === "Home loan" && starters.find((item) => item.id === "parents")!.category === "Family", "home loan EMI and parents have their own categories");

// ---------------------------------------------------------------- starter list for someone who already has items
const oldDefaults: BudgetItem[] = [
  { ...rentItem, parentId: null, position: 0 },
  { ...starters.find((item) => item.id === "utilities")!, isGroup: false, position: 1 },
  { ...starters.find((item) => item.id === "cook")!, position: 2 },
  { ...starters.find((item) => item.id === "card-bill")!, position: 5 },
  { ...rentItem, id: "own-1", name: "wifi", parentId: "utilities", position: 6 },
];
const plan = starterPlan(oldDefaults, "2026-12");
ok(!plan.add.some((item) => ["rent", "utilities", "cook", "card-bill", "wifi"].includes(item.id)), "starter list skips items they have, by id or by name (wifi = Wi-Fi)");
ok(plan.add.some((item) => item.id === "home" && item.isGroup) && plan.move.some((move) => move.id === "rent" && move.parentId === "home"), "a lone Rent moves under the new Home group");
ok(plan.markGroups.join() === "utilities" && plan.add.find((item) => item.id === "gas")!.parentId === "utilities", "their Utilities becomes a group and Gas goes under it");
ok(plan.add.every((item) => item.position > 6) && plan.add.find((item) => item.id === "parents")!.parentId === "family", "new starter items come after theirs, in their groups");
ok(starterPlan([...oldDefaults, ...plan.add], "2026-12").add.length === 0, "adding the starter list twice adds nothing");
const renamedGroup = starterPlan([{ ...starters.find((item) => item.id === "home")!, id: "my-home" }], "2026-12");
ok(renamedGroup.add.find((item) => item.id === "rent")!.parentId === "my-home", "starter items go under their own group with the same name");

// ---------------------------------------------------------------- fixed salary
const salaries = [{ fromMonth: "2026-04", amount: 180000, creditDay: 1 }];
const hiked = withSalaryFrom(salaries, { fromMonth: "2026-10", amount: 200000, creditDay: 1 });
ok(salaryFor(hiked, "2026-03") === null && salaryFor(hiked, "2026-09")!.amount === 180000 && salaryFor(hiked, "2026-10")!.amount === 200000 && salaryFor(hiked, "2027-06")!.amount === 200000, "fixed salary applies from its month until the next change; earlier months keep theirs");
const replaced = withSalaryFrom(hiked, { fromMonth: "2026-10", amount: 210000, creditDay: 2 });
ok(replaced.length === 2 && salaryFor(replaced, "2026-11")!.amount === 210000, "setting a salary in the same month replaces it");
const plannedHike = withSalaryFrom(hiked, { fromMonth: "2026-07", amount: 190000, creditDay: null });
ok(salaryFor(plannedHike, "2026-12")!.amount === 200000 && nextSalaryChange(plannedHike, "2026-08")!.fromMonth === "2026-10" && nextSalaryChange(plannedHike, "2026-12") === null, "a change set for later stays; nextSalaryChange finds it");

// ---------------------------------------------------------------- dates, merchants, categories
ok(dateOf("05/12/2026") === "2026-12-05" && dateOf("2026-11-30") === "2026-11-30" && dateOf("5 Dec 26") === "2026-12-05" && dateOf("Dec 5, 2026") === "2026-12-05" && dateOf("46000") === "2025-12-09" && dateOf("31/02/2026 x") !== undefined && dateOf("hello") === null, "dateOf: Indian formats and Excel day numbers");
ok(merchantOf("UPI/DR/412345678901/SWIGGY/YESB/swiggy@ybl/Payment") === "Swiggy", `merchantOf UPI slash format (${merchantOf("UPI/DR/412345678901/SWIGGY/YESB/swiggy@ybl/Payment")})`);
ok(merchantOf("UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000123-612345678901-Order") === "Zomato Ltd", `merchantOf UPI dash format (${merchantOf("UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000123-612345678901-Order")})`);
ok(merchantOf("NEFT CR-HDFC0000123-ACME TECHNOLOGIES PVT LTD-SALARY DEC") === "Acme Technologies Pvt Ltd", `merchantOf NEFT (${merchantOf("NEFT CR-HDFC0000123-ACME TECHNOLOGIES PVT LTD-SALARY DEC")})`);
ok(merchantOf("AMAZON PAY INDIA*1234 BANGALORE IN") === "Amazon Pay", `merchantOf card line (${merchantOf("AMAZON PAY INDIA*1234 BANGALORE IN")})`);
ok(categoriseTransaction("NEFT CR-ACME TECHNOLOGIES-SALARY DEC", "in") === "Income" && categoriseTransaction("Driver salary", "out") !== "Income", "salary is income only when money comes in");
ok(categoriseTransaction("ACH D- ZERODHA BROKING-SIP", "out") === "Investments" && categoriseTransaction("BSE STAR MF NACH", "out") === "Investments", "SIPs are investments (savings)");
ok(categoriseTransaction("CC PAYMENT XX1234", "out") === "Card bill" && categoriseTransaction("PAYMENT RECEIVED THANK YOU", "in") === "Card bill", "card bill payments");
ok(categoriseTransaction("UPI-RAMESH COOK-ramesh@okicici", "out") === "Household" && categoriseTransaction("SWIGGY ORDER", "out") === "Food" && categoriseTransaction("Current account interest", "in") !== "Rent", "household help, food, and 'current' is not rent");
ok(categoriseTransaction("UPI-SHARMA STORES", "out", [{ pattern: "sharma stores", category: "Groceries" }]) === "Groceries" && categoriseTransaction("UPI-SHARMA STORES", "out") === "Shopping", "the person's rule wins over built-in rules");
ok(categoriseTransaction("HDFC HOME LOAN EMI 1234", "out") === "Home loan" && categoriseTransaction("STAR HEALTH INSURANCE PREMIUM", "out") === "Insurance" && categoriseTransaction("NETFLIX.COM", "out") === "Subscriptions", "home loan EMI, insurance and subscriptions are recognised");
ok(missingFromDatabase('relation "public.budget_salary" does not exist', "budget_salary") && missingFromDatabase("Could not find the 'is_group' column of 'budget_items' in the schema cache", "is_group") && !missingFromDatabase("permission denied for budget_salary", "budget_salary"), "a missing table or column is told apart from other errors");
ok(categoriseTransaction("AMAZON PRIME VIDEO", "out", [{ pattern: "amazon", category: "Shopping" }, { pattern: "amazon prime", category: "Fun" }]) === "Fun", "longest matching rule wins");

// ---------------------------------------------------------------- statement parsing
const bankCsv = [
  "Account statement,,,,,,",
  "Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance",
  "01/12/26,NEFT CR-HDFC0000123-ACME TECHNOLOGIES PVT LTD-SALARY DEC,N123,01/12/26,,\"2,00,000.00\",\"2,40,000.00\"",
  "03/12/26,UPI-LANDLORD RENT-owner@okaxis-UTIB0000001-612300000001-Rent,0001,03/12/26,\"32,000.00\",,\"2,08,000.00\"",
  "05/12/26,ACH D- ZERODHA BROKING-SIP,0002,05/12/26,\"20,000.00\",,\"1,88,000.00\"",
  "05/12/26,UPI-SWIGGY-swiggy@ybl-YESB0000001-612300000002-Order,0003,05/12/26,450.00,,\"1,87,550.00\"",
  "05/12/26,UPI-SWIGGY-swiggy@ybl-YESB0000001-612300000002-Order,0003,05/12/26,450.00,,\"1,87,100.00\"",
  "xx/12/26,garbage line,,,,,",
].join("\n");
const bank = parseStatement(parseCsv(bankCsv), "bank");
ok(!bank.error && bank.transactions.length === 5 && bank.skipped === 1, `bank CSV: 5 lines read, 1 skipped (${bank.transactions.length}, ${bank.skipped})`);
const salaryLine = bank.transactions[0];
ok(salaryLine.direction === "in" && salaryLine.amount === 200000 && salaryLine.category === "Income" && salaryLine.balance === 240000 && salaryLine.date === "2026-12-01", "bank CSV: salary credit with balance");
ok(bank.transactions[2].category === "Investments" && bank.transactions[1].category === "Rent" && bank.transactions[1].direction === "out", "bank CSV: rent and SIP categorised");
ok(bank.transactions[3].key !== bank.transactions[4].key && parseStatement(parseCsv(bankCsv), "bank").transactions.map((line) => line.key).join() === bank.transactions.map((line) => line.key).join(), "identical lines get different keys; re-reading gives the same keys");
const cardCsv = 'Date,Transaction Details,Amount (in Rs.)\n02/12/2026,"AMAZON PAY INDIA*1234 BANGALORE IN","1,299.00"\n04/12/2026,PAYMENT RECEIVED THANK YOU,"25,000.00 Cr"\n06/12/2026,SWIGGY REFUND,120.00 Cr\n07/12/2026,BIGBASKET,"2,100.00"';
const card = parseStatement(parseCsv(cardCsv), "card");
ok(card.transactions.length === 4 && card.transactions[0].direction === "out" && card.transactions[1].direction === "in" && card.transactions[1].category === "Card bill" && card.transactions[2].direction === "in", "card CSV: purchases out, payment and refund in");
const signed = parseStatement(parseCsv("Txn Date,Description,Amount,Balance\n2026-12-01,SALARY ACME,200000,250000\n2026-12-02,UPI-ZEPTO,-800,249200"), "bank");
ok(signed.transactions[0].direction === "in" && signed.transactions[1].direction === "out" && signed.transactions[1].category === "Groceries", "bank CSV with one signed amount column");
ok(!!parseStatement(parseCsv("a,b\n1,2"), "bank").error, "explains a file it can't read");

// ---------------------------------------------------------------- salary, opening balance, matching
const today = new Date(2026, 11, 15); // 15 Dec 2026
ok(detectSalary(bank.transactions, "2026-12")?.amount === 200000 && detectSalary(bank.transactions, "2026-11") === null, "salary found in the statement");
ok(openingBalanceFrom(bank.transactions, "2026-12") === 40000, `opening balance = first balance before the salary (${openingBalanceFrom(bank.transactions, "2026-12")})`);

const items: BudgetItem[] = defaultItems("2026-01").map((item) => ({
  ...item,
  amounts: { rent: [{ fromMonth: "2026-01", amount: 32000 }], cook: [{ fromMonth: "2026-01", amount: 6000 }], wifi: [{ fromMonth: "2026-01", amount: 1000 }], electricity: [{ fromMonth: "2026-01", amount: 1500 }], "card-bill": [{ fromMonth: "2026-01", amount: 25000 }] }[item.id] ?? [],
}));
const line = (date: string, description: string, amount: number, extra: Partial<BudgetTransaction> = {}): BudgetTransaction => ({
  key: transactionKey(extra.account ?? "bank", date, amount, extra.direction ?? "out", description),
  account: "bank",
  date,
  description,
  merchant: merchantOf(description),
  amount,
  direction: "out",
  category: categoriseTransaction(description, extra.direction ?? "out"),
  itemId: null,
  balance: null,
  sequence: 0,
  ...extra,
});
const december = [
  ...bank.transactions,
  line("2026-12-12", "UPI-AIRTEL BROADBAND-airtel@icici", 1180),
  line("2026-12-04", "UPI-BILLDESK-CC PAYMENT XX1234", 25000),
];
const rows = matchPlanned(items, "2026-12", december, { month: "2026-12", salary: null, openingBalance: null, paidByHand: ["cook"] }, today, 200000);
const rowOf = (id: string) => rows.find((row) => row.id === id)!;
ok(rowOf("rent").status === "paid" && rowOf("rent").paidOn === "2026-12-03" && rowOf("rent").shareOfSalary === 0.16, "rent ticked off by payee word, 16% of salary");
ok(rowOf("wifi").status === "paid" && rowOf("wifi").amountDiffers && rowOf("wifi").actual === 1180, "Wi-Fi paid two days late is within grace; 18% more than planned is flagged");
ok(rowOf("cook").status === "paid" && rowOf("cook").byHand, "cook ticked off by hand (cash)");
ok(rowOf("electricity").status === "due", "electricity due on the 15th, not yet overdue on the 15th");
ok(rowOf("utilities").isGroup && rowOf("utilities").planned === 8500 && rowOf("utilities").status === "due", "Utilities group sums its sub-items and shows the worst status");
ok(rowOf("card-bill").status === "paid", "card bill matched");
const lateRows = matchPlanned(items, "2026-12", [line("2026-12-11", "UPI-LANDLORD RENT", 32000)], null, today);
ok(lateRows.find((row) => row.id === "rent")!.status === "late", "rent paid on the 11th (due the 5th) is late");
const novemberRows = matchPlanned(items, "2026-11", [], null, today);
ok(novemberRows.find((row) => row.id === "rent")!.status === "missed" && matchPlanned(items, "2027-01", [], null, today).find((row) => row.id === "rent")!.status === "upcoming", "missed in a past month, upcoming in a future one");
const overdue = matchPlanned(items, "2026-12", [], null, new Date(2026, 11, 20));
ok(overdue.find((row) => row.id === "rent")!.status === "overdue", "rent unpaid on the 20th is overdue");
const byAmount = matchPlanned([{ ...items.find((item) => item.id === "rent")!, parentId: null, payee: null }], "2026-12", [line("2026-12-02", "IMPS-MR K SHARMA", 32000, { category: "Rent" })], null, today);
ok(byAmount[0].status === "paid", "no payee words: matched on amount and category");
const tied = matchPlanned(items, "2026-12", [line("2026-12-02", "UPI-SOMEONE", 5800, { itemId: "cook" }), line("2026-12-03", "UPI-RAMESH COOK", 6000)], null, today);
ok(tied.find((row) => row.id === "cook")!.actual === 5800, "a transaction tied by hand wins");
const stopped = matchPlanned(items.map((item) => (item.id === "rent" ? { ...item, stopsMonth: "2026-11" } : item)), "2026-12", [], null, today);
ok(!stopped.some((row) => row.id === "rent"), "a stopped item no longer shows");
const emptyGroup = matchPlanned([...items, { ...items.find((item) => item.id === "home")!, id: "pets", name: "Pets" }], "2026-12", [], null, today);
ok(!emptyGroup.some((row) => row.id === "pets") && emptyGroup.find((row) => row.id === "home")!.isGroup, "an empty group shows no row; a group marked as one is a group");

// ---------------------------------------------------------------- totals and summary
const totals = monthTotals(december, "2026-12", [{ category: "Household", amount: 6000 }]);
ok(totals.saved === 20000 && totals.byCategory.Rent === 32000 && totals.byCategory["Card bill"] === 25000 && totals.byCategory.Household === 6000 && !totals.byCategory.Income, "totals: SIP saved, salary left out, card bill counts without card detail, cash paid counts");
const withCard = monthTotals([...december, ...card.transactions], "2026-12");
ok(withCard.cardDetail && !withCard.byCategory["Card bill"] && withCard.byCategory.Shopping === 1299 && withCard.byCategory.Food === 900 - 120, "with card purchases, the bill payment is moving money and refunds reduce spending");

const data: BudgetData = {
  items,
  extras: [{ id: "gift", month: "2026-12", name: "Wedding gift", category: "Shopping", amount: 5000 }],
  months: [{ month: "2026-12", salary: null, openingBalance: null, paidByHand: ["cook"] }],
  transactions: [
    ...december,
    line("2026-11-01", "SALARY ACME", 200000, { direction: "in", category: "Income" }),
    line("2026-11-05", "UPI-LANDLORD RENT", 32000),
    line("2026-11-20", "SWIGGY", 8000),
    line("2026-10-01", "SALARY ACME", 190000, { direction: "in", category: "Income" }),
    line("2026-10-05", "UPI-LANDLORD RENT", 32000),
    line("2026-10-20", "SWIGGY", 4000),
  ],
  rules: [],
  salaries: [],
};
const summary = summariseMonth(data, "2026-12", today);
ok(summary.salary?.amount === 200000 && summary.salary.source === "statement" && summary.openingBalance?.amount === 40000, "summary: salary and opening balance from the statement");
ok(summary.saved === 20000 && summary.spent === 32000 + 900 + 1180 + 25000 + 6000 && summary.left === 200000 - summary.spent - 20000, `summary: spent ${summary.spent}, saved, left`);
ok(summary.stillDue === 1500 + 5000 && summary.extrasTotal === 5000, `summary: still due = electricity + unpaid extra (${summary.stillDue})`);
ok(summary.lastMonth?.spent === 40000 && summary.lastMonth.spentShare === 0.2 && summary.threeMonthAverage?.months === 2 && summary.threeMonthAverage.spent === 38000, "summary: last month and the average of months with data");
ok(summary.byCategory.find((row) => row.category === "Food")!.average === 6000 && summary.byCategory[0].category === "Rent", "summary: categories with their usual amount, largest first");
const manual = summariseMonth({ ...data, months: [{ month: "2026-12", salary: 210000, openingBalance: 12345, paidByHand: [] }] }, "2026-12", today);
ok(manual.salary?.source === "manual" && manual.salary.amount === 210000 && manual.openingBalance?.amount === 12345, "salary and opening balance entered by hand win");
const fixedData = { ...data, salaries: [{ fromMonth: "2026-11", amount: 195000, creditDay: 1 }] };
const withFixed = summariseMonth(fixedData, "2026-12", today);
ok(withFixed.salary?.source === "fixed" && withFixed.salary.amount === 195000 && withFixed.salaryCredit?.amount === 200000 && withFixed.salary.on === "2026-12-01", "the fixed salary is the default; the statement credit is still reported");
ok(withFixed.left === 195000 - withFixed.spent - withFixed.saved && withFixed.lastMonth?.spentShare === 40000 / 195000, "left and last month's share use the fixed salary");
ok(summariseMonth({ ...fixedData, months: [{ month: "2026-12", salary: 250000, openingBalance: null, paidByHand: [] }] }, "2026-12", today).salary?.amount === 250000, "a one-month salary still wins over the fixed one");
ok(summariseMonth({ ...fixedData, transactions: [] }, "2027-02", today).left === 195000, "with a fixed salary, an empty future month still has a number left");
ok(summariseMonth(fixedData, "2026-10", today).salary?.source === "statement", "before the fixed salary starts, the statement credit is used");

// ---------------------------------------------------------------- setup: groups, subtotals, what's left after fixed costs
const setupItems: BudgetItem[] = defaultItems("2026-01").map((item) => ({
  ...item,
  amounts: { rent: [{ fromMonth: "2026-01", amount: 30000 }, { fromMonth: "2027-01", amount: 33000 }], "home-loan": [{ fromMonth: "2026-01", amount: 45000 }], parents: [{ fromMonth: "2026-01", amount: 20000 }], cook: [{ fromMonth: "2026-01", amount: 6000 }], wifi: [{ fromMonth: "2026-01", amount: 1000 }], "card-bill": [{ fromMonth: "2026-01", amount: 25000 }] }[item.id] ?? [],
}));
const setup = summariseSetup(setupItems, [{ fromMonth: "2026-01", amount: 200000, creditDay: 1 }], "2026-12");
const groupNamed = (name: string) => setup.groups.find((group) => group.name === name)!;
ok(groupNamed("Home").subtotal === 75000 && groupNamed("Family").subtotal === 20000 && groupNamed("Utilities").subtotal === 7000 && groupNamed("Utilities").lines.length === 6, "setup: group subtotals with every item listed");
ok(setup.fixedTotal === 102000 && setup.leftAfterFixed === 98000 && setup.fixedShare === 0.51, "setup: total fixed costs and salary minus fixed");
ok(groupNamed("Credit card bill").id === null && !groupNamed("Credit card bill").lines[0].counted && groupNamed("Credit card bill").subtotal === 0, "setup: the card bill is listed but not counted as a fixed cost");
ok(groupNamed("Home").lines.find((line) => line.id === "rent")!.changesLater?.amount === 33000 && setup.unset === setup.groups.flatMap((group) => group.lines).filter((line) => line.amount === 0).length, "setup: an amount change ahead is shown; items without amounts are counted");
ok(summariseSetup(setupItems, [], "2026-12").leftAfterFixed === null && summariseSetup(setupItems, [], "2026-12", 150000).leftAfterFixed === 48000, "setup: no salary, no left; a one-month salary can stand in");
ok(!summariseSetup(setupItems.map((item) => (item.id === "parents" ? { ...item, stopsMonth: "2026-11" } : item)), [], "2026-12").groups.find((group) => group.name === "Family")!.lines.length, "setup: stopped items drop out");

const patterns = spendingPatterns(data, "2026-12", today, 3);
ok(patterns.months.join() === "2026-10,2026-11,2026-12" && patterns.categories[0].category === "Rent", "patterns: months and categories");
ok(patterns.merchants.find((merchant) => merchant.merchant === "Swiggy")?.usual === 6000 && !patterns.merchants.some((merchant) => merchant.merchant.includes("Zerodha")), "patterns: merchants with their usual, SIPs left out");
ok(patterns.changes[0].category === "Card bill" && patterns.changes.some((change) => change.category === "Food" && change.change === 900 - 6000), "patterns: biggest changes against usual");
ok(patterns.categories.find((row) => row.category === "Household")?.amounts["2026-12"] === 6000, "patterns: the cook paid in cash counts, as in the summary");

// ---------------------------------------------------------------- validation
const cleaned = cleanTransaction({ account: "bank", direction: "out", date: "2026-12-05", amount: 450, description: "  UPI-SWIGGY  ", category: "Income", key: "bank-2026-12-05-abc123" }, []);
ok(cleaned?.category === "Food" && cleaned.description === "UPI-SWIGGY" && cleaned.key === "bank-2026-12-05-abc123", "cleanTransaction re-categorises on the server");
ok(cleanTransaction({ account: "bank", direction: "out", date: "05/12/2026", amount: 1, description: "x" }, []) === null && cleanTransaction({ account: "x" }, []) === null && cleanTransaction({ account: "card", direction: "in", date: "2026-12-05", amount: -5, description: "x" }, []) === null, "cleanTransaction rejects bad rows");
ok(monthsToShow(["2026-10", "2026-12", "bad"], today).join() === "2026-12,2026-10", "month picker: current month plus months with data");

// ---------------------------------------------------------------- Excel
function zip(files: Record<string, string>, compress: boolean): Uint8Array {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(content);
    const packed = compress ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(compress ? 8 : 0, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(compress ? 8 : 0, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directoryBytes, end]));
}
const sheet = `<?xml version="1.0"?><worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
<row r="2"><c r="A2" s="1"><v>46357</v></c><c r="B2" t="inlineStr"><is><t>UPI-SWIGGY &amp; CO</t></is></c><c r="C2"><v>450.5</v></c></row>
<row r="3"><c r="A3" t="str"><v>02/12/2026</v></c><c r="B3" t="s"><v>4</v></c><c r="D3"><v>200000</v></c></row>
<row r="4"><c r="A4" s="1"/></row>
</sheetData></worksheet>`;
const strings = `<sst><si><t>Date</t></si><si><t>Narration</t></si><si><t>Withdrawal</t></si><si><r><t>Deposit</t></r><r><t xml:space="preserve"> Amt</t></r></si><si><t>SALARY ACME</t></si></sst>`;
void (async () => {
  for (const compress of [false, true]) {
    const rowsRead = await readXlsx(zip({ "[Content_Types].xml": "<Types/>", "xl/sharedStrings.xml": strings, "xl/worksheets/sheet1.xml": sheet }, compress));
    ok(rowsRead.length === 3 && rowsRead[0].join("|") === "Date|Narration|Withdrawal|Deposit Amt" && rowsRead[1][1] === "UPI-SWIGGY & CO" && rowsRead[2][3] === "200000" && rowsRead[2][2] === "", `readXlsx (${compress ? "deflated" : "stored"}): shared, inline and number cells, gaps kept`);
    const parsed = parseStatement(rowsRead, "bank");
    ok(parsed.transactions.length === 2 && parsed.transactions[0].date === "2026-12-01" && parsed.transactions[0].amount === 450.5 && parsed.transactions[1].direction === "in" && parsed.transactions[1].category === "Income", "Excel rows go through the same statement parser (day numbers become dates)");
  }
  let threw = false;
  await readXlsx(new Uint8Array([1, 2, 3])).catch(() => (threw = true));
  ok(threw, "readXlsx explains a file that isn't .xlsx");
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
