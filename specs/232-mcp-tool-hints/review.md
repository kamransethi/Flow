# Review: mcp-tool-hints (spec 232)

## Scope and base

- Base SHA: `3f227d5fb9f9a9f173229353e35bec414cb4698d` (`develop` after fetching `origin/develop`).
- Reviewed branch HEAD: `48d89fc` (merge of `develop` into `spec-232-mcp-tool-hints`; includes the three spec-232 commits).
- Changed files reviewed: `src/shared/toolHints.ts`, `src/shared/toolCatalog.ts`, `src/cli/mcpTypes.ts`, `src/cli/mcp.ts`, `src/cli/mcpTolaria.ts`, `src/features/llm/languageModelTools.ts`, `src/__tests__/shared/toolCatalog.test.ts`, `src/__tests__/cli/mcp.test.ts`, `src/__tests__/extension/languageModelTools.test.ts`, `docs/adr/0016-host-agent-mcp-and-ai.md`, `CHANGELOG.md`, and `specs/232-mcp-tool-hints/*`. The merge-resolution prettier fix in `harness/tests/designTokensLint.test.ts` is unrelated to spec 232. <!-- lint-docs-ignore -->

## Reviewer

- Bounded fresh `flow-review` subagent (`ses_d3f4c663fffemmPNgLZ7tAvFDu`), findings-only, no edits and no nested agents.
- Inspected the spec, plan, tasks, checklist, stdio handshake evidence, all changed source/test/doc files, the write handlers in `src/core/graph/writeTools.ts` and `src/core/graph/noteContent.ts`, and a repo-wide grep for stale parity/annotation claims; ran `node scripts/generate-lm-tools.js --check`.

## Findings and resolutions

- **Critical / High**: none.
- **Medium**: none.
- **Low** — `docs/adr/0016-host-agent-mcp-and-ai.md:63`: the corrected Jest list omits other existing `cli/*.test.ts` files; pre-existing incompleteness, not a regression. Deferred; out of scope for spec 232.
- **Low** — `src/shared/toolHints.ts:39-52`: `CREATE_ANNOTATIONS` and `SESSION_ATTACH_ANNOTATIONS` have identical values; intentional named-preset distinction per plan D3, harmless duplication. Kept for readability.

## Verification evidence and residual risk

- Verified all 42 hints (19 LM catalog + 23 MCP) against the spec mapping and handlers; `tools/list` emits canonical MCP annotation field names for all 23 tools; shared presets are dependency-free; no handler, generator, `package.json` or webview runtime change; D2 holds.
- Focused Jest: `npm test -- src/__tests__/shared/toolCatalog.test.ts src/__tests__/cli/mcp.test.ts` — 2 suites, 22 tests passed. `npm run lint:all` and `npm run build:debug` passed on the merged tree.
- Residual risks are the accepted spec judgment calls: read tools refresh index caches under the storage root while `readOnlyHint: true`; `flow_semantic_search` may download the pinned model on first use while `openWorldHint: false`; `flow_set_property` touches mtime on a same-value repeat while `idempotentHint: true`.
- Full `npm run gate` and `npm run feature:finish` are run after this review as T008.
