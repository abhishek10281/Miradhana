"use client";

import { useState } from "react";
import type { OfferedSuggestion } from "@/lib/askAnswers";

/** An empty chat: what to ask, as topics and ready-made questions. Tapping one asks it. */
export function AskStart({ suggestions, onPick }: { suggestions: OfferedSuggestion[]; onPick: (suggestion: OfferedSuggestion) => void }) {
  const [topic, setTopic] = useState("Popular");
  const topics = ["Popular", ...new Set(suggestions.map((suggestion) => suggestion.topic))];
  const shown = suggestions.filter((suggestion) => (topic === "Popular" ? suggestion.popular : suggestion.topic === topic));
  return (
    <section className="chat-start" aria-label="Ready-made questions">
      <h2>What do you want to know about your money?</h2>
      <div className="chips chat-topics" role="group" aria-label="Topics">
        {topics.map((name) => (
          <button key={name} type="button" className={`chip${name === topic ? " on" : ""}`} aria-pressed={name === topic} onClick={() => setTopic(name)}>
            {name}
          </button>
        ))}
      </div>
      <ul className="chat-questions">
        {shown.map((suggestion) => (
          <li key={suggestion.id}>
            <button type="button" className="chat-pick" onClick={() => onPick(suggestion)}>
              {suggestion.text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
