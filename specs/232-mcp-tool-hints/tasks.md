# Tasks: mcp-tool-hints

**Input**: [spec.md](spec.md), [plan.md](plan.md)
**Status**: Draft — awaiting Kamran plan approval; T001 spec-prep done, implementation tasks unchecked.

## Phase 1: Spec prep

- [x] T001 Scaffold spec 232-mcp-tool-hints via `npm run spec:new`, fact-check every mapping row and D1–D3 against current develop `3e6bbb5` (preserve local commit; no implementation/publish/GitHub App/badge) (FR-004, FR-005, AC-004, AC-007)

## Phase 2: Implementation (after plan approval)

- [ ] T002 Add dependency-free `src/shared/toolHints.ts` with all-four-required `ToolAnnotations` and named presets (D3); wire catalog to it and update all 19 catalog entries to the spec mapping; fix stale catalog header (FR-001, FR-003, FR-004, FR-005, AC-001, AC-003, AC-004, AC-007) <!-- lint-docs-ignore -->
- [ ] T003 Add required `annotations` to `McpToolSpec`; annotate 15 Flow tools in `src/cli/mcp.ts` and 8 Tolaria tools in `src/cli/mcpTolaria.ts` using shared presets; emit MCP-field annotations in `toolsListPayload()`; `attach_vault` idempotent per D1 unless overruled (FR-002, FR-003, AC-002, AC-003)
- [ ] T004 Verify D2 stays enforced: no annotation keys in `package.json`/generator; `npm run lint:lm-tools` green; keep D2 evidence and catalog rationale comment (FR-004, AC-004)
- [ ] T005 Update `src/__tests__/shared/toolCatalog.test.ts` exact 19-tool mapping assertions and replace the read-only omission assertion; extend `src/__tests__/cli/mcp.test.ts` for 23-tool `tools/list` annotations plus four-write-tool parity test (FR-001, FR-002, FR-003, AC-001, AC-002, AC-003)
- [ ] T006 Correct stale parity/annotation claims in `src/features/llm/languageModelTools.ts`, `src/__tests__/extension/languageModelTools.test.ts`, `src/__tests__/shared/toolCatalog.test.ts` header and `docs/adr/0016-host-agent-mcp-and-ai.md`; record D2/D3 rationale in catalog comment (FR-005, AC-007)
- [ ] T007 Capture manual stdio `initialize` + `tools/list` evidence under `specs/232-mcp-tool-hints/` showing all 23 tools with four annotations; update `CHANGELOG.md` Unreleased (no publish) (FR-002, FR-006, AC-006, AC-009)
- [ ] T008 Run focused Jest tests, `npm run lint:all`, bounded `flow-review` (no Critical/High), full `npm run gate`, and serial `npm run feature:finish` from a feature worktree; confirm no publish/GitHub App/badge (FR-006, AC-005, AC-009)

## Phase 3: Post-release follow-up (separate approval)

- [ ] T009 After a later approved release containing hints, send M8ven harness-scope corrections for all 23 MCP + 19 LM tools and request a re-read at then-current develop/release; record evidence under this spec folder (FR-007, AC-008)
