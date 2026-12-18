# Miradhana research: ideas still being worked out

Ideas that need research, an experiment or a decision before they can be built.
When an idea is decided, it moves to [features.md](features.md) as a 📋 planned
row (or a pull request) and its section here becomes a short "Decided" note with
a link. Update this file in the same pull request that changes what we know.

Status: 🔍 researching · 🧪 experiment planned · ❓ needs the owner's decision ·
✔️ decided (moved to features.md)

**Contents:** [Ask Miradhana](#ask-miradhana-questions-in-plain-english) ·
[Search by meaning (RAG and vectors)](#search-by-meaning-rag-and-a-vector-database) ·
[Open questions](#open-questions)

---

## Ask Miradhana: questions in plain English

Status: 🔍 researched December 2026; the build route is ❓ (paid API or free connector).

Questions such as "how much did I spend on food in November?" or "when do I
reach ₹1 Cr?" answered from the owner's own data, with the figures used
shown under each answer.

- **No vector database or RAG for numbers.** Miradhana's data is tables (holdings,
  SIPs, budget, tax, trades). Questions about tables need exact sums and
  filters, which retrieving similar text can't give. Research on financial data
  ([FinAI, arXiv 2510.14162](https://arxiv.org/abs/2510.14162)) found that
  letting the model call well-defined functions beats both RAG and having it
  write SQL.
- **Tool calling over Miradhana's own code.** A `POST /api/ask` route behind
  `requireUser()` sends the question to the Claude API with a short list of
  read-only tools, for example `getSpending(month, category)`, `getHoldings()`,
  `getSipPlan(target, date)`, `getTaxEstimate()` and `getNetWorth()`.
  Each tool calls the existing `src/lib/<area>.ts` functions for the signed-in
  user only. No raw SQL, no service-role queries from the model, and about 6
  tool calls at most per question.
- **Answers show their working:** which tools ran and the numbers they returned.
- **Cost.** Claude Haiku 5.5 is $0.10 per million input tokens and $0.50 per
  million output tokens for prompts under 100,000 tokens
  ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)), so a
  question costs well under ₹1. The API has no free tier (the smallest top-up is
  $5), which breaks the free-tier-only rule. `ANTHROPIC_API_KEY` would live in
  Vercel's settings only, with a monthly spend cap in the Claude Console.
- **Free route.** Expose the same read-only tools as a remote MCP server
  (`/api/mcp`, with OAuth) and add Miradhana as a custom connector in the Claude
  app, so questions are asked from Claude itself on the owner's plan.
- **Privacy.** Only the figures a tool returns go to the model, never whole
  tables, and nothing is written to files.

---

## Search by meaning: RAG and a vector database

Status: 🧪 planned as a learning project, built one case at a time.

Vector search is for text the owner would look up by meaning rather than by
exact words. Numbers stay with tool calling (above). The places in Miradhana that
hold real free text, in build order:

| # | Case | What it does | Kind | Data | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Miradhana help and docs | "What does SIP needed mean?", "how is my tax worked out?" answered from `docs/*.md` and the in-app "How this is worked out" text, linking the section used | Full RAG: split into chunks, embed, retrieve, answer | No personal data | 🧪 first build |
| 2 | Category suggestions for statement lines | When no payee rule matches, suggest the category of the most similar transactions already categorised | Nearest-neighbour classification (vectors, not RAG) | Bank and card descriptions (stay in the database) | 🧪 |
| 3 | Fund search | "Low-cost Nifty 50 index fund, direct" over the full scheme list | Hybrid: keyword search for exact names, vectors for meaning | Public | 🧪 |

### Shared design

- **One table:** a new migration adds `search_chunks` (user, source, source id,
  text, content hash, keyword index, 384-number embedding) with an HNSW index for
  vectors and a GIN index for keywords. It needs `create extension if not exists
  vector`; the owner applies it in production.
- **Hybrid search** in one SQL function: keyword search and vector search run
  separately, then merge with Reciprocal Rank Fusion
  ([Supabase guide](https://supabase.com/docs/guides/ai/hybrid-search)).
- **Re-embed only when the text changes,** by comparing the content hash.
- **Embeddings without an API bill:** the open `all-MiniLM-L6-v2` model through
  transformers.js inside the Next.js route, forced onto the WebAssembly backend
  because the native ONNX bindings fail on Vercel. Text never leaves the server.
- **Demo database:** PGlite with `@electric-sql/pglite-pgvector`
  ([PGlite extensions](https://pglite.dev/extensions/)).
- **Measuring it:** `scripts/test-retrieval.ts` holds questions with the chunk
  each should find and checks the top 5 (recall@5), comparing keyword-only,
  vector-only and hybrid.
- **Answering:** retrieval becomes a `searchMiradhana(query)` tool, used through
  the free MCP connector or the paid `/api/ask` route.

---

## Open questions

| Question | Why it matters | Status |
| --- | --- | --- |
| Paid `/api/ask` or the free MCP connector for Ask Miradhana? | The API is the only paid piece; the connector needs OAuth on Miradhana | ❓ |
| Does all-MiniLM-L6-v2 fit Vercel's function size and cold start? | The model and runtime must load inside a free-tier function | 🧪 measure during case 1 |
| English-only model, or a multilingual one (e5-small) for statement lines in Indian languages? | Changes the model and the vector size | ❓ |
| Fund search: is keyword plus trigram (`pg_trgm`) already enough? | Vectors may add little for short scheme names; case 3 measures it | 🧪 |
