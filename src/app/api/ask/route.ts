import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { ASK_LIMITS, SUGGESTIONS, parseAskRequest } from "@/lib/askAnswers";
import { answerQuestion, answerSuggestion, type AskEvent } from "@/lib/askLoop";
import { ModelUnavailable, ollamaProblem, sendToOllama } from "@/lib/askOllama";
import { askTools, indiaToday, modulesFor } from "@/lib/askTools";
import { askSettings as installAskSettings } from "@/lib/config";
import { dbConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The longest one question may take. The first one can wait for the model to load into memory. */
const TIME_LIMIT = 180_000;

/** The engine for this person: demo visitors get the ready-made answers only, so strangers never use the install's model. */
const askSettings = (user: { demo?: boolean }) => (user.demo ? { ...installAskSettings(), engine: "builtin" as const, problem: null } : installAskSettings());

/** GET /api/ask: which engine answers here, whether it is ready, and the ready-made questions for this person's modules. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const settings = askSettings(user);
  const modules = await modulesFor(user.email);
  return NextResponse.json({
    engine: settings.engine,
    model: settings.engine === "local" ? settings.model : null,
    problem: settings.engine === "local" ? await ollamaProblem(settings) : settings.problem,
    suggestions: SUGGESTIONS.filter((suggestion) => !suggestion.module || modules.includes(suggestion.module)).map(({ id, text, topic, popular = false }) => ({ id, text, topic, popular })),
  });
}

/** True when the browser says the request comes from another site. */
function fromAnotherSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

/**
 * POST /api/ask: answers `{ question }` or `{ suggestion }` (with up to six
 * earlier turns in `history`) as a stream of server-sent events: status,
 * sentence, figures, then done or error. Nothing is stored or logged.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  if (fromAnotherSite(request)) return NextResponse.json({ error: "wrong origin" }, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "send JSON" }, { status: 415 });
  const text = await request.text();
  if (Buffer.byteLength(text) > ASK_LIMITS.bodyBytes) return NextResponse.json({ error: "too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const asked = parseAskRequest(body);
  if (!asked) return NextResponse.json({ error: `ask a question of 1 to ${ASK_LIMITS.question} characters` }, { status: 400 });
  const settings = askSettings(user);
  if (!asked.suggestion && settings.engine === "builtin") return NextResponse.json({ error: "only suggested questions work here" }, { status: 403 });

  const today = indiaToday();
  const tools = askTools(user.email, await modulesFor(user.email), today);
  // Stops the model when the person leaves the page or the time is up.
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIME_LIMIT)]);
  const events = asked.suggestion ? answerSuggestion(asked.suggestion, tools) : answerQuestion(asked.question, asked.history, today, tools, sendToOllama(settings), signal);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const push = (event: AskEvent) => {
        if (!request.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        for await (const event of events) push(event);
      } catch (error) {
        push({ type: "error", code: error instanceof ModelUnavailable ? "model_unavailable" : "failed" });
      }
      if (!request.signal.aborted) controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
