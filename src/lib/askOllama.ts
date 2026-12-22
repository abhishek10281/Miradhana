/**
 * The local engine: a model run by Ollama on this machine or a private
 * network (`/api/chat` with tools). Nothing is sent anywhere else, and a
 * redirect is refused. Tested in scripts/test-ask-answers.ts against a stand-in server.
 */
import type { AskSettings } from "./askAnswers";
import type { SendToModel, ToolCall } from "./askLoop";

/** Room for the instructions, the tool list and results. Ollama's own default is small and cuts them off silently. */
const CONTEXT_TOKENS = 16_384;

/** Raised when Ollama doesn't answer, or answers with an error. The message never holds the question. */
export class ModelUnavailable extends Error {}

interface OllamaReply {
  message?: { content?: string; tool_calls?: { function?: { name?: string; arguments?: unknown } }[] };
}

/** The tool calls in a reply. Arguments are an object; a few models send them as JSON text. */
function toolCallsOf(reply: OllamaReply): ToolCall[] {
  return (reply.message?.tool_calls ?? []).flatMap((call) => {
    if (!call.function?.name) return [];
    let input = call.function.arguments;
    if (typeof input === "string") {
      try {
        input = JSON.parse(input);
      } catch {
        input = {};
      }
    }
    return [{ name: call.function.name, input: typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {} }];
  });
}

/** A `send` function for the tool loop that talks to the install's Ollama. */
export function sendToOllama(settings: Pick<AskSettings, "url" | "model">): SendToModel {
  return async (messages, tools, signal) => {
    let response: Response;
    try {
      response = await fetch(`${settings.url}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        cache: "no-store",
        signal,
        body: JSON.stringify({
          model: settings.model,
          stream: false,
          think: false,
          keep_alive: "15m",
          options: { num_ctx: CONTEXT_TOKENS, num_predict: 1000, temperature: 0 },
          messages: messages.map((message) => ({
            role: message.role,
            content: message.content,
            ...(message.toolCalls ? { tool_calls: message.toolCalls.map((call) => ({ function: { name: call.name, arguments: call.input } })) } : {}),
            ...(message.toolName ? { tool_name: message.toolName } : {}),
          })),
          ...(tools.length ? { tools: tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.parameters } })) } : {}),
        }),
      });
    } catch {
      throw new ModelUnavailable("Ollama didn't answer");
    }
    if (!response.ok) throw new ModelUnavailable(`Ollama answered ${response.status}`);
    const reply = (await response.json().catch(() => ({}))) as OllamaReply;
    return { content: (reply.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(), toolCalls: toolCallsOf(reply) };
  };
}

/** Whether Ollama is running and has the model: null when ready, otherwise what to do about it. */
export async function ollamaProblem(settings: Pick<AskSettings, "url" | "model">): Promise<string | null> {
  try {
    const response = await fetch(`${settings.url}/api/tags`, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(2000) });
    if (!response.ok) return "Ollama is running but answered with an error.";
    const { models = [] } = (await response.json()) as { models?: { name?: string }[] };
    const wanted = settings.model.includes(":") ? settings.model : `${settings.model}:latest`;
    return models.some((model) => model.name === wanted) ? null : `The model isn't downloaded yet. Run: ollama pull ${settings.model}`;
  } catch {
    return "Ollama isn't running on this machine. Open the Ollama app or run: ollama serve";
  }
}
