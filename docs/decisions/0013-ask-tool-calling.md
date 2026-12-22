# 0013. Ask Miradhana: an in-app chat that calls read-only tools

- Status: Accepted for the `builtin` and `local` engines (the owner asked for a local model, 22 December 2026); `claude` stays Proposed, because it costs money and sends figures to a provider
- Date: 2026-12-22

## Context

The owner plans a chat screen inside Miradhana for questions about his own
money. The numbers must be right, the data is private, the app must keep
running with no configuration, and hosting is otherwise free.

## Decision

- One route, `POST /api/ask`, in Next.js (decision 0007). It answers for the
  signed-in person only.
- The model never sees the database. It picks from about ten **read-only
  tools** that call the existing functions in `src/lib/`, and Miradhana's code
  does all the arithmetic. The model writes the words; every figure on screen
  is filled in by the server from a tool's result.
- **Three engines behind one interface.**
  - `builtin` answers a fixed set of suggested questions with no model, so the
    demo, CI and an unconfigured install work. It is the default.
  - `local` answers free-form questions with a model run by Ollama on the same
    machine or private network. Free, and nothing leaves.
  - `claude` would answer them on a hosted install through the Claude API, about
    $0.002 a question with `claude-haiku-5-5` by estimate and $0.016 at the
    hard limits.
- The model is a setting. The question set in the design record decides whether
  one is good enough.
- Questions and answers are not stored by Miradhana. `claude` would keep
  only daily counts and each person's agreement.

## Alternatives considered

- Custom connector in the Claude app (Miradhana as a remote MCP server): no API
  bill, but the chat isn't in Miradhana, members need their own Claude plan,
  and Miradhana would have to become an OAuth server. The tools are the same,
  so it can be added later.
- The model writes SQL: one wrong join is a confident wrong number, and it
  widens what an attack could read.
- Retrieval over embedded rows (RAG): finds similar text, can't add up a month.
- Built-in answers only: free and private, but not a chat.

## Consequences

- Free-form questions work only where Ollama runs. A phone can use them while
  it reaches that computer; the site on Vercel offers suggested questions only.
- A small local model picks the wrong tool more often than a large hosted one.
  Figures still come only from Miradhana, so the usual failure is a missing or
  off-topic answer, not a made-up amount.
- With `claude`, figures, fund names and the question would go to Anthropic.
  Each person agrees first, and two daily caps bound the cost.
- New finance features should come with a tool, or the chat won't know them.
