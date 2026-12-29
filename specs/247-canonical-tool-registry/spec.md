# Feature Specification: canonical-tool-registry

**Spec**: `247-canonical-tool-registry`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Decisions
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: make one canonical registry (`src/shared/toolRegistry.ts`) the single source for Flow's agent tool surfaces — 27 capabilities with one name stem each across the CLI, the stdio MCP server and VS Code Language Model tools — and generate the CLI help, MCP `tools/list`, LM catalog/`package.json` contributions and the public docs capability listing from it.
- **Scope**: all 27 capabilities from the design §2 table; LM-grade descriptions; one shared input schema; hints/annotations; CLI flag mapping; exhaustive surface waivers; worked examples. Parity additions: LM `suggest_links`, `add_related_link`, `update_note`, `append_note`; `dry_run`/`--dry-run` on every write; vault-wide grouped `review_comments` with the action contract on every surface; port `validate_markdown`, `validate_diagram`, `get_diagram`, `search_icons`, `diagram_syntax` to CLI and MCP; `find_issues` kinds `broken_links`, `isolated_docs`, `unlinked_docs`, `diagrams` on all surfaces; unified `create_note` content/template/type; `vault_overview include:["context"]`; mtime-guarded `update_note`/`append_note` everywhere. Install: `contributes.mcpServerDefinitionProviders`, Factory AI and Devin Desktop clients in Connect agents, docs install matrix. Also: `dist/`/`out/`/`build/` excluded from vault indexing, ADR 0016/0037 parity truth, changelog entry, generated docs page, parity tests, flow-review, full gate, docs build.
- **Owner approval / confirmed paraphrase**: Kamran, 2026-12-29: "carefully check all three and make an excellent consistent listing of the tools across all three. There are no users for these three tools and backward compatibility is not needed. Just do the right thing." Plus: the updated list also goes in the docs, generated from the same registry, as what users read and use. Unattended APPSERV brief; no merge, push, publish, version bump or docs deploy in this branch.
- **Assumptions / exclusions**: no backward-compatibility aliases or shims for deleted names; no `CREDENTIALS.env`/`*.env` reads; neutral examples only (Website Redesign, Q1 Roadmap, Team Handbook, Launch Checklist); no model/config change; no new `src/` directory beyond the required registry module (helper modules live beside it).

## Approaches considered

- **Option 1**: keep three hand-written copies and patch descriptions individually. Rejected: drift caused the parity audit findings and would return.
- **Option 2**: make LM tools optional/removed and rely on MCP. Rejected: loses Copilot Chat's only route and 7 LM-only capabilities; MCP was the weakest surface.
- **Option 3**: one pure registry with zod-free plain JSON-schema-shaped inputs, pure derived generators for help/MCP/LM/docs, shared core helpers moved down so CLI/MCP/LM all reach them, and parity tests. Chosen.

## Problem

CLI help, MCP tool specs and the LM catalog were three hand-written copies that drifted in names, coverage and quality. LM had 7 trapped capabilities and no orphan write/update/append tools; MCP had duplicate Tolaria names and one-line descriptions; writes lacked preview on LM; review comments had no vault-wide search and the action contract only on LM; CLI help had no exit codes, examples or recipes; `dist/` was indexed; Copilot had no MCP provider and Connect agents lacked Factory/Devin.

## User scenarios

- As a terminal user, `flow help` shows grouped canonical commands, global flags, exit codes and three recipes; `flow <cmd> --help` shows the exact registry description, usage, flags/defaults, worked example, output/exit codes and next steps.
- As an MCP agent (Claude Code, OpenCode, Cursor, Factory AI, Devin Desktop, Copilot Chat), I can list 23 canonical `flow_*` tools with LM-grade descriptions, identical schemas and hints, and use vault-wide comments, note writes with `dry_run`/expected mtime, and diagram validation.
- As a Copilot user, I can find and fix orphans with Flow tools (`flow_find_issues` → `flow_suggest_links` → `flow_add_related_link`), apply review comments with `flow_update_note` and preview every write with `dry_run`.
- As a docs reader, the agent-tools page is the generated canonical listing of every capability (CLI, MCP, LM, inputs, example, safety), with hand-written install matrix, recipes and safety notes; the CLI guide keeps install/PATH/troubleshooting and links in.
- As a vault owner, build-output folders are never indexed, and old names are gone with no aliases.

## Requirements

- **FR-001**: `src/shared/toolRegistry.ts` is the pure, vscode-free, zod-free single source with all 27 capabilities in design §2 order: canonical stem, group, summary, LM-grade description (purpose / when / when not / inputs+defaults / output / safety / next step), input schema, output note, hints, CLI flag mapping, surface availability + waiver reason, and at least one worked example each.
- **FR-002**: Surface counts and waivers are exact per the design §2 table and §4 waiver table: 27 capabilities; 23 on each of CLI, MCP and LM; no other waivers.
- **FR-003**: CLI derives its commands, flags, defaults, per-command help and overall help from the registry: grouped commands with one-line summaries, global flags, exit codes 0/1/2, three workflow recipes, per-command description verbatim, usage, flags+defaults, >=1 worked example using only real flags, output shape, exit codes and related/next commands. Reads always print JSON; writes print JSON with `--json`, human summary otherwise. Unknown command/flag exits 2 with did-you-mean; not found/validation/issues/refused write exits 1; success exits 0.
- **FR-004**: MCP `tools/list` and call dispatch are generated from the registry: 23 tools with `flow_<stem>` names, registry descriptions, identical input schemas and annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`); only `flow_attach_vault` and `flow_list_vaults` are session handlers; `list_vaults` includes doc counts.
- **FR-005**: LM catalog and `package.json` `contributes.languageModelTools` are generated from the registry (23 tools, same names/descriptions/schemas/annotations as MCP); no hand-written LM catalog copy remains.
- **FR-006**: `docs/site/04.ai/02.agent-tools-and-cli.md` carries a generated region (`<!-- generated: tool-registry -->`) with the capability table (CLI, MCP/LM, writes?, summary, waiver footnotes) and per-capability sections (description, inputs table with defaults, surface names, example CLI + MCP/LM call shape, output, safety, exit codes), surrounded by hand-written which-surface, install matrix, recipes and safety sections. `03.cli.md` keeps install/PATH/troubleshooting and links in. A generator check fails when the region is stale and runs in `lint:all`.
- **FR-007**: Deleted names from design §2 (Tolaria duplicates, old flow_* spellings, old CLI names, old LM names) are removed with no aliases/shims; parity tests prove their absence and the exact counts/waivers.
- **FR-008**: Parity additions: LM gains `suggest_links`, `add_related_link`, `update_note`, `append_note`; every vault write accepts `dry_run` on MCP/LM and `--dry-run` on CLI returning the exact preview without touching disk (LM skips confirmation on dry run); `review_comments` supports vault-wide mode grouped by file with counts and carries the full action contract on every surface; `validate_markdown`, `validate_diagram`, `get_diagram`, `search_icons`, `diagram_syntax` work on CLI and MCP; `find_issues` supports `broken_links`, `isolated_docs`, `unlinked_docs`, `diagrams` everywhere; `create_note` accepts unified content/template/type (template then content), never overwrites; `vault_overview include:["tags","properties","context"]` adds instructions, folder map and recent docs; `update_note`/`append_note` are mtime-guarded (`expected_mtime`) everywhere.
- **FR-009**: Host-agnostic validation/diagram/icon/markdown-lint helpers live in `src/shared/` or `src/core/graph/` so `src/cli/` only imports cli/core/shared and never vscode; service modules re-export for the host.
- **FR-010**: MCP install: `package.json` contributes `mcpServerDefinitionProviders` (`flow.mcp`) and the extension registers the provider when the VS Code API exists; Connect agents offers Factory AI (`~/.factory/mcp.json`, verified in Factory docs) and Devin Desktop (`~/.config/devin/mcp_config.json`; `%APPDATA%\devin\mcp_config.json` on Windows, verified in Devin docs) beside Claude Code, Cursor, OpenCode and generic. Docs install matrix covers Claude Code, OpenCode, Cursor, Factory, Devin, Copilot/VS Code and generic stdio with honest limits. <!-- lint-docs-ignore -->
- **FR-011**: `isVaultPathExcluded`/indexing excludes `dist/`, `out/` and `build/` folders on every surface (editor glob and CLI discovery), and the docs `dist/` follow-up note is replaced by the exclusion statement; tests pin it.
- **FR-012**: ADR 0016/0037 and stale parity comments/skill text are corrected to registry truth; README and CHANGELOG are updated with neutral examples only (no version bump).
- **FR-013**: The installed CLI copy includes the side bundles and icon index needed by the ported pure/diagram commands, hashed for same-version refresh.
- **FR-014**: Parity tests cover: exact stems/counts/waivers; same name/description/schema/annotations across CLI help, MCP and LM; help examples use only real flags; deleted names gone from production sources, package.json and docs listing; generated docs region fresh; dry-run previews touch no disk on CLI/MCP/LM; vault-wide review_comments grouping; dist exclusion.
- **FR-015**: `flow-review` runs on the `src/shared/` change with a retained `review.md`; findings fixed; full `npm run gate` is green on the branch tree; `npm run docs:build` is green.
- **FR-016**: Spec artifacts stay under `specs/247-canonical-tool-registry/` with evidence log; no merge/push/finish/deploy/version bump.

## Clarifications

- None (unattended; routine decisions recorded in Decisions).

## Acceptance criteria

- **AC-001** (FR-001): `toolRegistryParity.test.ts` asserts the 27 stems in order, each capability has description containing Inputs/Example, output and worked example; pure registry bundle loads without vscode/zod.
- **AC-002** (FR-002): parity test asserts 27 caps, 23 CLI / 23 MCP / 23 LM, exact waiver rows/reasons, and surface flag == absence of waiver.
- **AC-003** (FR-003): CLI tests (`cli.test.ts`, `quickWins.test.ts`) cover per-command `--help` description verbatim, examples with real flags, exit codes 0/1/2, JSON vs human summaries, recipes and did-you-mean; parity test checks every CLI example uses only valid flags.
- **AC-004** (FR-004): `mcp.test.ts` asserts 23 tools, names, descriptions, schemas and annotations match registry; calls for context, comments vault-wide, dry-run writes, ported tools, session vaults and doc counts.
- **AC-005** (FR-005): `toolCatalog.test.ts` asserts 23 derived LM tools, schema/description parity and generator check/drift repair; `package.json` regeneration check passes.
- **AC-006** (FR-006): parity test runs `generate-tool-docs.js --check` and asserts every capability section/name/waiver reason in the docs page; `npm run docs:build` passes.
- **AC-007** (FR-007): parity test asserts deleted CLI/MCP/LM names absent from command map, tool names, `package.json`, production source and docs listing.
- **AC-008** (FR-008): CLI/MCP/LM tests cover dry-run snapshot unchanged on every write; vault-wide review comments grouping; LM new tools (`suggest_links`, `add_related_link`, `update_note`, `append_note`); ported CLI/MCP tools; four issue kinds; create_note template+content/type; context include; mtime guards.
- **AC-009** (FR-009): `lint:arch` (`cli-boundary`, `core-graph-boundary`, `diagram-cli-seam`) and typecheck/lint pass; moved modules tested by existing + new suites.
- **AC-010** (FR-010): package contribution present; `cliCommands.test.ts` covers provider registration and definition; `mcpClientConfig.test.ts` covers Factory/Devin paths/shapes; docs matrix prose present.
- **AC-011** (FR-011): `vaultConfig.test.ts` and CLI test pin `dist/`/`out/`/`build/` exclusion; docs note updated.
- **AC-012** (FR-012): docs/review/ADR/changelog/README checks pass; `lint:docs` green; generated skills refreshed.
- **AC-013** (FR-013): `cliInstall.test.ts` covers side-bundle/icon copy and same-version asset refresh.
- **AC-014** (FR-014): parity/CLI/MCP/LM tests above pass; `npm test` green.
- **AC-015** (FR-015): `specs/247-canonical-tool-registry/review.md` records review verdict/fixes; exact `npm run gate` command passes and evidence log records results. <!-- lint-docs-ignore -->
- **AC-016** (FR-016): `lint:specs` passes, evidence log updated, branch clean at commit with no merge/push/finish/deploy/version bump.

## Decisions

- **D1 Counts**: Design §2 header says "CLI 24 commands + help/--version; MCP 24 tools; LM 23 tools", but the binding 27-row capability table and exhaustive §4 waiver table remove exactly 4 capabilities from each surface (CLI: semantic_search, editor_context, attach_vault, list_vaults; MCP: semantic_search, editor_context, index_vault, mcp_server; LM: attach_vault, list_vaults, index_vault, mcp_server). Implemented 23 capability commands (plus `help`, giving 24 CLI command names), 23 MCP tools and 23 LM tools; parity tests enforce the exact table and waivers because §4 says no other waivers.
- **D2 CLI naming**: CLI command = kebab-case of the registry stem, with `mcp_server` mapped to the design's `flow mcp`. Every capability input is accepted as `--<kebab-key>`; primary doc/query inputs also accept a positional. CLI-only channels: `--from-file`/`--stdin` for content writes, `--file`/`--stdin` for validate-markdown, `--file` for validate-diagram.
- **D3 Exit codes**: `CliUsageError` (unknown command/flag, missing/invalid value, too many args, conflicting channels) exits 2; not found/ambiguous, refused writes and validate issues exit 1; success 0. `validate_markdown`/`validate_diagram` print their JSON result on stdout and exit 1 when issues exist.
- **D4 MCP workspace**: canonical `workspace` argument only; the Tolaria `vaultPath` alias is dropped with the Tolaria tool rename; explicit workspace must be an active session vault.
- **D5 Verified client paths**: Factory AI `~/.factory/mcp.json` from https://docs.factory.ai/cli/configuration/mcp (configuration file section: user `~/.factory/mcp.json`, `mcpServers` shape). Devin Desktop `~/.config/devin/mcp_config.json` (or `$XDG_CONFIG_HOME/devin/mcp_config.json`; Windows `%APPDATA%\devin\mcp_config.json`) from https://docs.devin.ai/desktop/devin-local/customizations and https://docs.devin.ai/cli/extensibility/mcp/configuration. <!-- lint-docs-ignore -->
- **D6 Module moves for CLI purity**: Markdown linter/syntax/icon catalog moved to `src/shared/`; `validateMarkdown`, tool probe/subprocess/diagram-CLI seam/CLI diagram checks moved to `src/core/graph/`; services keep thin re-export wrappers. `lint:arch` seam path and the child-process allowlist updated; no lint disables.
- **D7 LM confirmations**: dry-run calls skip `prepareInvocation` confirmationMessages; normal writes keep confirmation naming the file and change.
- **D8 Append hints**: `append_note` keeps the additive non-destructive label (AW) with `idempotentHint: false` (spec-232 truthful mapping), matching create/patch non-idempotence.
- **D9 Library split**: registry data lives in two internal modules beside `toolRegistry.ts` (`toolRegistryModel.ts`, `toolRegistryCoreCapabilities.ts`, `toolRegistryExtrasCapabilities.ts`) only to satisfy the 800-line file limit; `src/shared/toolRegistry.ts` remains the single public registry module imported by every generator/surface.
- **D10 Zod dependency**: the registry/LM generator is zod-free as required; the pre-existing `zod` dependency remains needed by `scripts/ofk-canvas/adapter/zodJitless.ts` for the pinned OpenFlowKit canvas build, so it is listed under `knip.json` `ignoreDependencies` rather than removed.
- **D11 Headless gate display**: the full gate includes Playwright visual and VS Code E2E smoke, which need a display on APPSERV; run as `xvfb-run -a npm run gate` (DISPLAY unset otherwise fails in Electron with "Missing X server or $DISPLAY", unrelated to the change).
- **D12 Review fixes**: flow-review (`review.md`) High/Medium fixed: LM `flow_get_doc` now returns `content`+`mtimeMs` via shared `getDocWithContent`; LM write handlers resolve bare note/template names via the shared graph resolver. Low fixes: vault-wide comments filter Markdown, `flow mcp` bad args exit 2, CLI asset copy prunes stale bundles, dead `createNoteWithContent` removed, generated docs list CLI-only flags, dry-run tests snapshot the cache too, provider auto-installs the CLI if missing.

## Out of scope

- Merging to `develop`, pushing, `feature:finish`, publishing, version bump, docs deploy/live verify (Pepper/Sync carry the finish token; relay push via SHITBOX; deploy after landing).
- Porting semantic search/editor context to CLI/MCP, adding `index_vault` to MCP/LM, `vaultPath` aliases, npm publishing, model/config changes.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — pure registry/help/MCP/LM/graph logic via Jest node tests; CLI/MCP through in-process `runCli`; docs via generator `--check` and `docs:build`; lint/arch via gate.
- Proof: `src/__tests__/shared/toolRegistryParity.test.ts`, `toolCatalog.test.ts`, `src/__tests__/cli/{cli,mcp,quickWins,usability,reviewCommentsCli}.test.ts`, `src/__tests__/features/llm/*`, `src/__tests__/core/graph/{vaultConfig,noteContent,queries}*`, `src/__tests__/services/{mcpClientConfig,cliInstall}.test.ts`, `src/__tests__/features/cliCommands.test.ts`; `npm run lint:all`, `npm test`, `npm run gate`, `npm run docs:build`.

## Files

| File | Role |
| --- | --- |
| `src/shared/toolRegistry.ts`, `toolRegistryModel.ts`, `toolRegistryCoreCapabilities.ts`, `toolRegistryExtrasCapabilities.ts` | Canonical 27-capability registry, types/tools helpers and data |
| `src/shared/toolCatalog.ts`, `scripts/generate-lm-tools.js` | Derived LM catalog and package contributions |
| `scripts/generate-tool-docs.js`, `docs/site/04.ai/02.agent-tools-and-cli.md`, `03.cli.md` | Generated canonical docs listing and CLI guide |
| `src/cli/help.ts`, `program.ts`, `parseArgs.ts`, `errors.ts`, `assets.ts`, `mcp.ts`, `mcpTypes.ts` | Generated CLI help/program and derived MCP tools |
| `src/shared/{markdownLinter,syntaxRegistry,iconCatalog}.ts`, `src/core/graph/{validateMarkdown,toolProbe,uvRuntime,diagramCli,cliDiagramChecks,writeToolFs}.ts` | CLI-safe shared core helpers |
| `src/core/graph/{queries/*,writeTools.ts,noteContent.ts}`, `src/features/llm/languageModelTools.ts` | Parity additions, dry-run, context, vault-wide comments, mtime guards |
| `src/services/{mcpClientConfig,cliInstall,toolProbe,uvRuntime,diagramCli}.ts`, `src/features/cliCommands.ts`, `package.json` | MCP provider, Factory/Devin clients, CLI assets |
| Tests/parity | listed under Testing |
| `specs/247-canonical-tool-registry/*` | Spec, plan, tasks, checklist, cost, review, evidence |
