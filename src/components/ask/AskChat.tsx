"use client";

import { useEffect, useRef, useState } from "react";
import { ASK_LIMITS, type OfferedSuggestion } from "@/lib/askAnswers";
import { askMiradhana, loadAskInfo, type AskInfo } from "@/lib/askClient";
import { AskAnswer, type AskEntry } from "./AskAnswer";
import { AskBox } from "./AskBox";
import { AskStart } from "./AskStart";

const UNAVAILABLE = "The model didn't answer. Check that Ollama is running, then ask again.";
const FAILED = "Something went wrong while answering. Your question is back in the box.";

/** Ready-made questions offered above the box once a chat has started. */
const NEXT_COUNT = 4;

/** Questions not asked yet, the last one's topic first. */
function nextQuestions(suggestions: readonly OfferedSuggestion[], entries: readonly AskEntry[]): OfferedSuggestion[] {
  const asked = new Set(entries.map((entry) => entry.suggestion));
  const last = suggestions.find((suggestion) => suggestion.id === entries.at(-1)?.suggestion);
  const rank = (suggestion: OfferedSuggestion) => (suggestion.topic === last?.topic ? 0 : suggestion.popular ? 1 : 2);
  return suggestions
    .filter((suggestion) => !asked.has(suggestion.id))
    .sort((left, right) => rank(left) - rank(right))
    .slice(0, NEXT_COUNT);
}

/** The full-screen chat: ready-made questions, the answers and the question box. It lives in memory only and is gone on reload. */
export function AskChat() {
  const [info, setInfo] = useState<AskInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [entries, setEntries] = useState<AskEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadAskInfo().then((answer) => {
      setInfo(answer);
      setLoaded(true);
    });
    // On a phone, focus would open the keyboard over the questions.
    if (window.matchMedia("(pointer: fine)").matches) box.current?.focus();
    return () => running.current?.abort();
  }, []);
  // Keeps the newest answer in view while it arrives.
  useEffect(() => {
    if (entries.length) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [entries]);

  const ask = async (text: string, suggestion?: string) => {
    if (busy || !text.trim()) return;
    const id = entries.length ? entries[entries.length - 1].id + 1 : 1;
    const change = (update: (entry: AskEntry) => AskEntry) => setEntries((list) => list.map((entry) => (entry.id === id ? update(entry) : entry)));
    const history = entries.filter((entry) => entry.sentences.length && !entry.error).slice(-ASK_LIMITS.turns).map((entry) => ({ question: entry.question, answer: entry.sentences.join(" ").slice(0, ASK_LIMITS.answer), lookUps: entry.lookUps }));
    const fail = (error: string) => {
      change((entry) => ({ ...entry, status: null, error }));
      if (!suggestion) setQuestion(text);
    };
    const controller = new AbortController();
    running.current = controller;
    setEntries((list) => [...list, { id, suggestion: suggestion ?? null, question: text.trim(), sentences: [], figures: [], lookUps: [], status: "Looking it up", error: null }]);
    setQuestion("");
    setBusy(true);
    try {
      await askMiradhana(
        suggestion ? { suggestion } : { question: text.trim() },
        history,
        (event) => {
          if (event.type === "status") change((entry) => ({ ...entry, status: event.text }));
          else if (event.type === "sentence") change((entry) => ({ ...entry, status: null, sentences: [...entry.sentences, event.text] }));
          else if (event.type === "figures") change((entry) => ({ ...entry, figures: event.figures }));
          else if (event.type === "lookUps") change((entry) => ({ ...entry, lookUps: event.lookUps }));
          else if (event.type === "error") fail(event.code === "model_unavailable" ? UNAVAILABLE : FAILED);
        },
        controller.signal,
      );
    } catch {
      if (controller.signal.aborted) change((entry) => ({ ...entry, status: null, error: "Stopped." }));
      else fail(FAILED);
    }
    if (running.current === controller) {
      setBusy(false);
      if (window.matchMedia("(pointer: fine)").matches) box.current?.focus();
    }
  };

  const clear = () => {
    running.current?.abort();
    running.current = null;
    setEntries([]);
    setBusy(false);
    box.current?.focus();
  };
  const pick = (suggestion: OfferedSuggestion) => void ask(suggestion.text, suggestion.id);
  const freeForm = info?.engine === "local" && !info.problem;
  const suggestions = info?.suggestions ?? [];

  return (
    <div className="chat">
      <header className="chat-head">
        <h1>Ask</h1>
        {entries.length > 0 && (
          <button type="button" className="btn ghost sm" onClick={clear}>
            New chat
          </button>
        )}
      </header>
      <div className="chat-scroll" ref={scroller}>
        <div className={`chat-column${entries.length ? "" : " starting"}`}>
          {entries.map((entry) => (
            <AskAnswer key={entry.id} entry={entry} />
          ))}
          {!entries.length && suggestions.length > 0 && <AskStart suggestions={suggestions} onPick={pick} />}
          {loaded && !info && <p className="mute">Ask can&apos;t be reached right now. Reload the page to try again.</p>}
        </div>
      </div>
      <footer className="chat-foot">
        {entries.length > 0 && !busy && (
          <div className="chips" role="group" aria-label="More questions">
            {nextQuestions(suggestions, entries).map((suggestion) => (
              <button key={suggestion.id} type="button" className="chip" onClick={() => pick(suggestion)}>
                {suggestion.text}
              </button>
            ))}
          </div>
        )}
        <AskBox box={box} freeForm={freeForm} busy={busy} suggestions={suggestions} value={question} onChange={setQuestion} onAsk={(text) => void ask(text)} onPick={pick} onStop={() => running.current?.abort()} />
        {info && <p className="mute chat-note">{freeForm ? `Answered on this machine by ${info.model}. Not saved, not advice.` : (info.problem ?? "From your own data. Not saved, not advice.")}</p>}
      </footer>
    </div>
  );
}
