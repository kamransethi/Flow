# Implementation Plan: canonical-tool-registry

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

Create one pure registry of 27 capabilities and derive all four surfaces from it. Move host-agnostic validation/diagram/markdown helpers into `src/shared/` and `src/core/graph/` so the CLI and MCP can call the same engine. Delete Tolaria duplicate MCP tools and legacy aliases; add the missing LM writes and `dry_run` across writes; add vault-wide comments and `unified create_note`; generate CLI help, MCP specs, LM catalog/package contributions and the docs region; then parity tests, review, gate and docs build.

## Architecture and contracts

- **Registry**: `src/shared/toolRegistry.ts` re-exports `Capability` types/constants and combines `CORE_CAPABILITIES` + `EXTRA_CAPABILITIES` (`toolRegistryCoreCapabilities.ts`, `toolRegistryExtrasCapabilities.ts`, `toolRegistryModel.ts`) to stay under 800 lines. JSON-schema-shaped `ToolProperty`/`ToolInputSchema`; no vscode, no zod.
- **Layers**: `src/shared/` pure; `src/core/graph/` vscode-free engine; `src/cli/` imports only cli/core/shared; services re-export moved helpers; features/llm registers LM handlers.
- **CLI**: `program.ts` generic flag/positional mapping from registry schema; `help.ts` generated overview + per-command; `CliUsageError` → exit 2; pure commands skip workspace; content channels map to `content`; assets resolved from `dist` or installed CLI dir.
- **MCP**: `tools/list` from registry; shared tools translate canonical args to CLI `--flag=value --json`; `flow_attach_vault`/`flow_list_vaults` are session handlers (with doc counts); `workspace` only.
- **LM**: `toolCatalog.ts` derived; 23 handlers; writes accept `dry_run` and skip confirmation when previewing; confirmations for seven writes.
- **Docs**: generator replaces region between markers in `02.agent-tools-and-cli.md`; `lint:tool-docs` in `lint:all`; `03.cli.md` links in.
- **Install**: `contributes.mcpServerDefinitionProviders` + feature-detected `vscode.lm.registerMcpServerDefinitionProvider`; Factory/Devin config paths; `cliInstall` copies side bundles/icons.

## Risks and out of scope

- Full gate (build, lint, Jest, Playwright/E2E smoke, visual due `src/shared`) and docs build must run on the branch tree; finish/merge/push/deploy are Pepper's step after landing.
- Doc-lint ignores added on historical spec lines that mention the deleted `src/cli/mcpTolaria.ts` (records of earlier specs; intentional). <!-- lint-docs-ignore -->
- Existing `sheetHandler` timing test may be flaky under full-run load; verify isolated vs full run and record as residual only if pre-existing.

## Files and layers

See `spec.md § Files`; tests per `spec.md § Testing`.
