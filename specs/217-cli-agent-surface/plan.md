# Implementation Plan: cli-agent-surface

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-24

## Approach

- Reuse the bundled `dist/cli/{flow.cjs,sql-wasm.wasm}` and `getFlowHomeDir()` to install a stable CLI copy, write `flow`/`flow.cmd` shims, and plan user `PATH` edits in a vscode-free service with injected platform/env/home for tests.
- Keep writes in the shared engine: add `src/core/graph/noteContent.ts` for atomic `updateNoteContent`/`appendNoteContent` with optional `expectedMtime`; CLI `doc` reads content through `resolveInsideWorkspace`.
- Implement `flow mcp` as a minimal newline-delimited JSON-RPC 2.0 stdio server that maps MCP tools onto the existing `runCli` command runner, keeping CLI and MCP behaviour identical. Make Tolaria's MCP tool names/contracts the primary surface (`search_notes`, `get_vault_context`, `list_vaults`, `attach_vault`, `get_note`, `create_note`, `update_note`, `append_to_note`) and add Flow's graph/linking tools as extras on top; Tolaria's desktop-only UI/Git lifecycle tools are out of scope for the CLI runtime.
- Register MCP clients from an explicit VS Code command using `jsonc-parser` `modify`/`applyEdits` through a vscode-free config service.

## Architecture and contracts

- Host services (`src/services/cliInstall.ts`, `src/services/mcpClientConfig.ts`) stay vscode-free; the feature (`src/features/cliCommands.ts`) owns VS Code commands, notifications and activation. Registered in `src/features/activation/commands.ts` and `FEATURE_ACTIVATORS` order test.
- CLI (`src/cli/`) imports only `src/cli/`, `src/core/graph/`, `src/shared/` (ADR 0023 boundary). No new runtime dependency.
- `CliIo` gains an optional `readStdin` seam for tests; `main.ts` wires real stdin and dispatches `flow mcp`.
- ADR 0037 records the CLI PATH install and MCP adapter; ADR 0023 and 0016 are amended.

## Files and layers

- `src/services/cliInstall.ts` + `src/__tests__/services/cliInstall.test.ts` (Jest).
- `src/features/cliCommands.ts` + `src/features/activation/commands.ts` + `src/extension.ts` + `src/__tests__/features/cliCommands.test.ts` + activator order test.
- `src/services/mcpClientConfig.ts` + `src/__tests__/services/mcpClientConfig.test.ts`.
- `src/cli/program.ts`, `src/cli/help.ts`, `src/cli/parseArgs.ts`, `src/cli/workspace.ts`, `src/cli/vaultCache.ts`, `src/cli/main.ts`, `src/cli/mcp.ts`, `src/cli/mcpTypes.ts`, `src/cli/mcpTolaria.ts` + `src/__tests__/cli/cli.test.ts`, `mcp.test.ts`, `reviewCommentsCli.test.ts`. <!-- lint-docs-ignore -->
- `src/core/graph/noteContent.ts` + `src/__tests__/core/graph/noteContent.test.ts`.
- `package.json`, `package.nls.json`, `docs/site/04.ai/02.agent-tools-and-cli.md`, `README.md`, `CHANGELOG.md`, ADRs, spec files.

## Risks and out of scope

- Writing outside the workspace (PATH/profile/config) is trust-sensitive: only Flow's own bin dir, its own marked profile line, and its own MCP entry are touched; review with `flow-review`.
- Windows PATH edits use the user registry via PowerShell through `captureStdout`; if it fails, install still writes the shim and reports the manual PATH path.
- Out of scope: semantic/diagram/icon CLI parity, npm publish, installer scripts, VS Code MCP provider, GUI setup panel.
