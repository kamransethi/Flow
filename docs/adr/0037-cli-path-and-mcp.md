---
id: "0037"
title: "CLI on PATH and stdio MCP adapter"
status: active
date: 2026-12-24
amends: ["0016", "0023"]
---

# ADR 0037 — CLI on PATH and stdio MCP adapter

## Rule

**CLI on PATH.** The extension installs the bundled CLI and a launcher shim on the user's PATH so `flow` works from any terminal after installation, and refreshes it when the extension updates.

- `src/services/cliInstall.ts` copies `dist/cli/flow.cjs` and `dist/cli/sql-wasm.wasm` from the extension into `<Flow home>/cli/` (guarded by a `version` marker plus a comparison of the installed and bundled sha256 hashes so same-version bundle changes refresh too), writes `flow` (and `flow.cmd` on Windows) into `<Flow home>/bin/`, and adds that folder to the user PATH once. The POSIX launcher runs `node` when it is version 20 or newer and falls back to the editor runtime with `ELECTRON_RUN_AS_NODE=1`; the Windows launcher does the same.
- Windows reads and writes the user Path registry value directly through PowerShell and `captureStdout`, preserving the raw value and its `REG_EXPAND_SZ`/`REG_SZ` kind, then broadcasts `WM_SETTINGCHANGE`; macOS and Linux append one marked `# Flow CLI` line to the existing shell profiles (including `.bash_profile`/`.bash_login` and the fish config using `fish_add_path`-compatible `set -gx PATH` syntax), or `~/.profile` when none exist. A failed PATH edit never fails the install: the shim is written and the result explains the manual step.
- `cliCommandsActivator` runs `installCli` on activation and logs only; `Flow: Install flow CLI` repairs and reports; the `flow-cli` Doctor check reports installed/on-PATH status.
- `scripts/build-cli.js` injects `__FLOW_CLI_VERSION__` (package version) and `__FLOW_CLI_BUILD__` (git short SHA at build time, `FLOW_CLI_BUILD` override, fallback `dev`; release-script builds run before the release commit exists, so the SHA is the pre-release parent commit unless `FLOW_CLI_BUILD` is set); `flow --version`/`-V` prints `flow <version> (build <build>)` (or `{ version, build }` with `--json`) and `flow mcp` initialize reports the same CLI version. Help documents working flags and examples, `flow help --help` works, unknown commands/flags get did-you-mean plus usage hints with one consistent `Unknown flag` wording, errors exit 1 with `{ error }` JSON on stderr, and `flow comments` uses the `file` key for found, missing and ambiguous results (spec 229).
- The CLI cache always stores full-text bodies, `flow doc` includes raw `content` and `mtimeMs`, `new-note` accepts full content or type defaults, `update-note`/`append-note` live in `src/core/graph/noteContent.ts` (atomic temp+rename preserving the file mode, optional `expectedMtime` re-checked immediately before the rename), and missing/ambiguous note reads exit 1 while still printing JSON.
- `inspectCli` requires `flow.cjs`, `sql-wasm.wasm` and the shim before reporting installed.

**Stdio MCP adapter (spec 247).** `flow mcp` serves 24 tools generated from `src/shared/toolRegistry.ts` as a minimal newline-delimited JSON-RPC 2.0 MCP server (`initialize`, `ping`, `tools/list`, `tools/call`) over `runCli`, with an optional `workspace` argument on every vault tool.

**`flow doctor` (spec 248).** The CLI diagnostic reuses the Settings Doctor's tool detection through shared vscode-free core helpers (`src/core/graph/doctorTools.ts`, `doctorReport.ts`, `chromeExecutable.ts`, `cliStatus.ts`) and adds a read-only `doctor` capability on CLI, MCP and LM: a human table by default, a versioned JSON report (`schemaVersion: 1`) with per-OS fixes, exit `0` when core checks (Flow CLI, Node >= 22, git) pass and `1` only when a core check fails; optional tools only warn. It never installs tools and has no `--fix`.

- Tool names, descriptions, input schemas and annotations come from the canonical registry; every shared tool delegates to the same CLI command (flags passed as `--flag=value`, so values beginning with `--` stay valid). Only `flow_attach_vault` and `flow_list_vaults` are session-scoped MCP handlers. The old Tolaria duplicate tools and the earlier `flow_*` spellings are removed with no aliases.
- `src/cli/mcpTypes.ts` holds the shared types/helpers, `src/cli/mcp.ts` holds the tool list from the registry, schema validation and the request loop. It adds no runtime dependency and never imports `vscode`.
- `Flow: Connect agents (MCP)` (explicit Command Palette flow, never activation; installs/repairs the CLI only after confirmation) edits Flow's `flow` entry in Claude Code (`~/.claude.json`), Cursor (`~/.cursor/mcp.json`), OpenCode (`<config>/opencode/opencode.json`), Factory AI (`~/.factory/mcp.json`), Devin Desktop (`~/.config/devin/mcp_config.json`) and the generic `~/.config/mcp/mcp.json` through `src/services/mcpClientConfig.ts` (`jsonc-parser` modify/applyEdits, atomic write, refuses invalid JSON). VS Code/Copilot Chat gets Flow through `contributes.mcpServerDefinitionProviders` (`flow.mcp`) and `vscode.lm.registerMcpServerDefinitionProvider` when the host API is available. <!-- lint-docs-ignore -->
- Registered entries run the editor executable with `[flow.cjs, "mcp"]` and `ELECTRON_RUN_AS_NODE=1`; no workspace is pinned. `flow mcp` locates side bundles and icons beside the installed CLI copy (`cliInstall.ts` copies them with `flow.cjs`). <!-- lint-docs-ignore -->

## Enforcement

- Jest: `src/__tests__/services/cliInstall.test.ts` (shims, PATH planning, idempotent install, same-version bundle refresh, repair, status), `src/__tests__/features/cliCommands.test.ts` (command registration, install, consent-gated connect), `src/__tests__/services/mcpClientConfig.test.ts` (entry shapes, JSONC preservation, invalid-config refusal), `src/__tests__/cli/mcp.test.ts` (initialize/list/call/errors/stdio handshake, dry-run, vault-wide comments), `src/__tests__/shared/toolRegistryParity.test.ts` (registry surfaces, waivers, deleted names, generated docs, help flags), `src/__tests__/cli/cli.test.ts` (canonical commands, dry-run writes, ported diagram/icon tools, exit codes), `src/__tests__/core/graph/noteContent.test.ts` (atomic writes, mtime guard, path refusal), `src/__tests__/cli/quickWins.test.ts` (version/build, help/flags, did-you-mean/usage, JSON errors, fresh index wording, docs parity), `src/__tests__/cli/reviewCommentsCli.test.ts` and `src/__tests__/core/graph/reviewCommentsQuery.test.ts` (consistent `file` key).
- `src/__tests__/extension.activatorOrder.test.ts` keeps `cli-commands` in the activation order; `packageNls.test.ts` and `commandContributions.test.ts` cover the command contributions; `lint:arch` keeps `src/cli/` vscode-free.
- Trust boundary: writing outside the workspace (PATH/profile and other apps' MCP configs) is limited to Flow's own bin folder, its own profile marker line and its own `flow` entry; changes route through `flow-review`.

## Why

Flow's headless CLI shipped as a developer build: not on PATH, no way for Claude Code, Cursor or OpenCode to reach it, no note-body read, search off by default and no note-body writes. Tolaria's agent advantage is a bundled, auto-registered MCP server with read/write note tools. Installing a stable `flow` shim from the extension and serving `flow mcp` from the same CLI runner closes both gaps without restoring a separate MCP engine (ADR 0023) or adding a runtime dependency.

## Consequences

- `flow` updates with the extension and on same-version bundle changes (installed vs bundled hash mismatch); the stable copy lives under `<Flow home>/cli/`, separate from the per-workspace cache.
- PATH changes affect new terminals; `inspectCli` also reads the persisted user PATH/profile so Doctor does not demand a restart when the edit already landed.
- MCP clients must be restarted after `Flow: Connect agents (MCP)`; the registered command points at the IDE runtime path, and re-running the command rewrites it after a VS Code move.
- Semantic search and editor context stay on the LM surface; `index-vault` is CLI-only; npm publishing is not offered.

## Alternatives rejected (optional, one-liners)

- Publish `flow-md-cli` to npm and require a second install: adds credentials and user setup; the extension already ships the bundle.
- Restore the old standalone MCP server with its own engine: rejected by ADR 0023; duplicates parsing/indexing.
- Add `@modelcontextprotocol/sdk`: the initialize/tools/list/tools/call subset is small and the dependency is not otherwise used.
- Write MCP configs on activation: violates the consent rule in ADR 0016.
