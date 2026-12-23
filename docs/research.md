# Miradhana research: ideas still being worked out

Ideas that need research, an experiment or a decision before they can be built.
When an idea is decided, it moves to [features.md](features.md) as a 📋 planned
row (or a pull request) and its section here becomes a short "Decided" note with
a link. Update this file in the same pull request that changes what we know.

Status: 🔍 researching · 🧪 experiment planned · ❓ needs the owner's decision ·
✔️ decided (moved to features.md)

**Contents:** [Ask Miradhana](#ask-miradhana-questions-in-plain-english) ·
[Search by meaning (RAG and vectors)](#search-by-meaning-rag-and-a-vector-database) ·
[One MCP server for every broker](#one-mcp-server-for-every-broker) ·
[Open questions](#open-questions)

---

## Ask Miradhana: questions in plain English

Status: ✔️ designed, December 2026: [specs/ask-miradhana.md](specs/ask-miradhana.md),
with decisions [0013](decisions/0013-ask-tool-calling.md) (read-only tools
called by a model inside the app) and [0014](decisions/0014-voice-on-device.md)
(speech becomes text on the device). The model runs locally with Ollama; a
hosted one is optional and still ❓ for the owner.

Research on financial data ([FinAI, arXiv 2510.14162](https://arxiv.org/abs/2510.14162))
found that calling well-defined functions beats both RAG and having the model
write SQL, which is why numbers don't go through the vector search below.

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
  the `/api/ask` route (decision 0013).

---

## One MCP server for every broker

Status: ❓ researched, December 2026: [specs/broker-mcp-router.md](specs/broker-mcp-router.md),
decision [0016](decisions/0016-broker-mcp-router.md) (Proposed). Recommended:
Miradhana's own read-only tools over a router, not a pass-through of the
brokers' tools. Building it waits for the owner's yes on sending holdings to
an assistant's provider.

---

## Open questions

| Question | Why it matters | Status |
| --- | --- | --- |
| Also pay for a hosted model for Ask Miradhana? | The live site can't reach a local model; it is the only paid piece, and figures would go to the provider (decision 0013) | ❓ |
| May holdings go to an assistant's provider through a Miradhana MCP server? | It is what connecting an assistant means; off by default either way (decision 0016) | ❓ |
| Does INDmoney mark holdings linked from other brokers? | Without it the same shares can be counted twice | 🔍 needs a real sign-in |
| Does all-MiniLM-L6-v2 fit Vercel's function size and cold start? | The model and runtime must load inside a free-tier function | 🧪 measure during case 1 |
| English-only model, or a multilingual one (e5-small) for statement lines in Indian languages? | Changes the model and the vector size | ❓ |
| Fund search: is keyword plus trigram (`pg_trgm`) already enough? | Vectors may add little for short scheme names; case 3 measures it | 🧪 |
