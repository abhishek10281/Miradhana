"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ASK_LIMITS } from "@/lib/askAnswers";
import { askMiradhana, loadAskInfo, type AskInfo } from "@/lib/askClient";
import { AskAnswer, type AskEntry } from "./AskAnswer";

const UNAVAILABLE = "The model didn't answer. Check that Ollama is running, then ask again.";
const FAILED = "Something went wrong while answering. Your question is back in the box.";

/** An earlier answer for follow-ups, with what was looked up, so "and the month before?" has a month to start from. */
const historyAnswer = (entry: AskEntry) => `${entry.sentences.join(" ")}${entry.figures.length ? ` (Looked up: ${entry.figures.map((figure) => figure.label).join("; ")})` : ""}`.slice(0, ASK_LIMITS.answer);

/** The chat: suggested questions, the question box and the answers. It lives in memory only and is gone on reload. */
export function AskChat() {
  const [info, setInfo] = useState<AskInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [entries, setEntries] = useState<AskEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const latest = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadAskInfo().then((answer) => {
      setInfo(answer);
      setLoaded(true);
    });
    return () => running.current?.abort();
  }, []);
  useEffect(() => {
    if (entries.length) latest.current?.scrollIntoView({ block: "nearest" });
  }, [entries.length]);

  const ask = async (text: string, suggestion?: string) => {
    if (busy || !text.trim()) return;
    const id = entries.length ? entries[entries.length - 1].id + 1 : 1;
    const change = (update: (entry: AskEntry) => AskEntry) => setEntries((list) => list.map((entry) => (entry.id === id ? update(entry) : entry)));
    const history = entries.filter((entry) => entry.sentences.length && !entry.error).slice(-ASK_LIMITS.turns).map((entry) => ({ question: entry.question, answer: historyAnswer(entry) }));
    const fail = (error: string) => {
      change((entry) => ({ ...entry, status: null, error }));
      if (!suggestion) setQuestion(text);
    };
    const controller = new AbortController();
    running.current = controller;
    setEntries((list) => [...list, { id, question: text.trim(), sentences: [], figures: [], status: "Looking it up", error: null }]);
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
          else if (event.type === "error") fail(event.code === "model_unavailable" ? UNAVAILABLE : FAILED);
        },
        controller.signal,
      );
    } catch {
      if (!controller.signal.aborted) fail(FAILED);
    }
    if (running.current === controller) {
      setBusy(false);
      box.current?.focus();
    }
  };

  const clear = () => {
    running.current?.abort();
    running.current = null;
    setEntries([]);
    setBusy(false);
    box.current?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask(question);
  };
  const freeForm = info?.engine === "local" && !info.problem;

  return (
    <div className="chat">
      {entries.map((entry) => (
        <AskAnswer key={entry.id} entry={entry} />
      ))}
      <div ref={latest} />
      <section className="chat-suggestions" aria-label="Suggested questions">
        {info?.suggestions.map((suggestion) => (
          <button key={suggestion.id} type="button" className="chip" disabled={busy} onClick={() => void ask(suggestion.text, suggestion.id)}>
            {suggestion.text}
          </button>
        ))}
        {entries.length > 0 && (
          <button type="button" className="btn ghost sm" onClick={clear}>
            New chat
          </button>
        )}
      </section>
      {freeForm && (
        <form className="chat-box" onSubmit={submit}>
          <textarea ref={box} rows={2} maxLength={ASK_LIMITS.question} value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={onKeyDown} aria-label="Your question" placeholder="How much did I spend on food last month?" />
          <button type="submit" className="btn primary" disabled={busy || !question.trim()}>
            Ask
          </button>
        </form>
      )}
      {loaded && (
        <p className="mute small">
          {!info
            ? "Ask can't be reached right now. Reload the page to try again."
            : freeForm
              ? `Answered on this machine by ${info.model}. Nothing you ask leaves it or is saved. It explains your figures and doesn't give investment advice.`
              : (info.problem ?? "Pick a question above. To type your own, run a model on your computer with Ollama: the self-hosting guide shows how.")}
        </p>
      )}
    </div>
  );
}
