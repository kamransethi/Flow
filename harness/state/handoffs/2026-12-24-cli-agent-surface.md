# 2026-12-24 - cli-agent-surface

Fixed Flow's CLI availability and agent surface after comparing it with Tolaria: the extension now installs a stable CLI copy and `flow`/`flow.cmd` shims under the Flow home folder, adds the bin folder to the user PATH, exposes `Flow: Install flow CLI` and a Doctor check, and auto-refreshes on activation. The CLI now returns note `content`/`mtimeMs` in `doc`, always stores search bodies, exits 1 for missing/ambiguous notes, and supports atomic `update-note`/`append-note` with `--expected-mtime`. Added `flow mcp` (minimal stdio JSON-RPC over the CLI runner) and consent-gated `Flow: Connect agents (MCP)` for Claude Code, Cursor, OpenCode and generic `mcpServers` configs. Assessment is in `specs/216-cli-agent-surface/assessment.md`; ADR 0037 records the decisions and amends ADR 0016/0023. Out of scope: semantic/diagram/icon CLI parity and npm publishing.

## State / Decisions

- `src/services/cliInstall.ts` owns shim/PATH install (vscode-free, injected seams); Windows user PATH via PowerShell `captureStdout`, POSIX marked profile line.
- `src/services/mcpClientConfig.ts` edits only the `flow` entry with `jsonc-parser`, never on activation.
- `src/core/graph/noteContent.ts` keeps atomic writes in the shared engine; `flow mcp` reuses `runCli` so CLI and MCP cannot drift.
- Tests: new Jest suites for install, commands, config, MCP, note content plus extended CLI tests; all focused suites passed.
