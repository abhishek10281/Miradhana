/**
 * The landing page (/): which screens stand outside the app, what its buttons
 * open, and the worked example in its planner. The example
 * uses the same goal simulator as Plan, so the page never shows a figure the
 * app would work out differently. Pure; tested in scripts/test-landing.ts.
 */
import { demoOnly } from "./brokers";
import { BROKER_SIGN_IN_DONE_PATH } from "./brokerSignIn";
import type { AccessMode } from "./config";
import type { DataSourceKey } from "./dataSources";
import { simulateGoal, type GoalInputs } from "./goalSimulator";
import { SIGN_IN_DONE_PATH } from "./signIn";

/** Address of the landing page. */
export const LANDING_PATH = "/";

/** Screens without the menu, the ask box or anyone's data: the landing page and the pages that end a sign-in. */
export const isOutsideApp = (pathname: string | null) => pathname === LANDING_PATH || pathname === SIGN_IN_DONE_PATH || pathname === BROKER_SIGN_IN_DONE_PATH;

/** What the landing page's buttons can open, which depends on how the install is set up. */
export interface LandingDoors {
  /** Google sign-in is on */
  signIn: boolean;
  /** the demo can be opened on its own at /demo */
  demo: boolean;
}

/** The ways in from the landing page. Someone already signed in, and a private install without sign-in, have neither: there the button opens the app itself, whose data may be real. */
export const landingDoors = (access: AccessMode, sources: readonly DataSourceKey[], signedIn = false): LandingDoors => ({
  signIn: access === "google" && !signedIn,
  demo: access === "google" ? !signedIn && sources.includes("demo") : demoOnly(sources),
});

/** Goals the example planner offers, in rupees. */
export const EXAMPLE_TARGETS: readonly number[] = [2_500_000, 5_000_000, 10_000_000, 20_000_000];

/** Yearly returns (%) a visitor can assume in the example planner. */
export const EXAMPLE_RATES: readonly number[] = [2, 4, 6, 8, 10, 12];

/** Shortest and longest time to the goal the example planner takes, in years. */
export const EXAMPLE_YEARS = { min: 3, max: 30 } as const;

/** The example planner's answer. */
export interface ExamplePlan {
  /** SIP needed each month at the assumed return */
  monthlySip: number;
  /** SIP needed each month if the money earned nothing */
  monthlySipWithoutReturns: number;
  /** money put in by the end */
  putIn: number;
  /** worth at the end of each month as a share of the goal (0 to about 1), starting from 0 */
  worthShare: number[];
}

/** What it takes to reach `target` in `years`, starting from nothing, with a flat SIP and one yearly return. */
export function examplePlan(target: number, years: number, ratePercent: number): ExamplePlan {
  const inputs: GoalInputs = {
    target,
    targetMonth: years * 12,
    startByCategory: { Equity: 0, Debt: 0, Gold: 0 },
    investedSoFar: 0,
    sipShareByCategory: { Equity: 1, Debt: 0, Gold: 0 },
    returns: { Equity: ratePercent, Debt: ratePercent, Gold: ratePercent },
    compounding: "monthly",
    existingSip: 0,
    stepUp: 0,
    sipStartMonth: 1,
    lumpSum: 0,
  };
  const goal = simulateGoal(inputs);
  return {
    monthlySip: goal.requiredSip,
    monthlySipWithoutReturns: Math.ceil(target / inputs.targetMonth),
    putIn: goal.principal,
    worthShare: [0, ...goal.schedule.map((month) => month.worth / target)],
  };
}

/** Where `value` sits between `low` and `high`, from -1 to 1. */
const position = (value: number, low: number, high: number) => ((value - low) / (high - low)) * 2 - 1;

/** At this mood or below, the sun loses its temper altogether and explodes. */
export const SUN_EXPLODES_AT = -1.7;

/** At this mood or above, the sun can't stop giggling. */
export const SUN_GIGGLES_AT = 0.7;

/**
 * How the sun in the example planner looks: 1 is delighted, -1 angry, and on
 * down to -2, where it has exploded. Mostly the return the visitor assumes,
 * with every point under 6% counting double, nudged by the size of the goal
 * and the years they give it. It reacts to the choices only: it isn't a rating
 * of a plan.
 */
export function sunMood(target: number, years: number, ratePercent: number): number {
  const rate = position(ratePercent, 6, 12);
  const temper = rate < -1 ? -1 + (rate + 1) * 2 : rate;
  const goal = position(Math.log(target), Math.log(EXAMPLE_TARGETS[0]), Math.log(EXAMPLE_TARGETS[EXAMPLE_TARGETS.length - 1]));
  const time = position(years, EXAMPLE_YEARS.min, EXAMPLE_YEARS.max);
  return Math.max(-2, Math.min(1, temper * 0.65 + goal * 0.25 + time * 0.2));
}

/** An SVG path through `shares` (0 at the bottom, 1 at the top), evenly spaced across a `width` × `height` box. */
export function sharePath(shares: number[], width: number, height: number): string {
  if (shares.length < 2) return "";
  return shares.map((share, index) => `${index ? "L" : "M"}${((index / (shares.length - 1)) * width).toFixed(1)} ${(height - Math.min(1, share) * height).toFixed(1)}`).join("");
}

/** Made-up salary year behind the tax answer on the landing page, FY 2026-27. The test checks it against the Tax tab's own rules. */
export const EXAMPLE_TAX = { salary: 1_800_000, section80C: 150_000, newRegime: 150_800, oldRegime: 304_200, tdsPaid: 130_000 } as const;
