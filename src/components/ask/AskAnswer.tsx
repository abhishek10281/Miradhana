"use client";

import { AppLink } from "@/components/AppLink";
import { figureText, type Figure, type LookUp } from "@/lib/askAnswers";
import { fmtDate } from "@/lib/format";

/** One question in the chat with its answer so far. */
export interface AskEntry {
  id: number;
  /** the ready-made question it was, if it was one */
  suggestion: string | null;
  question: string;
  sentences: string[];
  figures: Figure[];
  /** what was looked up, sent back with a follow-up so it can be looked up again */
  lookUps: LookUp[];
  /** what is being looked up, while waiting */
  status: string | null;
  /** what went wrong, in words */
  error: string | null;
}

/** One turn of the chat: the question in a bubble, its answer in plain text, and the figures behind it with their date and page, folded away. */
export function AskAnswer({ entry }: { entry: AskEntry }) {
  return (
    <article className="chat-entry">
      <h2 className="chat-question">{entry.question}</h2>
      <div aria-live="polite">
        {entry.sentences.length > 0 && <p className="chat-text">{entry.sentences.join(" ")}</p>}
        {entry.status && <p className="mute small">{entry.status}…</p>}
        {entry.error && <p className="field-error">{entry.error}</p>}
      </div>
      {entry.figures.length > 0 && (
        <details className="chat-used">
          <summary>Figures used ({entry.figures.length})</summary>
          <ul className="chat-figures">
            {entry.figures.map((figure) => (
              <li key={figure.id}>
                <AppLink href={figure.href}>{figure.label}</AppLink>
                <span className="num">{figureText(figure)}</span>
                {figure.asOf && <span className="cell-sub">as of {fmtDate(figure.asOf)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
