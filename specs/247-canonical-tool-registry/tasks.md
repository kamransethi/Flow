# Tasks: canonical-tool-registry

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Registry and derived surfaces

- [x] T001 Add canonical `src/shared/toolRegistry.ts` (+ internal model/data split under 800 lines) with 27 capabilities, stems/groups/summaries/LM-grade descriptions, JSON schemas, hints, CLI mappings, exact waivers, outputs and examples (FR-001, FR-002; AC-001, AC-002)
- [x] T002 Derive LM catalog and regenerate `package.json` contributions via extended `scripts/generate-lm-tools.js`; delete hand-written catalog copy (FR-005; AC-005)
- [x] T003 Generate CLI help/program from registry: 23 capability commands + help, flags/defaults, examples, output/exit codes/recipes, did-you-mean, JSON vs human output, exit 2 usage errors (FR-003; AC-003)
- [x] T004 Generate MCP `tools/list` from registry (23 tools), delegate CLI-mapped calls, keep only `flow_attach_vault`/`flow_list_vaults` session handlers with doc counts; delete `mcpTolaria.ts` and old names (FR-004, FR-007; AC-004, AC-007) <!-- lint-docs-ignore -->
- [x] T005 Add `scripts/generate-tool-docs.js` + `generate:tool-docs`/`lint:tool-docs` in `lint:all`; write canonical docs page and link-in CLI guide (FR-006; AC-006)

## Phase 2: Parity additions and core ports

- [x] T006 Move markdown linter/syntax/icon catalog to `src/shared/` and `validateMarkdown`, tool probe/subprocess/diagram-CLI seam, CLI diagram checks to `src/core/graph/` with service re-exports; update lint seam/ratchet config (FR-009; AC-009)
- [x] T007 Implement LM `suggest_links`, `add_related_link`, `update_note`, `append_note`; `dry_run` on all writes and skip confirmation on preview; unified `create_note` content/template/type; mtime guards (FR-008; AC-008)
- [x] T008 Add vault-wide grouped `review_comments` with action contract on all surfaces; `vault_overview include:["context"]`; `find_issues` `unlinked_docs`; `diagrams` callback on CLI/MCP (FR-008; AC-008)
- [x] T009 Port `validate_markdown`, `validate_diagram`, `get_diagram`, `search_icons`, `diagram_syntax` to CLI and MCP with assets from `resolveCliAssets` (FR-008; AC-008)
- [x] T010 Extend `cliInstall` to copy/hash side bundles and icon index; add tests (FR-013; AC-013)

## Phase 3: Install, exclusions, docs truth

- [x] T011 Add `contributes.mcpServerDefinitionProviders` + registered provider; add Factory AI and Devin Desktop clients with verified paths; update docs install matrix/limits (FR-010; AC-010)
- [x] T012 Exclude `dist/`, `out/`, `build/` from vault indexing and editor glob; remove docs follow-up note; pin with tests (FR-011; AC-011)
- [x] T013 Update ADR 0016/0037/0021, ARCHITECTURE/RECIPES, README, CHANGELOG and regenerate skills for renamed tool names (FR-012; AC-012)
- [x] T014 Add parity tests (`toolRegistryParity.test.ts`, `toolCatalog.test.ts`) and update/add CLI/MCP/LM/core/service tests for canonical commands, dry-run, vault-wide comments, ports, exit codes, provider/clients/assets, dist (FR-014; AC-001..AC-014)

## Phase 4: Review, gate, docs build, evidence

- [x] T015 Run flow-review for the `src/shared/` change, record findings/resolutions in `review.md`, fix High/Medium findings (FR-015; AC-015)
- [x] T016 Run full `npm run gate`, `npm run docs:build`, fill evidence log and mark spec Implemented (FR-015, FR-016; AC-015, AC-016)
- [x] T017 Post-review finish fixes: truly-atomic write-tool IO (temp+rename replace, hard-link exclusive create with fallback, mode preserve, cleanup), `create_note` documented output fields, LM explicit-path/dry-run without `graph.json`, stale seam/registry references in guidance docs + review triggers, regenerated LM/docs outputs, focused tests, follow-up flow-review, full gate on final HEAD and finish-fixes report (FR-008, FR-009, FR-015, FR-016; AC-008, AC-009, AC-015, AC-016)
