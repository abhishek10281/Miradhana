"use client";

import { useState, type ReactNode } from "react";
import { inrFull } from "@/lib/format";
import { EXAMPLE_TAX } from "@/lib/landing";

/** One question the app answers, with a small made-up copy of its answer. */
interface ShowcaseQuestion {
  key: string;
  question: string;
  answer: string;
  detail: string;
  figure: ReactNode;
}

const BROKER_SPLIT = [
  { label: "Zerodha", color: "var(--b-zerodha)", worth: 720_000 },
  { label: "Groww", color: "var(--b-groww)", worth: 264_000 },
  { label: "Angel One", color: "var(--b-angelone)", worth: 182_000 },
];
const BROKER_TOTAL = BROKER_SPLIT.reduce((total, share) => total + share.worth, 0);

const SIP_MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep"];
const SIP_ROWS = [
  { fund: "Flexi cap fund", amount: 10_000, missed: -1 },
  { fund: "Index fund", amount: 8_000, missed: 3 },
  { fund: "Debt fund", amount: 5_000, missed: -1 },
];

const BUDGET = [
  { label: "Fixed bills", color: "var(--c-7)", amount: 62_000 },
  { label: "Spent", color: "var(--c-2)", amount: 23_500 },
  { label: "SIPs", color: "var(--c-3)", amount: 18_000 },
  { label: "Left", color: "var(--c-1)", amount: 16_500 },
];
const SALARY = BUDGET.reduce((total, part) => total + part.amount, 0);

const LOTS = [
  { shares: 20, held: 412 },
  { shares: 15, held: 298 },
  { shares: 10, held: 41 },
];
/** First day a share counts as long-term: the day after 12 months. */
const LONG_TERM_DAY = 366;

/** A bar split by amount, with each part named and in rupees under it. */
function SplitBar({ parts }: { parts: { label: string; color: string; amount: number }[] }) {
  return (
    <>
      <div className="land-bar" aria-hidden>
        {parts.map((part) => (
          <i key={part.label} style={{ flexGrow: part.amount, background: part.color }} />
        ))}
      </div>
      <dl className="land-split">
        {parts.map((part) => (
          <div key={part.label}>
            <dt>
              <i style={{ background: part.color }} aria-hidden />
              {part.label}
            </dt>
            <dd>{inrFull(part.amount)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const QUESTIONS: ShowcaseQuestion[] = [
  {
    key: "brokers",
    question: "What do I hold, across every broker?",
    answer: inrFull(BROKER_TOTAL),
    detail: "Funds and stocks from each broker, added up once, with a label on every holding saying where it sits.",
    figure: <SplitBar parts={BROKER_SPLIT.map((share) => ({ label: share.label, color: share.color, amount: share.worth }))} />,
  },
  {
    key: "sips",
    question: "Did I miss a SIP?",
    answer: "One, in July",
    detail: "Every fund and every month of the financial year. A gap stands out, and Overview tells you about it.",
    figure: (
      <table className="land-sips">
        <thead>
          <tr>
            <th scope="col">Fund</th>
            {SIP_MONTHS.map((month) => (
              <th key={month} scope="col">
                {month}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SIP_ROWS.map((row) => (
            <tr key={row.fund}>
              <th scope="row">
                {row.fund}
                <span>{inrFull(row.amount)}</span>
              </th>
              {SIP_MONTHS.map((month, index) => (
                <td key={month}>{index === row.missed ? <em>Missed</em> : <i aria-label="Paid" role="img" />}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    ),
  },
  {
    key: "tax",
    question: "How much income tax will I owe?",
    answer: `${inrFull(EXAMPLE_TAX.newRegime - EXAMPLE_TAX.tdsPaid)} still due`,
    detail: "Your year under both regimes, from salary slips and the gains in your own records, with the advance tax dates.",
    figure: (
      <dl className="land-regimes">
        <div className="lower">
          <dt>New regime</dt>
          <dd>{inrFull(EXAMPLE_TAX.newRegime)}</dd>
          <dd>Lower for this salary</dd>
        </div>
        <div>
          <dt>Old regime</dt>
          <dd>{inrFull(EXAMPLE_TAX.oldRegime)}</dd>
          <dd>With {inrFull(EXAMPLE_TAX.section80C)} under 80C</dd>
        </div>
        <p>
          Salary {inrFull(EXAMPLE_TAX.salary)}, TDS paid {inrFull(EXAMPLE_TAX.tdsPaid)}. Rules for FY 2026-27.
        </p>
      </dl>
    ),
  },
  {
    key: "budget",
    question: "What's left to spend this month?",
    answer: `${inrFull(BUDGET[3].amount)} of ${inrFull(SALARY)}`,
    detail: "Set your salary and bills once. Bank and card statements fill in the rest, and SIPs count as savings.",
    figure: <SplitBar parts={BUDGET} />,
  },
  {
    key: "lots",
    question: "When do my shares turn long-term?",
    answer: "15 shares, in 68 days",
    detail: "Import your tradebook to see each purchase, how long you've held it and when its tax rate changes.",
    figure: (
      <ul className="land-lots">
        {LOTS.map((lot) => (
          <li key={lot.held}>
            <span>{lot.shares} shares</span>
            <div className="land-bar" aria-hidden>
              <i style={{ width: `${Math.min(100, (lot.held / LONG_TERM_DAY) * 100)}%`, background: "var(--c-1)" }} />
            </div>
            <span>{lot.held >= LONG_TERM_DAY ? "Long-term" : `${LONG_TERM_DAY - lot.held} days to go`}</span>
          </li>
        ))}
      </ul>
    ),
  },
];

/** Questions about your own money on the left, the answer the app gives on the right. Every figure is made up and says so. */
export function QuestionShowcase() {
  const [openKey, setOpenKey] = useState(QUESTIONS[0].key);
  const open = QUESTIONS.find((item) => item.key === openKey) ?? QUESTIONS[0];
  return (
    <div className="land-ask">
      <div className="land-questions">
        {QUESTIONS.map((item) => (
          <button key={item.key} type="button" aria-pressed={item.key === open.key} aria-controls="land-answer" onClick={() => setOpenKey(item.key)}>
            {item.question}
          </button>
        ))}
      </div>
      <div className="land-reply" id="land-answer" aria-live="polite">
        <p className="land-reply-answer">{open.answer}</p>
        <p className="land-reply-detail">{open.detail}</p>
        <div className="land-reply-figure">{open.figure}</div>
        <p className="land-reply-note">Made-up figures</p>
      </div>
    </div>
  );
}
