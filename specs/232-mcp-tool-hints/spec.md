# Feature Specification: mcp-tool-hints

**Spec**: `232-mcp-tool-hints`
**Mockup**: `(manual)`
**Created**: 2026-12-28
**Status**: In validation — T001-T008 complete (review, gate, finish); T009 post-release M8ven follow-up awaits separate approval after a release
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Verified handler facts
- Hint mapping
- Decision gates
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Add truthful MCP tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) to every Flow LM and MCP tool so OpenAI-compatible directories (M8ven lists 19/19 Flow tools missing hints) accept the listing and agents get honest retry/risk signals. Hints are declarations only; no tool behaviour changes.
- **Scope**: all 23 MCP tools (`src/cli/mcp.ts` + `src/cli/mcpTolaria.ts`) and all 19 LM catalog tools (`src/shared/toolCatalog.ts`) carry all four hints with the mapping below; one dependency-free shared constants module feeds both surfaces; catalog, MCP `tools/list` and parity tests pin the mapping; stale parity/annotation comments and ADR text are corrected. Scope is all 42 tools, not M8ven's 19. Implementation and release are deferred to separate approvals. <!-- lint-docs-ignore -->
- **Assumptions / exclusions**: no implementation, publish/release, M8ven GitHub App connection, or badge in this step. Model/provider selection stays as already selected (no switch). Local commit `3e6bbb5` (Flow Sheets fixes, ahead of `origin/develop` `0afe345`) is preserved, never discarded or rewritten. Never read `CREDENTIALS.env`.
- **Confirmed paraphrase (Kamran, 2026-12-28)**: claim M8ven by email only and prepare the tool-hints spec and plan; scaffold the next free spec number (232 provisional), fact-check every mapping row against current handlers and correct the spec where code disagrees, answer D2 and D3 with evidence in the spec, keep D1's recommendation unless handler evidence contradicts it, and stop at the plan approval card. No implementation, no publish, no GitHub App, no badge.

## Approaches considered

- **Annotations on both surfaces with one shared hint vocabulary (chosen)**: the LM catalog drives `contributes.languageModelTools` and LM registration; the CLI MCP adapter owns its own 23 `McpToolSpec` entries. A dependency-free `src/shared/toolHints.ts` exports the annotation type and named presets consumed by both, plus a parity test for the four overlapping write tools. Matches the existing vscode-free shared layer and keeps the CLI bundle free of zod. <!-- lint-docs-ignore -->
- **Duplicate literals plus a parity test only (D3 fallback)**: rejected — the shared layer already bundles into the CLI (`scripts/build-cli.js`), and duplicated presets invite drift; the parity test is kept in addition, not instead.
- **Import `toolCatalog.ts` from the MCP adapter**: rejected — the catalog imports zod and diagram registry metadata, growing the headless CLI bundle and mixing LM display metadata with the MCP tool specs.
- **Single combined catalog for LM and MCP**: rejected — the surfaces intentionally differ in names, count (19 vs 23) and Tolaria compatibility; unifying them is a larger refactor outside hint declarations.
- **Emit all four hints in `package.json` contributions**: rejected by evidence — VS Code's `languageModelTools` schema sets `additionalProperties: false` and has no annotation fields (D2); annotations stay catalog-side.
- **Set `attach_vault` idempotent true because no extra state is added on retry**: rejected — the repeat call returns an error ("already attached or nested"), so a retry is not a success; D1 recommends false.

## Problem

M8ven's 2026-12-28 Trust Index reports 19/19 Flow tools missing one or more of `destructiveHint`, `idempotentHint`, `openWorldHint`; OpenAI's directory rejects tools missing any of the four hints. Verified against current develop `3e6bbb5` (one local commit ahead of `origin/develop` `0afe345`; that commit only touches sheet files, so these tool surfaces are unchanged from `0afe345`):

- LM catalog (`src/shared/toolCatalog.ts`, 19 tools): `ToolAnnotations` has only `readOnlyHint` plus optional `destructiveHint`; read-only tools declare `{ readOnlyHint: true }` only. `scripts/generate-lm-tools.js` emits no annotations into `package.json`.
- MCP server (`src/cli/mcp.ts` + `src/cli/mcpTolaria.ts`, 23 tools): `toolsListPayload()` emits only name/description/inputSchema — no annotations at all. `McpToolSpec` (`src/cli/mcpTypes.ts`) has no annotations field. <!-- lint-docs-ignore -->
- Drift and stale claims: the `src/shared/toolCatalog.ts` header says "The MCP server registers its tools from it" — it does not (the CLI adapter owns separate specs). The `src/__tests__/shared/toolCatalog.test.ts` header says the catalog drives the MCP server, `src/features/llm/languageModelTools.ts` and `src/__tests__/extension/languageModelTools.test.ts` reference a `toolParity.test.ts` that does not exist (no `src/__tests__/mcp-server/` folder), and `docs/adr/0016-host-agent-mcp-and-ai.md` still says both surfaces have the same `flow_*` names and that MCP tools are already annotated `readOnlyHint: false` + `destructiveHint`. Correct these claims in this spec's docs slice so hints cannot silently drift. <!-- lint-docs-ignore -->

## User scenarios

- As an M8ven/OpenAI-directory reviewer, every Flow tool listing I read declares all four hints, so Flow is accepted and ranked with honest risk metadata.
- As an agent, I know before calling a tool whether it reads only, rewrites or deletes content, whether a retry is safe, and whether it reaches outside the local vault.
- As a Flow maintainer, changing a shared hint preset or a tool mapping breaks a test instead of letting LM and MCP surfaces disagree.

## Verified handler facts

Checked on current develop `3e6bbb5` by reading handlers, CLI commands and shared engines (read-only):

- `flow_semantic_search`: local embeddings (`src/shared/semanticModel.ts`, Xenova/all-MiniLM-L6-v2, "local embeddings"); no vault data leaves the machine, so `openWorldHint: false`. Correction to the prepared fact: the query path calls `getClient()` in `src/services/semanticIndex.ts`, which can call `ensureModel` and download pinned model files from huggingface.co if they are missing (the packaged VSIX excludes `flow-assets/models`, and the semantic activator normally starts that download once when the setting is enabled). No vault content is sent and search reads only the local index; treat model fetch as setup, not an open-world query, and keep `openWorldHint: false`.
- `flow_search_icons`: reads bundled catalogues (`src/core/graph/iconSearch.ts` header: "Reads no workspace file and makes no network call.") → `openWorldHint: false`.
- `flow_fix_broken_link` / MCP `flow_fix_link` (`fixBrokenLink` in `src/core/graph/writeTools.ts`): rewrites every matching link outside code in one note → `destructiveHint: true`; a repeat finds no occurrences and throws without writing → state unchanged, `idempotentHint: true`.
- `flow_set_property` / MCP `flow_set_property` (`setProperty`): replaces an existing frontmatter value → `destructiveHint: true`; repeating the same key/value leaves the same content. Note: it rewrites the identical bytes (mtime touches; no `source === next` short-circuit), so semantic state is unchanged → `idempotentHint: true`.
- `flow_add_tag` / MCP `flow_add_tag` (`addTag`): additive; returns early without writing when the tag already exists in frontmatter or inline hashtags → `destructiveHint: false`, `idempotentHint: true`.
- `flow_create_note_from_template` / MCP `create_note` (`createNoteFromTemplate` / `createNoteWithContent` in `src/core/graph/noteContent.ts`): creates, never overwrites (`EEXIST` / exists check / `wx`); a repeat with the same path fails "already exists" → `destructiveHint: false`, `idempotentHint: false`.
- MCP `update_note` (`updateNoteContent`): full-content replace → `destructiveHint: true`; identical content returns `changed: false` without writing; a retry with a stale `expectedMtime` fails safe before writing → `idempotentHint: true`.
- MCP `append_to_note` (`appendNoteContent`): concatenates `source + content` verbatim; additive, repeat duplicates content → `destructiveHint: false`, `idempotentHint: false`.
- MCP `flow_link` (`linkNote`): adds a wikilink under `## Related`; description already says idempotent; returns `changed: false` when the source already links to the target path (alias/heading are not part of the check) → `destructiveHint: false`, `idempotentHint: true`.
- MCP `attach_vault`: session-only `activeVaults` registration, no disk write; refuses a filesystem root and repeats error "already attached or nested"; readOnly false because session state changes, destructive false, openWorld false (local folder), `idempotentHint: false` (D1 recommendation; handler evidence confirms the repeat error and does not contradict it).
- All other tools (15 LM read tools + 15 MCP read tools): read-only over the local index/vault → `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`. Checked: no read tool writes vault content. CLI read commands call `ensureIndexed` to refresh the index cache under the CLI storage root, and the LM snapshot cache reloads `graph.json`/`search.json`; that cache refresh does not edit notes. `flow_find_issues` similarity hints are title/path substring matches (`src/core/graph/queries/orphans.ts`), not embeddings; `flow_get_doc`/`get_note` only read note bytes; diagram/markdown validators only parse text; `flow_get_editor_context` reads `editor-context.json` from workspace storage.

## Hint mapping

### LM catalog (19) — `src/shared/toolCatalog.ts`

| Tool | readOnly | destructive | idempotent | openWorld |
|---|---|---|---|---|
| flow_search_docs | true | false | true | false |
| flow_semantic_search | true | false | true | false |
| flow_list_docs | true | false | true | false |
| flow_get_vault_overview | true | false | true | false |
| flow_get_doc | true | false | true | false |
| flow_list_review_comments | true | false | true | false |
| flow_get_neighbourhood | true | false | true | false |
| flow_get_blast_radius | true | false | true | false |
| flow_find_issues | true | false | true | false |
| flow_get_editor_context | true | false | true | false |
| flow_validate_markdown | true | false | true | false |
| flow_validate_diagram | true | false | true | false |
| flow_get_diagram | true | false | true | false |
| flow_search_icons | true | false | true | false |
| flow_get_diagram_syntax | true | false | true | false |
| flow_fix_broken_link | false | true | true | false |
| flow_add_tag | false | false | true | false |
| flow_set_property | false | true | true | false |
| flow_create_note_from_template | false | false | false | false |

### MCP server (23) — `src/cli/mcp.ts`, `src/cli/mcpTolaria.ts` <!-- lint-docs-ignore -->

Read-only / destructive false / idempotent true / openWorld false (15):
`search_notes`, `get_vault_context`, `list_vaults`, `get_note`,
`flow_overview`, `flow_list`, `flow_search`, `flow_doc`, `flow_comments`,
`flow_neighbourhood`, `flow_blast`, `flow_issues`, `flow_orphans`,
`flow_unlinked`, `flow_suggest`.

| Tool | readOnly | destructive | idempotent | openWorld |
|---|---|---|---|---|
| attach_vault | false | false | false (D1) | false |
| create_note | false | false | false | false |
| update_note | false | true | true | false |
| append_to_note | false | false | false | false |
| flow_fix_link | false | true | true | false |
| flow_add_tag | false | false | true | false |
| flow_set_property | false | true | true | false |
| flow_link | false | false | true | false |

## Decision gates

- **D1 — `attach_vault` idempotent**: **false** (recommended). Handler evidence: repeat attach of the same/nested folder returns an error, not a no-op success; a retry is not safe to treat as success. Unless Kamran overrules, implementation uses false. No handler evidence contradicts this recommendation.
- **D2 — VS Code contribution fields**: **resolved with evidence — emit none; keep all four hints catalog-side**. `engines.vscode` is `^1.95.0`; VS Code 1.95.0's `languageModelTools` extension point ([languageModelToolsContribution.ts](https://github.com/microsoft/vscode/blob/1.95.0/src/vs/workbench/contrib/chat/common/tools/languageModelToolsContribution.ts)) sets `additionalProperties: false` and allows only `name`, `toolReferenceName`, `displayName`, `userDescription`, `modelDescription`, `inputSchema`, `canBeReferencedInPrompt`, `icon`, `when`, `tags`. VS Code `main` fetched 2026-12-28 has the same fields and still no annotation fields; `IToolData` in [languageModelToolsService.ts](https://github.com/microsoft/vscode/blob/1.95.0/src/vs/workbench/contrib/chat/common/languageModelToolsService.ts) has no annotation property either. Any `annotations`/hint key in `package.json` would violate the schema; `scripts/generate-lm-tools.js` and `package.json` need no change and stay annotation-free.
- **D3 — shared constants vs parity test**: **resolved with evidence — shared constants module plus parity test**. The CLI bundle (`scripts/build-cli.js` esbuild from `src/cli/main.ts`) already bundles shared modules (`src/core/graph` imports `src/shared/productIdentity.ts`, `src/shared/semanticModel.ts` and others), and `lint:cycles` permits shared imports. Add dependency-free `src/shared/toolHints.ts` exporting `ToolAnnotations` and named presets, imported by `src/shared/toolCatalog.ts` and both CLI MCP files. Do not import `toolCatalog.ts` from the CLI (it pulls zod and diagram registry data). Keep the parity test for the four overlapping write tools because names differ across surfaces. <!-- lint-docs-ignore -->

## Requirements

- **FR-001**: `ToolAnnotations` in `src/shared/toolHints.ts` (re-exported/used by `src/shared/toolCatalog.ts`) requires all four boolean hints — `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` — always declared, no optional omission; all 19 catalog entries declare the mapping above. <!-- lint-docs-ignore -->
- **FR-002**: `McpToolSpec` (`src/cli/mcpTypes.ts`) gains required `annotations`; all 23 MCP tools (15 in `src/cli/mcp.ts`, 8 in `src/cli/mcpTolaria.ts`) declare the mapping above; `toolsListPayload()` emits `annotations` using MCP field names (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) for every tool, including `attach_vault` idempotent false per D1. <!-- lint-docs-ignore -->
- **FR-003**: Both surfaces import the shared annotation presets from the dependency-free `src/shared/toolHints.ts`; a parity test asserts the four overlapping write tools (`flow_fix_broken_link`↔`flow_fix_link`, `flow_add_tag`, `flow_set_property`, `flow_create_note_from_template`↔`create_note`) carry identical hint values on both surfaces. <!-- lint-docs-ignore -->
- **FR-004**: Per D2, `scripts/generate-lm-tools.js` and `package.json` stay annotation-free (VS Code schema rejects annotation keys); `npm run lint:lm-tools` (`--check`) stays green, and the D2 rationale is recorded in the spec and in the catalog comment so it is not re-litigated.
- **FR-005**: Correct the stale parity/annotation claims: `src/shared/toolCatalog.ts` header (MCP registers from it), `src/__tests__/shared/toolCatalog.test.ts` header (drives MCP), `src/features/llm/languageModelTools.ts` test reference and `src/__tests__/extension/languageModelTools.test.ts` comment (`toolParity.test.ts` missing), and `docs/adr/0016-host-agent-mcp-and-ai.md` parity/write-tool annotation text; describe the actual 19 LM / 23 MCP surfaces and shared hint declarations. <!-- lint-docs-ignore -->
- **FR-006**: No tool behaviour change: hints are declarations only; update `CHANGELOG.md` Unreleased and any CLI/MCP docs that describe tool metadata; no publish, no GitHub App, no badge in this work.
- **FR-007**: After implementation is approved, merged, and released in a later approved step, send M8ven listing corrections (all 23 MCP + 19 LM tools, harness scope) and request a re-read at the then-current develop/release; record that follow-up in this spec's tasks/checklist and do not send it in this change.

## Clarifications

- D2 is answered with VS Code schema evidence (catalog-side only); D3 is answered with bundle/import evidence (shared constants plus parity test); D1 keeps idempotent=false unless the owner overrules.
- `src/shared/toolCatalog.ts` and the CLI MCP specs are separate by design (19 vs 23 tools, different names); hints are the shared contract, not tool names or schemas.
- Local `develop` is one commit ahead of `origin/develop` (`3e6bbb5`); scaffolding adds only spec artifacts and leaves that commit intact.
- `flow_semantic_search` may fetch the pinned model on first use/setup; no vault content leaves the machine, so `openWorldHint` stays false. Flagged here so review does not mistake it for a hidden open-world tool.
- No 232 comments spec was found in the repo (only spec 203 Implemented), so `232-mcp-tool-hints` takes 232.

## Acceptance criteria

- **AC-001** (FR-001): `src/__tests__/shared/toolCatalog.test.ts` asserts all 19 catalog tools declare all four hints as booleans with the exact mapping values (replacing the current assertion that read-only tools omit `destructiveHint`).
- **AC-002** (FR-002): MCP tests assert `tools/list` returns 23 tools, each with `annotations` containing all four fields matching the mapping (including `attach_vault` idempotent false); extend `src/__tests__/cli/mcp.test.ts`.
- **AC-003** (FR-003): catalog and MCP specs import presets from `src/shared/toolHints.ts`; the parity test proves the four overlapping write tools share identical hint values across surfaces. <!-- lint-docs-ignore -->
- **AC-004** (FR-004): `npm run lint:lm-tools` passes; `package.json` has no annotation keys added; D2 evidence remains in `specs/232-mcp-tool-hints/spec.md`.
- **AC-005** (FR-006): focused tests, `npm run gate` and bounded `flow-review` are green (no Critical/High findings); diff changes declarations/tests/comments/docs only, with no handler behaviour change.
- **AC-006** (FR-002, FR-006): manual stdio handshake evidence (`initialize` + `tools/list`) captured under `specs/232-mcp-tool-hints/` shows all 23 tools with four annotations each.
- **AC-007** (FR-005): `lint:docs` passes and grep/RG checks show no stale "MCP registers its tools from catalog" or "MCP already annotated" / missing `toolParity.test.ts` claims remain in the corrected files. <!-- lint-docs-ignore -->
- **AC-008** (FR-007): tasks/checklist record the M8ven correction + re-read request as a separate post-release step needing approval; no M8ven message is sent in this change.
- **AC-009** (FR-006): no extension/CLI publish, M8ven GitHub App connection, or badge is added anywhere in the change.

## Out of scope

- Implementation, code edits, tests, generator edits, or publishing in the spec-prep step.
- VS Code `contributes.languageModelTools` annotation support (not in VS Code schema; no upstream change requested).
- Unifying the LM and MCP tool catalogs or renaming MCP tools to match LM names.
- Changing semantic-search model hosting/download behaviour.
- M8ven GitHub App, badge, email claim execution in this repo step (claim is by email only, outside code), or sending the post-release corrections before a release.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` → Jest unit tests in `src/__tests__/shared/toolCatalog.test.ts` (AC-001), `src/__tests__/cli/mcp.test.ts` (AC-002, parity AC-003), MCP stdio handshake test/evidence (AC-006), `npm run lint:lm-tools` (AC-004), `npm run lint:docs`/grep (AC-007), full `npm run gate` + `flow-review` (AC-005).
- Proof: `npm test -- src/__tests__/shared/toolCatalog.test.ts src/__tests__/cli/mcp.test.ts`, `npm run lint:lm-tools`, `npm run lint:all`, `npm run gate`; checked tasks and `Status: Implemented (YYYY-MM-DD)` only after the implementation gate.

## Files

| File | Role |
| --- | --- |
| `specs/232-mcp-tool-hints/spec.md` | This spec and evidence |
| `specs/232-mcp-tool-hints/plan.md` | Implementation plan, awaiting approval |
| `specs/232-mcp-tool-hints/tasks.md` | Task list with FR/AC traceability |
| `specs/232-mcp-tool-hints/checklist.md` | Requirements checklist |
| `src/shared/toolHints.ts` | New dependency-free shared `ToolAnnotations` type and named presets <!-- lint-docs-ignore --> |
| `src/shared/toolCatalog.ts` | Use all four required hints on 19 entries; fix stale header comment |
| `src/cli/mcpTypes.ts` | Add required `annotations` to `McpToolSpec` |
| `src/cli/mcp.ts` | Declare annotations on 15 Flow MCP tools; emit in `toolsListPayload()` |
| `src/cli/mcpTolaria.ts` | Declare annotations on 8 Tolaria MCP tools | <!-- lint-docs-ignore -->
| `src/__tests__/shared/toolCatalog.test.ts` | Exact 19-tool mapping assertions; update stale header |
| `src/__tests__/cli/mcp.test.ts` | 23-tool `tools/list` annotations + four-write-tool parity test |
| `src/features/llm/languageModelTools.ts` | Correct stale `toolParity.test.ts` header comment | <!-- lint-docs-ignore -->
| `src/__tests__/extension/languageModelTools.test.ts` | Correct stale `toolParity.test.ts` comment | <!-- lint-docs-ignore -->
| `docs/adr/0016-host-agent-mcp-and-ai.md` | Correct stale MCP annotation/parity claims |
| `CHANGELOG.md` | Unreleased note for tool hints (no publish) |
