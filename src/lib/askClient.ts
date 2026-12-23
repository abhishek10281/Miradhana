"use client";

import type { AskTurn, OfferedSuggestion } from "./askAnswers";
import type { AskEvent } from "./askLoop";

/** What GET /api/ask says about this install. */
export interface AskInfo {
  engine: "builtin" | "local";
  model: string | null;
  problem: string | null;
  suggestions: OfferedSuggestion[];
}

/** Loads what Ask can do on this install; null when it can't be reached. */
export async function loadAskInfo(): Promise<AskInfo | null> {
  try {
    const response = await fetch("/api/ask", { cache: "no-store" });
    return response.ok ? ((await response.json()) as AskInfo) : null;
  } catch {
    return null;
  }
}

/** Asks one question and calls `onEvent` for each part of the answer as it arrives. */
export async function askMiradhana(ask: { question: string } | { suggestion: string }, history: AskTurn[], onEvent: (event: AskEvent) => void, signal: AbortSignal): Promise<void> {
  const response = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, history }), signal });
  if (!response.ok || !response.body) throw new Error(`Ask answered ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let waiting = "";
  let ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    waiting += value;
    const parts = waiting.split("\n\n");
    waiting = parts.pop() ?? "";
    for (const part of parts) {
      if (!part.startsWith("data: ")) continue;
      const event = JSON.parse(part.slice(6)) as AskEvent;
      ended ||= event.type === "done" || event.type === "error";
      onEvent(event);
    }
  }
  if (!ended) throw new Error("The answer was cut off");
}
