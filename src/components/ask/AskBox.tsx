"use client";

import { useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ASK_LIMITS, matchSuggestions, type OfferedSuggestion } from "@/lib/askAnswers";

/**
 * The question box at the bottom of the chat. With a model it sends what was
 * typed. Without one it finds the ready-made question that fits, so it never
 * looks like it can answer what it can't.
 */
export function AskBox({ box, freeForm, busy, suggestions, value, onChange, onAsk, onPick, onStop }: { box: RefObject<HTMLTextAreaElement | null>; freeForm: boolean; busy: boolean; suggestions: OfferedSuggestion[]; value: string; onChange: (value: string) => void; onAsk: (question: string) => void; onPick: (suggestion: OfferedSuggestion) => void; onStop: () => void }) {
  const [active, setActive] = useState(0);
  const typed = value.trim();
  const matches = freeForm || !typed ? [] : matchSuggestions(suggestions, typed);
  const chosen = matches[Math.min(active, matches.length - 1)];
  const canSend = freeForm ? typed !== "" : chosen !== undefined;

  const send = () => {
    if (busy || !canSend) return;
    if (freeForm) onAsk(typed);
    else onPick(chosen);
    setActive(0);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    } else if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setActive((active + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
    }
  };

  return (
    <form className="chat-box" onSubmit={submit}>
      {!freeForm && typed && (
        <div className="chat-matches">
          {matches.map((suggestion) => (
            <button key={suggestion.id} type="button" className={`chat-pick${suggestion === chosen ? " on" : ""}`} disabled={busy} onClick={() => onPick(suggestion)}>
              {suggestion.text}
            </button>
          ))}
          <p className="mute small" role="status">
            {matches.length ? "Pick a question, or press Enter for the marked one." : "No ready-made question fits. To ask anything in your own words, run Miradhana with a model on your computer."}
          </p>
        </div>
      )}
      <textarea
        ref={box}
        rows={1}
        maxLength={ASK_LIMITS.question}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        aria-label="Your question"
        placeholder={freeForm ? "Ask about your money" : "Find a question"}
      />
      {busy ? (
        <button type="button" className="chat-send" aria-label="Stop" onClick={onStop}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
          </svg>
        </button>
      ) : (
        <button type="submit" className="chat-send" aria-label="Ask" disabled={!canSend}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      )}
    </form>
  );
}
