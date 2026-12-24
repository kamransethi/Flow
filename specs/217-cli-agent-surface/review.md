# Review — spec 217 cli-agent-surface

- **Scope**: branch `cli-agent-surface` working tree against base `ece3c0785a4fdeb63ca417ce773247f314d4bc00` (35 changed/new files).
- **Reviewer**: independent general subagent (read-only; bounded ~35 calls), plus a bounded fix verification pass.
- **Files inspected**: `src/services/cliInstall.ts`, `src/features/cliCommands.ts`, `src/services/mcpClientConfig.ts`, `src/core/graph/noteContent.ts`, `src/cli/mcp.ts`, `src/cli/program.ts`, `src/cli/help.ts`, `src/cli/main.ts`, `src/cli/parseArgs.ts`, `src/cli/workspace.ts`, `package.json`, `package.nls.json`, `docs/adr/0037-cli-path-and-mcp.md`, `docs/adr/0016-host-agent-mcp-and-ai.md`, `docs/adr/0023-headless-vault-engine-and-cli.md`, new Jest suites, docs/README/CHANGELOG.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| high | `src/cli/mcp.ts`: values passed as `--flag value` and positionals could start with `--`, so YAML frontmatter and dash-prefixed queries/notes failed in MCP calls. | Fixed: `valueFlag` emits `--flag=value`; `callTool` inserts `--` before positionals using `POSITIONAL_ARGS`; tests cover frontmatter update and `--dash` search. |
| high | `src/services/mcpClientConfig.ts`: temp+rename lost restrictive modes (e.g. `0600`) of existing MCP configs. | Fixed: `writeAtomic` copies the existing file mode onto the temp file before rename; test covers `0600` preservation. |
| medium | `src/services/cliInstall.ts`: PATH rewrite normalized/dropped raw entries and could change `REG_EXPAND_SZ` kind. | Fixed: `planPathUpdate` appends to the raw string; Windows reads/writes the registry value directly (preserving kind) and broadcasts `WM_SETTINGCHANGE` through PowerShell. |
| medium | `src/services/cliInstall.ts`: profile targets missed `.bash_profile`, `.bash_login` and fish. | Fixed: added both bash login files and fish config handling with fish-native `set -gx PATH`; tests cover real `.bash_profile` and fish writes. |
| medium | `src/services/cliInstall.ts`: shim trusted any `node` on PATH. | Fixed: shims check `process.versions.node` major >= 20 before using Node and fall back to the editor runtime otherwise. |
| medium | `src/core/graph/noteContent.ts`: mtime guard check-then-rename race. | Narrowed: the guard is re-checked immediately before rename after the temp write. A tiny concurrent-write window remains without OS file locking; documented as residual risk. |
| low | `src/core/graph/noteContent.ts`: atomic replace reset note permissions. | Fixed: preserves existing mode. |
| low | `src/cli/help.ts`: `comments` help said missing notes exit 0. | Fixed: says exit 1. |
| medium | AC-002 test gap: no Doctor/activation/version-bump/profile tests. | Fixed: added Doctor states, activation auto-install, version-bump recopy, real profile/fish tests. |
| low | `src/features/cliCommands.ts`: MCP connect ran install/PATH writes before consent. | Fixed: install/PATH runs only after QuickPick + confirmation; test asserts cancel does not install. |
| low | `src/services/cliInstall.ts`: `inspectCli` ignored `sql-wasm.wasm`. | Fixed: installed requires `flow.cjs`, `sql-wasm.wasm` and the shim. |

## Tests run

- `npm test -- src/__tests__/core/graph/noteContent.test.ts src/__tests__/services/cliInstall.test.ts src/__tests__/services/mcpClientConfig.test.ts src/__tests__/cli/mcp.test.ts src/__tests__/features/cliCommands.test.ts src/__tests__/cli/cli.test.ts src/__tests__/cli/reviewCommentsCli.test.ts src/__tests__/extension.activatorOrder.test.ts src/__tests__/architecture/commandContributions.test.ts src/__tests__/architecture/packageNls.test.ts` — passed before the fix additions (10 suites / 55 tests); focused re-run after fixes passed 7 suites / 42 tests (noteContent, cliInstall, mcpClientConfig, mcp, cliCommands, cli, reviewCommentsCli).
- `npm run typecheck`, `npm run lint`, `npm run lint:all` (as applicable), `npm run build:debug` — passed before fixes; re-run by the gate.
- Full gate: see `tasks.md` T010 and the final gate stamp.

## Fix verification

- Independent bounded re-review (read-only, ~15 calls): all five re-review items fixed; verdict "fixed / no blocking findings". It noted the Windows PowerShell raw-Path/registry-kind path is code-verified only, so a raw-value `planPathUpdate` assertion was added.

## Residual risk

- Windows PATH registry write and `WM_SETTINGCHANGE` broadcast are covered by pure logic tests but not by a live registry test in this environment; manual verification on Windows is still the proof for the persisted Path value.
- MCP config registration targets the documented paths for Claude Code, Cursor, OpenCode and generic `mcpServers`; client-specific schema changes upstream can break a client until the registry is updated.
- The note mtime guard is check-then-rename, not an OS-level lock; a write landing in the narrow window between the final check and rename can still be overwritten.
