# ADR 0001: Token efficiency is an architectural requirement

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

EVA exists to help AI agents work on software. Everything it returns occupies the agent's context,
which is limited and costly, and irrelevant context can make results worse. Retrofitting economy onto
a finished design is much harder than requiring it from the start.

This record sets rules for future design. It describes no implemented feature: EVA does not yet
index, search or investigate code.

## Decision

Token efficiency is a mandatory requirement of every component that produces output for an agent.

1. Do deterministic work locally before asking a model to do it.
2. Return only context relevant to the request.
3. Keep responses compact and bounded, with more detail available on demand. Say when output was
   truncated or omitted, and how to get the rest.
4. Prefer incremental indexing, caching and reuse of evidence already collected. Reused evidence must
   be invalidated when its source changes.
5. Do not read whole files when excerpts are enough.
6. Avoid redundant tool calls.
7. **Eco** will be the default investigation mode, once investigation exists.
8. Do not add internal LLM calls, mandatory embeddings or multi-agent orchestration without a
   demonstrated benefit.
9. Measure savings by comparing equivalent tasks with and without EVA, including the quality of the
   result. Do not claim savings that were not measured.
10. Never trade away the quality of evidence to save context. If the two conflict, evidence wins.

## Consequences

- Designs and reviews must state what an output costs the agent and what bounds it.
- Output limits, truncation notices and cache invalidation need tests, like any other behavior.
- Some features will take more local work or code to return less.
- Changes to existing JSON output still follow the schema version rules in the
  [command-line reference](../CLI.md#json-contract-schema-version-1).
