/* Unit tests for Ask Miradhana: src/lib/askAnswers.ts, src/lib/askLoop.ts and src/lib/askOllama.ts (against a stand-in Ollama). */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { SUGGESTIONS, closestFirst, figureText, fillSentence, isPrivateAddress, matchSuggestions, parseAskRequest, readAskSettings, scrubPrivate, splitSentences, type Figure } from "../src/lib/askAnswers";
import { answerQuestion, answerSuggestion, type AskEvent, type AskTool, type ModelMessage, type SendToModel } from "../src/lib/askLoop";
import { ModelUnavailable, ollamaProblem, sendToOllama } from "../src/lib/askOllama";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const figure = (id: string, value: number | string, unit: Figure["unit"] = "rupees"): Figure => ({ id, label: id, value, unit, asOf: null, href: "/" });
const figures = [figure("worth", 1045620), figure("small", 10), figure("gain", -300), figure("share", 12.34, "percent"), figure("month", "2026-11", "month"), figure("fund", "Nifty 50 Index Fund", "name"), figure("count", 6, "count")];
const filled = (sentence: string) => fillSentence(sentence, figures)?.text ?? null;

// --- figures and the check
ok(figureText(figures[0]) === "₹10,45,620" && figureText(figures[2]) === "−₹300" && figureText(figures[3]) === "12.3%" && figureText(figures[4]) === "Nov 2026", "figureText: rupees, minus sign, percent, month");
ok(filled("You have [[worth]].") === "You have ₹10,45,620.", "fillSentence: an id becomes its value");
ok(filled("You have [worth] now.") === "You have ₹10,45,620 now.", "fillSentence: single brackets are understood");
ok(filled("You have ₹10,45,620 in Nifty 50 Index Fund.") === "You have ₹10,45,620 in Nifty 50 Index Fund.", "fillSentence: a value and a name copied exactly are kept");
ok(filled("You have ₹10,45,621.") === null && filled("You have ₹10,45,6200.") === null && filled("About 10 lakh.") === null, "fillSentence: a changed amount fails");
ok(filled("You have [[wealth]].") === null, "fillSentence: an unknown id fails");
ok(filled("It has doubled.") === null && filled("You have fifty thousand.") === null && filled("Spent in 2026.") === null, "fillSentence: number words and stray digits fail");
ok(filled("You spent it in Nov 2026.") === "You spent it in Nov 2026.", "fillSentence: a month a tool returned is kept");
ok(filled("You should buy more [[fund]].") === null && filled("I recommend selling it.") === null, "fillSentence: advice fails");
ok(filled("I can't recommend buying or selling any investment.") !== null, "fillSentence: declining to advise is kept");
ok(filled("It is Rs [[worth]].") === "It is ₹10,45,620.", "fillSentence: a second currency sign is dropped");
ok(splitSentences("You have ₹1.25 L. You owe Rs. [[a_b]]! Good.").length === 3, "splitSentences: decimals and Rs. don't end a sentence");
ok(splitSentences("**You** have [[a_b]].\n- Next [[c_d]] line")[0] === "You have [[a_b]]." && splitSentences("- Next [[c_d]] line")[0] === "Next [[c_d]] line", "splitSentences: bold and bullets are removed, ids are kept");

ok(filled("You have ₹[[worth]] and ₹ [[small]].") === "You have ₹10,45,620 and ₹10.", "fillSentence: a second ₹ is dropped");
ok(filled("You spent it in November 2026.") === "You spent it in Nov 2026." && filled("You spent it in October 2026.") === null, "fillSentence: a month in full is kept, another month fails");
ok(filled("The six largest.") === "The 6 largest." && filled("The five largest.") === null, "fillSentence: a count in words needs a count figure");
ok(closestFirst([figure("salary", 1), { ...figure("food", 2), label: "Food in Nov 2026" }], "How much on food?")[0].id === "food", "closestFirst: the figure asked about comes first");

const sameSpend = [{ ...figure("december", 64879), label: "Spent in Dec 2026" }, { ...figure("november", 64879), label: "Spent in Nov 2026" }, figure("month_1", "2026-12", "month"), figure("month_2", "2026-11", "month")];
ok(fillSentence("₹64,879 in Dec 2026 and ₹64,879 in Nov 2026.", sameSpend)?.used.filter((id) => !id.startsWith("month")).sort().join() === "december,november" && fillSentence("₹64,879 in Nov 2026.", sameSpend)?.used.includes("november") === true, "fillSentence: equal values count as the figures the sentence is about");

// --- ready-made questions
const best = (typed: string) => matchSuggestions(SUGGESTIONS, typed)[0]?.id;
ok(new Set(SUGGESTIONS.map((suggestion) => suggestion.id)).size === SUGGESTIONS.length && SUGGESTIONS.filter((suggestion) => suggestion.popular).length === 8, "SUGGESTIONS: ids are unique and eight are shown first");
ok(best("how much gold do i have") === "gold" && best("biggest sip") === "biggest-sip" && best("loan") === "loans" && best("whats my networth, net worth?") === "net-worth" && best("weakest stock") !== undefined, "matchSuggestions: finds the question by its telling words");
ok(best("weather in Pune") === undefined && best("how much is my") === undefined && best("") === undefined, "matchSuggestions: common words and unrelated questions match nothing");

// --- private strings
ok(scrubPrivate("PAN ABCDE1234F mail you@example.com") === "PAN [removed] mail [removed]", "scrubPrivate: PAN and e-mail");
ok(scrubPrivate("call 9876543210 or +91 9876543210") === "call [removed] or [removed]" && scrubPrivate("account 123456789012") === "account [removed]", "scrubPrivate: phone and account numbers");
ok(["₹10,00,000", "10000000", "Rs 9876543210", "1000000000"].every((text) => scrubPrivate(text) === text), "scrubPrivate: amounts stay");

// --- the request
ok(parseAskRequest({ question: " hi " })?.question === "hi" && parseAskRequest({ suggestion: "worth" })?.suggestion?.id === "worth", "parseAskRequest: a question or a suggestion");
ok([null, {}, { question: "" }, { question: "x".repeat(501) }, { suggestion: "nope" }].every((body) => parseAskRequest(body) === null), "parseAskRequest: empty, too long and unknown are refused");
const manyTurns = Array.from({ length: 9 }, (_unused, index) => ({ question: `q${index}`, answer: "a".repeat(2000) }));
const parsed = parseAskRequest({ question: "next", history: [...manyTurns, { question: 5 }] });
ok(parsed?.history.length === 6 && parsed.history[0].question === "q3" && parsed.history[0].answer.length === 1000, "parseAskRequest: six earlier turns, answers cut");

const withLookUps = parseAskRequest({ question: "next", history: [{ question: "a", answer: "b", lookUps: [{ name: "get_spend", input: { month: "2026-11" }, figures: [1] }, { name: 5 }, null] }, { question: "c", answer: "d", lookUps: "x" }] });
ok(JSON.stringify(withLookUps?.history.map((turn) => turn.lookUps)) === '[[{"name":"get_spend","input":{"month":"2026-11"}}],[]]', "parseAskRequest: earlier look-ups keep only a name and arguments");

// --- settings
ok(["http://127.0.0.1:11434", "http://localhost:11434", "http://[::1]:11434", "http://192.168.1.5", "http://ollama:11434", "http://172.20.0.2", "http://studio.local"].every(isPrivateAddress), "isPrivateAddress: this machine and private networks");
ok(["https://ollama.com", "http://8.8.8.8", "http://172.32.0.1", "http://[2001:db8::1]", "file:///etc", "nonsense"].every((address) => !isPrivateAddress(address)), "isPrivateAddress: anything public is refused");
ok(readAskSettings({}).engine === "builtin" && readAskSettings({ MIRADHANA_ASK_ENGINE: "local" }).engine === "local", "readAskSettings: builtin unless local is asked for");
ok(readAskSettings({ MIRADHANA_ASK_ENGINE: "local", MIRADHANA_OLLAMA_URL: "https://ollama.com" }).problem !== null && readAskSettings({ MIRADHANA_ASK_ENGINE: "local", MIRADHANA_ASK_MODEL: "gpt-oss:120b-cloud" }).engine === "builtin" && readAskSettings({ MIRADHANA_ASK_ENGINE: "claude" }).engine === "builtin", "readAskSettings: public addresses, cloud models and unknown engines are off");

// --- the loop, with a scripted model
const asked: Record<string, string>[] = [];
const spendTool: AskTool = {
  name: "get_spend",
  description: "Spending",
  parameters: { type: "object", properties: { month: { type: "string" } } },
  check: (input) => (input.month === undefined || input.month === "2026-11" ? { month: "2026-11" } : "month must look like 2026-11."),
  status: () => "Reading the budget",
  run: async (input) => {
    asked.push(input);
    return { figures: [figure("food", 8250), { ...figure("fund", "Bad ABCDE1234F Fund", "name"), label: "ABCDE1234F" }] };
  },
};
const collect = async (events: AsyncGenerator<AskEvent>) => {
  const list: AskEvent[] = [];
  for await (const event of events) list.push(event);
  return { list, text: list.flatMap((event) => (event.type === "sentence" ? [event.text] : [])).join(" "), figures: list.flatMap((event) => (event.type === "figures" ? event.figures.map((item) => item.id) : [])) };
};
type Reply = Awaited<ReturnType<SendToModel>>;
const scripted = (replies: Reply[]) => {
  const seen: { messages: ModelMessage[]; tools: number }[] = [];
  const send: SendToModel = async (messages, tools) => {
    seen.push({ messages: messages.map((message) => ({ ...message })), tools: tools.length });
    return replies[Math.min(seen.length, replies.length) - 1];
  };
  return { seen, send };
};
const say = (content: string): Reply => ({ content, toolCalls: [] });
const call = (input: Record<string, unknown> = {}, name = "get_spend"): Reply => ({ content: "", toolCalls: [{ name, input }] });
const { signal } = new AbortController();

async function main() {
  const good = scripted([call({ month: "2026-11" }), say("You spent [[food]] on food. That is 20% of your salary.")]);
  const answer = await collect(answerQuestion("food? mail you@example.com", [{ question: "PAN ABCDE1234F", answer: "ok", lookUps: [] }], "2026-12-22", [spendTool], good.send, signal));
  ok(answer.text === "You spent ₹8,250 on food." && answer.figures.join() === "food" && answer.list.at(-1)?.type === "done", "answerQuestion: fills figures, drops a made-up number, lists only the figures used");
  const everythingSent = JSON.stringify(good.seen);
  ok(!everythingSent.includes("ABCDE1234F") && !everythingSent.includes("you@example.com"), "answerQuestion: no PAN or e-mail reaches the model, from the question, history or a fund name");

  const madeUp = await collect(answerQuestion("food?", [], "2026-12-22", [spendTool], scripted([call(), say("You spent ₹9,999.")]).send, signal));
  ok(madeUp.text === "Here is what I found." && madeUp.figures.includes("food"), "answerQuestion: only made-up sentences, so the figures are shown instead");

  asked.length = 0;
  const wrong = scripted([call({ month: "last" }), call({}, "delete_all"), say("I don't know.")]);
  await collect(answerQuestion("food?", [], "2026-12-22", [spendTool], wrong.send, signal));
  ok(asked.length === 0 && wrong.seen[1].messages.at(-1)?.content.includes("2026-11") === true && wrong.seen[2].messages.at(-1)?.content === "There is no such tool.", "answerQuestion: bad arguments and unknown tools never run, and the model is told");

  asked.length = 0;
  const endless = scripted([{ content: "", toolCalls: Array.from({ length: 6 }, () => ({ name: "get_spend", input: {} })) }]);
  const stopped = await collect(answerQuestion("food?", [], "2026-12-22", [spendTool], endless.send, signal));
  ok(asked.length === 8 && endless.seen.length === 3 && endless.seen[2].tools === 0 && stopped.list.at(-1)?.type === "done", "answerQuestion: at most 8 look-ups, then it has to answer");

  const unasked = await collect(answerQuestion("worth?", [], "2026-12-22", [spendTool], scripted([say("You have ₹5,00,000.")]).send, signal));
  ok(unasked.text.startsWith("I couldn't answer") && !unasked.figures.length, "answerQuestion: an amount with no look-up isn't shown");

  const leaning = await collect(answerQuestion("food?", [], "2026-12-22", [spendTool], scripted([call(), say("You spent 5 on food. It includes snacks. Food cost [[food]].")]).send, signal));
  ok(leaning.text === "Food cost ₹8,250.", "answerQuestion: a sentence leaning on one that was left out goes too");

  asked.length = 0;
  const followUp = scripted([say("That was [[food]], as before.")]);
  const lookUp = (month: string, name = "get_spend") => ({ name, input: { month } });
  const earlierTurn = { question: "food last month?", answer: "You spent ₹1 on food.", lookUps: [lookUp("2026-11"), lookUp("bad"), lookUp("2026-11", "delete_all")] };
  const followed = await collect(answerQuestion("and that is?", [earlierTurn], "2026-12-22", [spendTool], followUp.send, signal));
  const sent = followUp.seen[0].messages;
  ok(sent.map((message) => message.role).join() === "system,user,assistant,tool,assistant,user" && sent[2].toolCalls?.length === 1 && sent[3].content.includes("₹8,250") && asked.length === 1, "answerQuestion: a follow-up repeats the earlier look-up itself; bad ones never run");
  ok(followed.text === "That was ₹8,250, as before." && followed.figures.join() === "food", "answerQuestion: a follow-up can use an earlier answer's fresh figures");
  asked.length = 0;
  await collect(answerQuestion("more?", Array.from({ length: 6 }, () => ({ ...earlierTurn, lookUps: [lookUp("2026-11")] })), "2026-12-22", [spendTool], scripted([say("No.")]).send, signal));
  ok(asked.length === 3, "answerQuestion: at most 3 earlier look-ups are repeated");
  ok(JSON.stringify(answer.list.find((event) => event.type === "lookUps")) === '{"type":"lookUps","lookUps":[{"name":"get_spend","input":{"month":"2026-11"}}]}', "answerQuestion: says what it looked up");

  const goal = scripted([call(), say("never asked")]);
  const goalAnswer = await collect(answerQuestion("1 crore?", [], "2026-12-22", [{ ...spendTool, run: async () => ({ figures: [], note: "Open Plan.", final: true }) }], goal.send, signal));
  ok(goalAnswer.text === "Open Plan." && goal.seen.length === 1, "answerQuestion: a final note is the whole answer");

  const empty: AskTool = { ...spendTool, name: "get_portfolio", check: () => ({}), run: async () => ({ figures: [], note: "There are no holdings yet." }) };
  ok((await collect(answerSuggestion(SUGGESTIONS[0], [empty]))).text === "There are no holdings yet.", "answerSuggestion: says so when there is no data");
  const partial: AskTool = { ...empty, run: async () => ({ figures: [figure("portfolio_current", 500)] }) };
  ok((await collect(answerSuggestion(SUGGESTIONS[0], [partial]))).text === "Your portfolio is worth ₹500.", "answerSuggestion: a sentence with a missing figure is left out");

  const unrelated: AskTool = { ...empty, run: async () => ({ figures: [figure("something_else", 500)] }) };
  const nothing = await collect(answerSuggestion(SUGGESTIONS[0], [unrelated]));
  ok(nothing.text === "There is nothing recorded for that yet." && !nothing.figures.length, "answerSuggestion: unrelated figures aren't shown as an answer");
  const inputs: Record<string, unknown>[] = [];
  const listening: AskTool = { ...empty, check: (input) => { inputs.push(input); return {}; } };
  await collect(answerSuggestion(SUGGESTIONS.find((suggestion) => suggestion.id === "gold")!, [listening]));
  ok(inputs[0]?.category === "Gold", "answerSuggestion: passes the question's own arguments");

  // --- Ollama, as a stand-in server
  let received: Record<string, unknown> = {};
  let status = 200;
  const server = createServer((request, response) => {
    if (request.url === "/api/tags") return void response.end(JSON.stringify({ models: [{ name: "qwen3:8b" }] }));
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      received = JSON.parse(body);
      response.statusCode = status;
      response.end(JSON.stringify({ message: { content: "<think>hm</think>Hello", tool_calls: [{ function: { name: "get_spend", arguments: { month: "2026-11" } } }, { function: { name: "get_spend", arguments: "{bad" } }] } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const reply = await sendToOllama({ url, model: "qwen3:8b" })([{ role: "user", content: "hi" }, { role: "tool", content: "x", toolName: "get_spend" }], [spendTool], signal);
  ok(reply.content === "Hello" && reply.toolCalls[0].input.month === "2026-11" && Object.keys(reply.toolCalls[1].input).length === 0, "sendToOllama: text without thinking, tool calls with arguments, bad arguments become none");
  ok(received.think === false && received.stream === false && (received.options as { num_ctx: number }).num_ctx >= 16_000 && (received.tools as unknown[]).length === 1 && (received.messages as { tool_name?: string }[])[1].tool_name === "get_spend", "sendToOllama: thinking off, context size set, tools and tool names sent");
  status = 500;
  const failed = await sendToOllama({ url, model: "qwen3:8b" })([], [], signal).catch((error: unknown) => error);
  ok(failed instanceof ModelUnavailable, "sendToOllama: an error answer is ModelUnavailable");
  ok((await ollamaProblem({ url, model: "qwen3:8b" })) === null && (await ollamaProblem({ url, model: "qwen3:14b" }))?.includes("ollama pull qwen3:14b") === true, "ollamaProblem: ready, or says which model to download");
  await new Promise((resolve) => server.close(resolve));
  ok((await ollamaProblem({ url, model: "qwen3:8b" }))?.includes("isn't running") === true, "ollamaProblem: says when Ollama isn't running");

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
void main();
