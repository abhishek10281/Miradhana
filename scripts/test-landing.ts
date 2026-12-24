/* Unit tests for the landing page's example planner and figures: src/lib/landing.ts. */
import { EXAMPLE_RATES, EXAMPLE_TARGETS, EXAMPLE_TAX, EXAMPLE_YEARS, SUN_EXPLODES_AT, SUN_GIGGLES_AT, examplePlan, isOutsideApp, landingDoors, sharePath, sunMood } from "../src/lib/landing";
import { EMPTY_TAX_INPUTS, NO_GAINS, taxUnderRegime } from "../src/lib/incomeTax";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const plan = examplePlan(10_000_000, 15, 10);
// By hand: monthly rate 1.1^(1/12) - 1 = 0.797414%; ₹1 Cr × rate / (1.1^15 - 1) = ₹25,098.
const monthlyRate = Math.pow(1.1, 1 / 12) - 1;
const byFormula = (10_000_000 * monthlyRate) / (Math.pow(1.1, 15) - 1);
ok(Math.abs(plan.monthlySip - byFormula) <= 1, `₹1 Cr in 15 years at 10% matches the annuity formula (${plan.monthlySip}, ${byFormula.toFixed(1)})`);
ok(plan.putIn === plan.monthlySip * 180 && plan.putIn < 10_000_000, "money put in is 180 SIPs, less than the goal");
ok(plan.monthlySipWithoutReturns === 55_556, "with no returns ₹1 Cr takes ₹55,556 a month for 15 years");
ok(plan.worthShare.length === 181 && plan.worthShare[0] === 0, "the curve starts from nothing and has a point a month");

const everyPlan = EXAMPLE_TARGETS.flatMap((target) => EXAMPLE_RATES.flatMap((rate) => [EXAMPLE_YEARS.min, 15, EXAMPLE_YEARS.max].map((years) => examplePlan(target, years, rate))));
ok(everyPlan.every((example) => (example.worthShare.at(-1) ?? 0) >= 1 && (example.worthShare.at(-1) ?? 0) < 1 + 2 / example.monthlySip), "every choice ends on the goal, over it by no more than rounding the SIP up to a rupee");
ok(everyPlan.every((example) => example.monthlySip > 0 && example.monthlySip < example.monthlySipWithoutReturns), "returns always lower the SIP, never to nothing");

const rising = (moods: number[]) => moods.every((mood, index) => index === 0 || mood > moods[index - 1]);
ok(rising(EXAMPLE_RATES.map((rate) => sunMood(10_000_000, 15, rate))), "the sun gets happier with every step up in return");
ok(rising(EXAMPLE_TARGETS.map((target) => sunMood(target, 15, 10))), "and with every bigger goal");
ok(sunMood(10_000_000, 15, 6) < -0.4 && sunMood(10_000_000, 15, 10) > 0 && sunMood(10_000_000, 15, 12) > 0.6, "it is angry at 6%, content at 10% and delighted at 12%");
ok(everyPlan.length > 0 && EXAMPLE_TARGETS.every((target) => EXAMPLE_RATES.every((rate) => [EXAMPLE_YEARS.min, EXAMPLE_YEARS.max].every((years) => sunMood(target, years, rate) >= -2 && sunMood(target, years, rate) <= 1))), "its mood stays between -2 and 1");
ok(EXAMPLE_TARGETS.every((target) => [EXAMPLE_YEARS.min, EXAMPLE_YEARS.max].every((years) => sunMood(target, years, 2) <= SUN_EXPLODES_AT && sunMood(target, years, 6) > SUN_EXPLODES_AT)), "2% always makes it explode, 6% never does");
ok(sunMood(10_000_000, 15, 12) >= SUN_GIGGLES_AT && sunMood(10_000_000, 15, 10) < SUN_GIGGLES_AT, "it giggles at 12%, not at 10%");
ok(sunMood(10_000_000, 15, 4) < -1 && sunMood(10_000_000, 15, 4) > SUN_EXPLODES_AT, "at 4% it is furious but still in one piece");

ok(sharePath([0, 0.5, 1], 100, 40) === "M0.0 40.0L50.0 20.0L100.0 0.0", "a path runs from the ground to the top");
ok(sharePath([1], 100, 40) === "", "one point draws nothing");
ok(isOutsideApp("/") && isOutsideApp("/signin/done") && !isOutsideApp("/signin") && !isOutsideApp("/overview") && !isOutsideApp(null), "only the landing page and the end of sign-in stand outside the app");

const doors = (...arguments_: Parameters<typeof landingDoors>) => JSON.stringify(landingDoors(...arguments_));
ok(doors("google", ["demo", "manual"]) === '{"signIn":true,"demo":true}', "with sign-in and the demo: both doors");
ok(doors("google", ["manual"]) === '{"signIn":true,"demo":false}', "with the demo off: sign in only");
ok(doors("google", ["demo", "manual"], true) === '{"signIn":false,"demo":false}', "already signed in: straight into the app");
ok(doors("open", ["demo"]) === '{"signIn":false,"demo":true}', "the public demo: the demo only");
ok(doors("open", ["demo", "manual"]) === '{"signIn":false,"demo":false}', "a private install without sign-in never calls its own data a demo");

const salaryYear = { ...EMPTY_TAX_INPUTS, grossSalary: EXAMPLE_TAX.salary, deductions: { ...EMPTY_TAX_INPUTS.deductions, section80C: EXAMPLE_TAX.section80C } };
ok(taxUnderRegime("new", salaryYear, NO_GAINS).total === EXAMPLE_TAX.newRegime, `the new regime figure is what the Tax tab works out (${taxUnderRegime("new", salaryYear, NO_GAINS).total})`);
ok(taxUnderRegime("old", salaryYear, NO_GAINS).total === EXAMPLE_TAX.oldRegime, `so is the old regime's (${taxUnderRegime("old", salaryYear, NO_GAINS).total})`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
