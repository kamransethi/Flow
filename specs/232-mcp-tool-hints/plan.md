# Implementation Plan: mcp-tool-hints

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-28
**Status**: Approved (overnight brief 2026-12-29) — T002-T008 implemented, reviewed, gated and finished; T009 post-release follow-up awaits separate approval.

## Approach

1. **Scaffold and fact-check (done in spec-prep)**: spec `232-mcp-tool-hints` created with D1–D3 evidence and every mapping row checked against current develop `3e6bbb5` (one local commit ahead of `origin/develop` `0afe345`, touching sheet files only, preserved). No 232 comments spec exists. No implementation, publish, GitHub App or badge in this step.
2. **Shared hints module (D3 resolved)**: add dependency-free `src/shared/toolHints.ts` exporting `ToolAnnotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` all required booleans) and named presets (read-only, destructive rewrite, additive write, create, session attach). Import it from `src/shared/toolCatalog.ts` and the CLI MCP specs. Keep `toolCatalog.ts` out of the CLI import graph (zod/diagram registry). <!-- lint-docs-ignore -->
3. **Catalog hints**: update all 19 `TOOL_CATALOG` entries to declare all four hints with the spec mapping; fix the stale "MCP server registers its tools from it" header and add the D2 rationale comment (VS Code contributions reject annotation fields).
4. **MCP hints**: add required `annotations` to `McpToolSpec`; annotate 15 Flow tools in `src/cli/mcp.ts` and 8 Tolaria tools in `src/cli/mcpTolaria.ts`; emit `annotations` in `toolsListPayload()` using MCP field names. `attach_vault` uses idempotent false per D1 recommendation unless Kamran overrules. <!-- lint-docs-ignore -->
5. **D2 / package.json**: per schema evidence, do not add annotations to `contributes.languageModelTools`; `scripts/generate-lm-tools.js` and `package.json` stay unchanged. `npm run lint:lm-tools` must stay green; confirm `--check` passes.
6. **Tests**: update `src/__tests__/shared/toolCatalog.test.ts` for exact all-four mapping and required fields; extend `src/__tests__/cli/mcp.test.ts` for 23-tool `tools/list` annotations and a parity test for the four overlapping write tools (`flow_fix_broken_link`↔`flow_fix_link`, `flow_add_tag`, `flow_set_property`, `flow_create_note_from_template`↔`create_note`).
7. **Evidence/docs**: capture manual stdio `initialize` + `tools/list` output under `specs/232-mcp-tool-hints/` showing all 23 tools with four annotations; correct stale parity/annotation comments and ADR 0016 text; add `CHANGELOG.md` Unreleased note. No publish.
8. **Validate and finish (separate approved implementation step)**: focused Jest tests, `lint:all`, bounded `flow-review` (shared/CLI/docs changes), full `npm run gate`, then serial `npm run feature:finish` merge/push develop from a feature worktree. No publish. M8ven corrections + re-read request are a separate post-release owner-approved step.

## Architecture and contracts

- Shared layer gets one pure module `src/shared/toolHints.ts` (`src/shared/` imports no other layer; no zod); CLI adapter imports it (allowed; bundle already includes shared modules via `src/core/graph`). No VS Code API, no new dependency, no message types, no persisted state. <!-- lint-docs-ignore -->
- MCP wire contract: `tools/list` tool objects gain an `annotations` object with MCP field names; existing name/description/inputSchema stay unchanged.
- LM contract: catalog metadata gains all four booleans; generated `package.json` contract is unchanged (D2).
- No handler/runtime behaviour change; hints are metadata only.

## Files and layers

- `src/shared/toolHints.ts` (new), `src/shared/toolCatalog.ts`, `src/cli/mcpTypes.ts`, `src/cli/mcp.ts`, `src/cli/mcpTolaria.ts`. <!-- lint-docs-ignore -->
- Tests: `src/__tests__/shared/toolCatalog.test.ts`, `src/__tests__/cli/mcp.test.ts`.
- Docs/evidence: `docs/adr/0016-host-agent-mcp-and-ai.md`, `src/features/llm/languageModelTools.ts` and `src/__tests__/extension/languageModelTools.test.ts` comments, `CHANGELOG.md`, evidence file under `specs/232-mcp-tool-hints/`.
- Unchanged by design: `scripts/generate-lm-tools.js`, `package.json`, `src/cli/mcpTolaria.ts` contracts/behaviour, all handlers. <!-- lint-docs-ignore -->

## Testing layer

Jest unit/CLI tests for exact mappings, `tools/list` output and parity; manual stdio handshake capture for MCP evidence; `lint:lm-tools`, `lint:docs`, `lint:all`; bounded `flow-review`; full `npm run gate` (build:debug, lint:all, Jest, Playwright smoke, E2E smoke). No Playwright/visual changes expected since no webview/UI file changes.

## Risks and out of scope

- VS Code schema evidence is pinned to 1.95.0 (`engines.vscode ^1.95.0`) and current main on 2026-12-28; if a later VS Code adds annotation contributions, revisit in a new spec (no package.json annotation keys now).
- Hint semantics are judgment calls (`attach_vault` false, `flow_set_property` same-content repeat true, semantic-search setup download false); spec mapping and D1 are the contract; review checks handlers, not taste.
- Local unpushed commit `3e6bbb5` (Flow Sheets fixes) sits ahead of `origin/develop`; scaffold from current develop and preserve it, never discard/rewrite.
- Out of scope: implementation in the spec-prep session, publish/release, M8ven GitHub App, badge, M8ven email sending, catalog unification, semantic model hosting changes, new dependencies.
- Process blockers noted from the prepared pack: SHITBOX offline last seen 2026-12-28 13:08 EST; comments spec not in repo; no model switching (DeepSeek 1214 is the selected/current model; 1217 absent).
