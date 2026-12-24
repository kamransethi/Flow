---
id: "0023"
title: "Headless vault engine shared by the editor and CLI"
status: active
date: 2026-12-20
amends: ["0003", "0016"]
amendedBy: ["0037"]
---

# ADR 0023 — Headless vault engine shared by the editor and CLI

## Rule

The vault engine has one implementation in `src/core/graph/`, shared by two thin adapters: the VS Code extension (`src/features/flow/`) and the Node CLI (`src/cli/`). Neither adapter owns behavior the other needs, and neither adapter imports the other.

- **Engine.** `src/core/graph/` owns parsing and indexing (`indexer.ts`, `vaultIndexer.ts`, `engineTypes.ts`), the sql.js store and JSON codecs (`database.ts`, `graphJsonCodec.ts`, `graphFileWriter.ts`, `sqlEngine.ts`, `searchBodyLoader.ts`, `graphHeadings.ts`), shared link/health rules (`linkHealth.ts`, `brokenLinkQuery.ts`, `linkHealthModel.ts`, `graphFileTypes.ts`, `pathStyle.ts`, `hashtags.ts`, wikilink/markdown rewriters), queries (`queries/`) and write operations (`writeTools.ts`, including `linkNote`, dry-run options and `resolveNoteDocumentPath`). It stays vscode-free.
- **Injected seams.** Adapters pass a `VaultEngineOptions` object (`engineOptions.ts`): `getConfig()` returns `{ fullTextSearch, linkGuardianIgnore }`, `log` receives engine messages, and `storageRoot` selects the cache. File discovery/watching stays in the adapter; both adapters share pure exclusion/config rules in `vaultConfig.ts` and the shared file-indexing loop in `vaultIndexer.ts`. Defaults in `vaultConfig.ts` mirror `SETTINGS_REGISTRY`; a test keeps them in sync.
- **VS Code adapter.** `src/features/flow/engineOptions.ts` maps `getExtensionConfig()` and `core/logger.ts` into the engine; `flowInit.ts` opens `GraphDatabase(hostEngineOptions())`; `flowIndexer.ts` discovers/filters files with VS Code APIs and calls `indexVaultFiles`. Editor settings, watchers, open-document edits, `WorkspaceEdit`, quick fixes and UI stay in `src/features/flow/`.
- **CLI adapter.** `src/cli/` parses argv, reads `.vscode/settings.json`, walks the workspace, prints JSON/summaries and maps errors to exit codes. It imports only `src/cli/`, `src/core/graph/` and `src/shared/`; never `vscode` or host features. The CLI cache lives under `getCliStorageRoot()` (Flow home `cli-storage/`, test override `FLOW_CLI_STORAGE_ROOT_OVERRIDE`), separate from the editor's `storage/` so two processes never race on `graph.json`. Snapshot/search formats and codecs are shared.
- **CLI behavior.** Commands are `index`, `overview`, `list`, `search`, `doc`, `comments`, `neighbourhood`, `blast`, `issues`/`orphans`, `unlinked`, `suggest`, `fix-link`, `add-tag`, `set-property`, `new-note`, `update-note`, `append-note`, `link` and `mcp`. Every write supports `--dry-run`; writes resolve note names in the vault, refuse escapes, never overwrite and refresh the CLI cache. `flow link` inserts `[[target#heading|alias]]` under `## Related` and is idempotent. The CLI cache always stores search bodies; `flow doc` includes raw `content` and `mtimeMs`; missing or ambiguous note reads exit 1 while still printing their JSON result; `update-note`/`append-note` write atomically with optional `--expected-mtime` (ADR 0037).
- **Install and agent adapter.** The extension installs the bundled CLI to `<Flow home>/cli/` with `flow`/`flow.cmd` shims in `<Flow home>/bin/` on the user PATH and serves `flow mcp` as a stdio MCP adapter over the same CLI runner; `Flow: Connect agents (MCP)` registers it with consent (ADR 0037).
- **Build and package.** `scripts/build-cli.js` bundles `src/cli/main.ts` to `dist/cli/flow.cjs` (plus `sql-wasm.wasm`) and writes `dist/cli/package.json` for a separate npm package; `build:debug`, `build:release` and `vscode:prepublish` include it, `scripts/verify-build.js` checks it and `bundleBudgets.js` budgets it. The extension package keeps no CLI `bin`; the extension installs its own shim.
- **Editor never spawns the CLI.** The MCP adapter, if any, wraps `src/core/graph/` like the CLI; do not restore a separate MCP server engine.

## Enforcement

- `lint:arch` rules `core-graph-boundary` (engine imports only itself, `src/shared/` and packages, never `vscode`) and `cli-boundary` (CLI imports only `src/cli/`, `src/core/graph/`, `src/shared/`, never `vscode`/features). `lint:cycles` covers both.
- Jest: `src/__tests__/cli/cli.test.ts` runs the real command program on temp vaults (read/write workflows, dry-run, freshness, settings, path refusal); `src/__tests__/cli/mcp.test.ts`, `src/__tests__/services/cliInstall.test.ts`, `src/__tests__/services/mcpClientConfig.test.ts`, `src/__tests__/features/cliCommands.test.ts` and `src/__tests__/core/graph/noteContent.test.ts` cover the CLI/MCP install surface (ADR 0037); `src/__tests__/core/graph/vaultConfig.test.ts` keeps defaults aligned with `SETTINGS_REGISTRY`; existing `features/flow` database/indexer/link-health tests continue to cover the engine path the editor uses.
- `npm run build:debug` builds the CLI; release `scripts/verify-build.js` requires `dist/cli/flow.cjs` and enforces its byte budget in `scripts/lib/bundleBudgets.js`.

## Why

The extension's queries and write tools were already shared, but indexing, link health and the sql.js store lived under `src/features/flow/` and imported VS Code settings/logging, so external agents either depended on an editor-run index or needed a parallel implementation. Moving that logic into the existing vscode-free core and passing the few differing values through a plain options object gives the editor and CLI one parser, one resolver, one index format and one write path, while each adapter keeps only its own I/O and UI. Seeding the cache separately avoids two writers clobbering `graph.json`.

## Consequences

- Settings defaults for indexed file types, hidden folders and Link Guardian ignore live in `src/core/graph/vaultConfig.ts`; changing `SETTINGS_REGISTRY` defaults means updating both (guarded by a test).
- The CLI does not implement semantic search, diagram validation/issue scanning or editor session context yet; those remain editor features or future engine work.
- CLI reads `.vscode/settings.json` best-effort; `.gitignore` filtering remains adapter-owned (CLI currently skips hidden/excluded folders and configured file types).
- A write on a large vault still opens the store and rewrites the cache; shared incremental/batch writes are the next optimization if agent write throughput matters.

## Alternatives rejected

- Make the editor import `src/cli/` or spawn the CLI binary: couples the editor to argv/stdout/exit codes, spawn latency and loses VS Code workspace APIs.
- Keep indexer/link-health copies in the CLI: drift in link resolution, broken links and write safety.
- Restore the old MCP server over an editor-built `graph.json`: depends on VS Code being open and adds a third wrapper instead of shared engine operations.
