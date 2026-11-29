# BUILD_LOG.md — 2026-11-29 Versine clone

Running log of model usage for cost tracking. Token counts for subagents are the `subagent_tokens`
totals reported by the Agent tool; Fable's own usage is a rough estimate from the session.

| # | Model | Purpose | Tokens (reported) | Notes |
|---|---|---|---|---|
| 0 | Fable 5.1 (main agent) | Repo check, research (7 web searches, 10 fetches), SPEC.md | see end | — |
| 1 | Sonnet (alias → Claude Sonnet 5.5) | Round 1: full build + self-verification (install, build, 18 tests, smoke, REST approval flow, mock chat) | **106,612** (`subagent_tokens` reported by the Agent tool); transcript detail: 124,224 output, 209,411 cache-write, 3,313,783 cache-read, 92 uncached input across 48 API turns, 24 tool uses, 6 min | Passed all 6 acceptance checks on first try |
| 2 | Fable 5.1 (main agent) | Review: read policy/ledger/MCP/chat/README, re-ran test+smoke+build, ran both servers, curl acceptance checks 4–5, Playwright screenshots | see end | No fix round needed; 0 fix prompts sent |

## Fix rounds

None. The round-1 build passed `npm run build`, `npm test` (18/18), `npm run smoke`, pages 200, the approval REST flow
(47600 → 44600 cents) and the mock chat replies on first review.

## Fable (main agent) usage, rough

Estimated from the session: ~45 assistant turns; roughly 3.0M cache-read input tokens, ~300k cache-write input tokens,
~20k uncached input tokens, ~45k output tokens (research, SPEC.md, review, doc, architecture page, posts).

## Cost estimate (ESTIMATE — prices fetched 2026-11-29 from https://platform.claude.com/docs/en/about-claude/pricing)

Assumption: the Agent tool's "sonnet" alias resolves to the newest Sonnet on the pricing page, **Claude Sonnet 5.5**
($2.00 / MTok input, $2.50 5-min cache write, $0.10 cache read, $10.00 output). Main agent: **Claude Fable 5.1**
($10.00 input, $12.50 5-min cache write, $0.25 cache read, $50.00 output).

| Bucket | Model | Tokens | Price used | Est. cost |
|---|---|---|---|---|
| Build — output | Sonnet 5.5 | 124,224 | $10.00 / MTok | $1.24 |
| Build — cache write | Sonnet 5.5 | 209,411 | $2.50 / MTok | $0.52 |
| Build — cache read | Sonnet 5.5 | 3,313,783 | $0.10 / MTok | $0.33 |
| Build — uncached input | Sonnet 5.5 | 92 | $2.00 / MTok | $0.00 |
| **Build subtotal (Sonnet subagent)** | | | | **≈ $2.10** |
| Research/review/docs — output | Fable 5.1 | ~45,000 | $50.00 / MTok | $2.25 |
| Research/review/docs — cache write | Fable 5.1 | ~300,000 | $12.50 / MTok | $3.75 |
| Research/review/docs — cache read | Fable 5.1 | ~3,000,000 | $0.25 / MTok | $0.75 |
| Research/review/docs — uncached input | Fable 5.1 | ~20,000 | $10.00 / MTok | $0.20 |
| **Research, review, docs subtotal (Fable)** | | | | **≈ $6.95** |
| **Total** | | | | **≈ $9.05** |

If only the harness-reported `subagent_tokens` total (106,612) is priced, all at Sonnet 5.5 output rate as a ceiling,
the build bucket is ≤ $1.07; the transcript-level breakdown above is the more conservative figure and is the one used.
