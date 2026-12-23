/**
 * Ask Miradhana, the parts with no database or network: figures, suggested
 * questions, reading the request, removing private strings, and the check that
 * keeps made-up numbers off the screen. Shared by the server and the page.
 * Design: docs/specs/ask-miradhana.md. Tested in scripts/test-ask-answers.ts.
 */
import { fmtDate, fmtMonth, inrFull } from "./format";
import type { ModuleKey } from "./modules";

/** How a figure's value is written: ₹, %, a count, a month (2026-11), a date, or plain text such as a fund name. */
export type FigureUnit = "rupees" | "percent" | "count" | "month" | "date" | "name";

/** One value worked out by Miradhana. An answer may only contain values that are figures. */
export interface Figure {
  id: string;
  label: string;
  value: number | string;
  unit: FigureUnit;
  /** when the value was true (ISO time or date), if it has a date */
  asOf: string | null;
  /** the page that shows it */
  href: string;
}

/** What a tool found: figures, plus a plain note such as "no data for that month". */
export interface ToolResult {
  figures: Figure[];
  note?: string;
  /** the note is the whole answer: the model isn't asked to write one */
  final?: boolean;
}

/** The engines that answer free-form questions, and `builtin`, which answers only the suggested ones. */
type AskEngine = "builtin" | "local";

/** One look-up: a tool's name and its arguments. */
export interface LookUp {
  name: string;
  input: Record<string, unknown>;
}

/** An earlier question and its answer, sent back by the page for follow-ups. `lookUps` says what to look up again, never what was found. */
export interface AskTurn {
  question: string;
  answer: string;
  lookUps: LookUp[];
}

/** Limits per question, enforced by the server. */
export const ASK_LIMITS = { bodyBytes: 16_384, question: 500, turns: 6, answer: 1000, lookUps: 8 } as const;

/** A figure's value as people read it: ₹10,45,620, 12.5%, Nov 2026. */
export function figureText(figure: Pick<Figure, "value" | "unit">): string {
  const { value, unit } = figure;
  if (unit === "rupees") return inrFull(Number(value)).replace("₹-", "−₹");
  if (unit === "percent") return `${Number(value) < 0 ? "−" : ""}${Math.abs(Number(value)).toFixed(1)}%`;
  if (unit === "count") return Number(value).toLocaleString("en-IN");
  if (unit === "month") return fmtMonth(String(value));
  if (unit === "date") return fmtDate(String(value));
  return String(value);
}

// ---------------------------------------------------------------- ready-made questions

/** What a ready-made question is about: the tabs on an empty chat. */
type SuggestionTopic = "Portfolio" | "Returns" | "SIPs" | "Spending" | "Stocks";

/** A question that needs no model: one tool, and sentences with `[[figure id]]` where the values go. */
export interface Suggestion {
  id: string;
  text: string;
  topic: SuggestionTopic;
  /** shown first, before a topic is picked */
  popular?: boolean;
  /** the module that must be on, or null for any install */
  module: ModuleKey | null;
  tool: string;
  /** the tool's arguments, when it needs any */
  input?: Record<string, string>;
  sentences: string[];
}

/** What the page needs to offer a ready-made question. */
export type OfferedSuggestion = Pick<Suggestion, "id" | "text" | "topic"> & { popular: boolean };

const portfolio = { topic: "Portfolio", module: null, tool: "get_portfolio" } as const;
const returns = { topic: "Returns", module: "insights", tool: "get_returns" } as const;
const sips = { topic: "SIPs", module: null, tool: "get_sips" } as const;
const spending = { topic: "Spending", module: "budget", tool: "get_budget_month" } as const;
const stocks = { topic: "Stocks", module: "stocks", tool: "get_stocks" } as const;

/** What one kind of fund is worth, put in and has gained. */
const kindSentences = (kind: string, words: string) => [`Your ${words} are worth [[${kind}_current]].`, `You put in [[${kind}_invested]], so the gain is [[${kind}_gain]].`];

/** Every ready-made question. A sentence whose figure is missing is left out of the answer. */
export const SUGGESTIONS: readonly Suggestion[] = [
  { ...portfolio, id: "worth", text: "What is my portfolio worth?", popular: true, sentences: ["Your portfolio is worth [[portfolio_current]].", "You put in [[portfolio_invested]], so the gain is [[portfolio_gain]] ([[portfolio_gain_percent]])."] },
  { ...portfolio, id: "net-worth", text: "What is my net worth?", popular: true, tool: "get_net_worth", sentences: ["Your net worth is [[net_worth]].", "That is [[net_worth_portfolio]] in your portfolio and [[net_worth_owned]] in other things you own, minus [[net_worth_owed]] you owe."] },
  { ...portfolio, id: "biggest-holding", text: "What is my biggest holding?", sentences: ["Your biggest holding is [[portfolio_holding_1_name]], worth [[portfolio_holding_1_current]].", "Next is [[portfolio_holding_2_name]], worth [[portfolio_holding_2_current]]."] },
  { ...portfolio, id: "equity", text: "How much do I have in equity funds?", input: { category: "Equity" }, sentences: kindSentences("equity", "equity funds") },
  { ...portfolio, id: "debt", text: "How much do I have in debt funds?", input: { category: "Debt" }, sentences: kindSentences("debt", "debt funds") },
  { ...portfolio, id: "gold", text: "How much gold do I hold?", input: { category: "Gold" }, sentences: kindSentences("gold", "gold funds and ETFs") },
  { ...portfolio, id: "loans", text: "How much do I owe on loans?", tool: "get_net_worth", sentences: ["You owe [[net_worth_owed]] on loans."] },
  { ...returns, id: "returns", text: "What return have I made?", popular: true, sentences: ["Since [[returns_since]], your holdings have gained [[returns_gain]].", "That is [[returns_xirr]] a year (XIRR)."] },
  { ...returns, id: "best-fund", text: "Which fund has done best?", popular: true, sentences: ["[[best_fund_by_return_name]] has done best, with a yearly return of [[best_fund_by_return_xirr]].", "It has gained [[best_fund_by_return_gain]] since tracking began."] },
  { ...returns, id: "weakest-fund", text: "Which fund is the weakest?", sentences: ["[[weakest_fund_by_return_name]] is the weakest, with a yearly return of [[weakest_fund_by_return_xirr]].", "It has gained [[weakest_fund_by_return_gain]] since tracking began."] },
  { ...returns, id: "largest-gain", text: "Which fund made me the most money?", sentences: ["[[best_fund_by_gain_name]] has gained the most in rupees: [[best_fund_by_gain_gain]]."] },
  { ...sips, id: "sips", text: "Which SIPs am I running?", popular: true, sentences: ["You run [[sip_count]] SIPs, [[sip_total]] a month in all.", "The largest are [[sip_1_name]] at [[sip_1_amount]] and [[sip_2_name]] at [[sip_2_amount]].", "SIPs with no instalment seen lately: [[sip_missed_count]]."] },
  { ...sips, id: "sip-total", text: "How much goes into SIPs each month?", sentences: ["[[sip_total]] goes into SIPs each month, across [[sip_count]] SIPs."] },
  { ...sips, id: "biggest-sip", text: "What is my biggest SIP?", sentences: ["Your biggest SIP is [[sip_1_amount]] a month, in [[sip_1_name]]."] },
  { ...sips, id: "missed-sips", text: "Have I missed a SIP?", module: "insights", sentences: ["SIPs with no recent instalment: [[sip_missed_count]], out of [[sip_count]] running."] },
  { ...spending, id: "budget", text: "How much have I spent this month?", popular: true, sentences: ["You have spent [[budget_spent]] in [[budget_month]].", "Your salary for the month is [[budget_salary]].", "[[budget_left]] is left after spending and savings."] },
  { ...spending, id: "budget-left", text: "What's left to spend this month?", sentences: ["[[budget_left]] is left in [[budget_month]], after [[budget_spent]] spent and [[budget_saved]] saved or invested."] },
  { ...spending, id: "budget-top", text: "What did I spend the most on this month?", sentences: ["[[budget_top_1_name]] took the most in [[budget_month]]: [[budget_top_1_amount]].", "Next is [[budget_top_2_name]], at [[budget_top_2_amount]]."] },
  { ...spending, id: "budget-last", text: "How much did I spend last month?", popular: true, input: { month: "last" }, sentences: ["You spent [[budget_spent_last_month]] in [[budget_month_last_month]].", "The largest part went on [[budget_top_1_name_last_month]]: [[budget_top_1_amount_last_month]]."] },
  { ...spending, id: "saved-last", text: "How much did I save last month?", input: { month: "last" }, sentences: ["You saved or invested [[budget_saved_last_month]] in [[budget_month_last_month]]."] },
  { ...stocks, id: "stocks", text: "How concentrated are my stocks?", popular: true, sentences: ["Your largest stock is [[stock_1_name]], [[stock_1_share]] of your stocks.", "The largest [[stocks_top_count]] make up [[stocks_top3_share]].", "Stocks are [[stocks_share_of_everything]] of your whole portfolio."] },
  { ...stocks, id: "stocks-worth", text: "What are my stocks worth?", sentences: ["Your stocks are worth [[stocks_current]].", "You put in [[stocks_invested]], so the gain is [[stocks_gain]]."] },
  { ...stocks, id: "best-stock", text: "Which stock has done best?", module: "insights", tool: "get_returns", sentences: ["[[best_stock_by_return_name]] has done best, with a yearly return of [[best_stock_by_return_xirr]].", "It has gained [[best_stock_by_return_gain]] since tracking began."] },
  { ...stocks, id: "weakest-stock", text: "Which stock has done worst?", module: "insights", tool: "get_returns", sentences: ["[[weakest_stock_by_return_name]] is the weakest, with a yearly return of [[weakest_stock_by_return_xirr]].", "It has gained [[weakest_stock_by_return_gain]] since tracking began."] },
];

/** Words in most questions, which say nothing about what is asked. */
const COMMON_WORDS = new Set("how much many what whats which the and are was did does have has had for from into with this that you can should your mine".split(" "));

/** The ready-made questions closest to what was typed, best first: every word that isn't a common one counts, by its start. */
export function matchSuggestions<Offered extends Pick<Suggestion, "text" | "topic">>(offered: readonly Offered[], typed: string, limit = 5): Offered[] {
  const words = (typed.toLowerCase().replace(/['’]/g, "").match(/[a-z]{3,}/g) ?? []).filter((word) => !COMMON_WORDS.has(word));
  const score = (suggestion: Offered) => {
    const own = `${suggestion.text} ${suggestion.topic}`.toLowerCase().match(/[a-z]{3,}/g) ?? [];
    return words.filter((word) => own.some((ownWord) => ownWord.startsWith(word) || (ownWord.length > 3 && word.startsWith(ownWord)))).length;
  };
  return offered
    .map((suggestion) => ({ suggestion, fit: score(suggestion) }))
    .filter(({ fit }) => fit > 0)
    .sort((left, right) => right.fit - left.fit)
    .slice(0, limit)
    .map(({ suggestion }) => suggestion);
}

// ---------------------------------------------------------------- reading the request

/** A checked request to POST /api/ask. */
export interface AskRequest {
  question: string;
  suggestion: Suggestion | null;
  history: AskTurn[];
}

/** The look-ups a page says an earlier answer used. Only the shape is checked here: the loop checks names and arguments before running any. */
function parseLookUps(input: unknown): LookUp[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((lookUp): lookUp is LookUp => typeof lookUp?.name === "string" && typeof lookUp?.input === "object" && lookUp.input !== null)
    .slice(0, ASK_LIMITS.lookUps)
    .map(({ name, input: argumentsGiven }) => ({ name, input: argumentsGiven }));
}

/** Reads a request body: a question or a suggestion id, and at most six earlier turns. Null when it isn't valid. */
export function parseAskRequest(body: unknown): AskRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const input = body as { question?: unknown; suggestion?: unknown; history?: unknown };
  const turns = Array.isArray(input.history) ? input.history : [];
  const history = turns
    .filter((turn): turn is { question: string; answer: string; lookUps?: unknown } => typeof turn?.question === "string" && typeof turn?.answer === "string")
    .slice(-ASK_LIMITS.turns)
    .map((turn) => ({ question: turn.question.slice(0, ASK_LIMITS.question), answer: turn.answer.slice(0, ASK_LIMITS.answer), lookUps: parseLookUps(turn.lookUps) }));
  if (typeof input.suggestion === "string") {
    const suggestion = SUGGESTIONS.find((candidate) => candidate.id === input.suggestion);
    return suggestion ? { question: suggestion.text, suggestion, history } : null;
  }
  const question = typeof input.question === "string" ? input.question.trim() : "";
  return question && question.length <= ASK_LIMITS.question ? { question, suggestion: null, history } : null;
}

/**
 * Removes PAN-shaped strings, e-mail addresses, Indian mobile numbers and
 * account-like numbers (11 digits or more). Amounts written after ₹ or Rs, or
 * before lakh or crore, are kept.
 */
export function scrubPrivate(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[removed]")
    .replace(/\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g, "[removed]")
    .replace(/((?:₹|\brs\.?|\binr)\s*)?(\+91[\s-]?)?\b(\d{10,})\b(\s*(?:lakh|lac|crore|cr)\b)?/gi, (whole, money: string | undefined, _country, digits: string, scale: string | undefined) => {
      if (money || scale) return whole;
      return digits.length > 10 || /^[6-9]/.test(digits) ? "[removed]" : whole;
    });
}

// ---------------------------------------------------------------- the figure check

/** Splits an answer into sentences. A full stop inside "Rs. 500", "1.25" or "[[id]]" doesn't end one. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/[*_`#]+(?=\S)|(?<=\S)[*`]+/g, (mark, offset: number, whole: string) => (mark.startsWith("_") && /\w/.test(whole[offset - 1] ?? "") ? mark : ""))
    .replace(/\bRs\.\s*/gi, "Rs ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/^\s*(?:[-•]|\d+[.)])\s+/, "").trim())
    .filter((sentence) => /[A-Za-z\]]/.test(sentence));
}

/** Words that state an amount without a digit. "One" is left out: it is mostly "one of". */
const NUMBER_WORDS = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|crores?|million|billion|dozen|half|quarter|doubled?|tripled?|twice|thrice)\b/i;

/** Telling someone what to buy or sell, which Ask never does. */
const ADVICE = /\b(i(?:'d| would)? (?:recommend|suggest|advise)|you (?:should|could|may want to|might want to)|consider|it(?:'s| is) (?:a )?good (?:idea|time) to)\b[^.]*\b(buy|buying|sell|selling|invest|investing|switch|switching|redeem|redeeming|exit|exiting)\b/i;

/** Small counts as words, so "the three largest" is accepted when a count figure is 3. */
const COUNT_WORDS = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** The ways a model may copy a figure: as written, a month in full, a small count as a word. */
function writtenForms(figure: Figure): string[] {
  const written = figureText(figure);
  if (figure.unit === "month") return [written, new Date(`${figure.value}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
  if (figure.unit === "count") return [written, COUNT_WORDS[Number(figure.value)] ?? ""].filter(Boolean);
  return written.length > 1 ? [written] : [];
}

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Checks one sentence and fills in its figures. `[[id]]` becomes the figure's
 * value; a value or name copied exactly as Miradhana wrote it counts as that
 * figure. Any other digit or number word, an unknown id, or advice to buy or
 * sell fails the sentence: the answer is null and it isn't shown.
 */
export function fillSentence(sentence: string, figures: readonly Figure[]): { text: string; used: string[] } | null {
  const byId = new Map(figures.map((figure) => [figure.id, figure]));
  const used: string[] = [];
  const filled: string[] = [];
  const hold = (figure: Figure) => {
    used.push(figure.id);
    filled.push(figureText(figure));
    return `\u0001${"\u0002".repeat(filled.length)}\u0001`;
  };
  let unknown = false;
  let text = sentence.replace(/\[\[?\s*([\w-]+)\s*\]?\]/g, (_whole, id: string) => {
    const figure = byId.get(id);
    if (!figure) {
      unknown = true;
      return "";
    }
    return hold(figure);
  });
  if (unknown) return null;
  // Two figures can have the same value, such as two months' spending. Those whose label fits the sentence come first.
  const copies = new Map<string, Figure[]>();
  for (const figure of closestFirst(figures, sentence)) for (const written of writtenForms(figure)) copies.set(written, [...(copies.get(written) ?? []), figure]);
  // Longest first, so "₹10,45,620" isn't taken for "₹10".
  for (const [written, same] of [...copies].sort(([left], [right]) => right.length - left.length)) {
    text = text.replace(new RegExp(`(?<![\\w.,₹−-])${escapePattern(written)}(?![\\w%]|[.,]\\d)`, "g"), () => hold(same.find((figure) => !used.includes(figure.id)) ?? same[0]));
  }
  // A "₹" or "Rs" the model put in front of a value that already has one.
  text = text.replace(/(?:₹|\bRs)\s*(?=\u0001)/gi, "");
  if (/[\d[\]₹]/.test(text) || NUMBER_WORDS.test(text) || ADVICE.test(text)) return null;
  return { text: text.replace(/\u0001(\u0002+)\u0001/g, (_whole, marks: string) => filled[marks.length - 1]), used };
}

/** Figures whose labels share words with the question come first, so a short list still holds the one asked about. */
export function closestFirst(figures: readonly Figure[], question: string): Figure[] {
  const words = new Set(question.toLowerCase().match(/[a-z]{3,}/g) ?? []);
  const score = (figure: Figure) => (figure.label.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => words.has(word)).length;
  return [...figures].sort((left, right) => score(right) - score(left));
}

// ---------------------------------------------------------------- settings

/** How free-form questions are answered on this install. `problem` says why a chosen engine is off. */
export interface AskSettings {
  engine: AskEngine;
  model: string;
  url: string;
  problem: string | null;
}

/** True for this machine, a private network, or a name with no dots (a Docker service). */
export function isPrivateAddress(address: string): boolean {
  let host: string;
  try {
    const url = new URL(address);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return false;
  }
  if (host === "::1" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [first, second] = host.split(".").map(Number);
    return first === 127 || first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31) || (first === 100 && second >= 64 && second <= 127);
  }
  return !host.includes(".") && !host.includes(":");
}

/** Reads the Ask settings from environment variables; anything unsafe or unknown falls back to suggested questions. */
export function readAskSettings(env: Record<string, string | undefined>): AskSettings {
  const wanted = env.MIRADHANA_ASK_ENGINE?.trim().toLowerCase() || "builtin";
  const model = env.MIRADHANA_ASK_MODEL?.trim() || "qwen3:8b";
  const url = (env.MIRADHANA_OLLAMA_URL?.trim() || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const off = (problem: string | null): AskSettings => ({ engine: "builtin", model, url, problem });
  if (wanted === "builtin") return off(null);
  if (wanted !== "local") return off(`MIRADHANA_ASK_ENGINE is "${wanted.slice(0, 20)}"; use builtin or local.`);
  if (!isPrivateAddress(url)) return off("MIRADHANA_OLLAMA_URL isn't this machine or a private network, so your figures would leave it.");
  if (/[:-]cloud$/i.test(model)) return off("MIRADHANA_ASK_MODEL is an Ollama cloud model, so your figures would leave this machine.");
  return { engine: "local", model, url, problem: null };
}
