# Feature Specification: cli-agent-surface

**Spec**: `217-cli-agent-surface`
**Mockup**: `(manual)`
**Created**: 2026-12-24
**Status**: Implemented (2026-12-24)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Make Flow's agent surface competitive with Tolaria: ship `flow` on the user `PATH` when the extension installs/updates, make the CLI usable by external agents without editing vault settings, and expose the same engine to any MCP client through `flow mcp` plus a consent-driven registration command.
- **Scope**: comparison assessment (`assessment.md`); vscode-free CLI install service + activation auto-install + `Flow: Install flow CLI` command + Doctor check; CLI changes (`doc` content/mtime, always-on CLI full-text index, non-zero exits for missing/ambiguous notes, `update-note`/`append-note` with mtime guard/atomic writes/dry-run); `flow mcp` stdio JSON-RPC adapter; `Flow: Connect agents (MCP)` client config registration; ADR and docs updates.
- **Assumptions / exclusions**: CLI launcher prefers `node` on `PATH` and falls back to the editor runtime with `ELECTRON_RUN_AS_NODE=1`; `PATH` changes target the user scope (`HKCU` user Path on Windows, shell profile line on POSIX); MCP client registration runs only from the explicit command (consent), never on activation; registration covers Claude Code, Cursor, OpenCode and a generic `mcpServers` file; VS Code's own MCP provider and a UI picker are out of scope; semantic search/diagram/icon/editor-context CLI parity and npm publishing are out of scope.
- **Confirmed paraphrase (owner, 2026-12-24)**: auto-install a `flow` shim on activation plus a repair command; fix the agent blockers rather than rebuild from scratch; add a stdio MCP adapter with client registration. Owner approved the plan for spec 217.

## Approaches considered

- **CLI availability**: extension copies `dist/cli/{flow.cjs,sql-wasm.wasm}` to a stable per-user Flow home folder, writes `flow`/`flow.cmd` shims in `<Flow home>/bin` and adds that folder to the user `PATH`. Chosen over `npm publish flow-md-cli` (requires publishing credentials and a separate npm install) and over only extending `install.sh`/`install.ps1` (Marketplace installs never run those scripts).
- **MCP transport**: implement `flow mcp` as a minimal newline-delimited JSON-RPC 2.0 stdio loop in `src/cli/mcp.ts` that calls the existing CLI command runner, so MCP tool behaviour cannot drift from the CLI. Chosen over restoring a separate server engine (rejected by ADR 0023) and over adding `@modelcontextprotocol/sdk` as a runtime dependency (not needed for the initialize/tools/list/tools/call subset).
- **Body writes**: add `updateNoteContent`/`appendNoteContent` to `src/core/graph/noteContent.ts` (beside `writeTools.ts`, which is at the 800-line limit) using temp-file + rename atomic writes and optional `expectedMtime`. Chosen over putting raw file editing in the CLI adapter (writes stay in the shared engine like ADR 0023 requires).
- **MCP client registration**: explicit `Flow: Connect agents (MCP)` QuickPick + modal confirmation, editing only Flow's entry with `jsonc-parser` `modify`/`applyEdits`. Chosen over writing configs on activation (ADR 0016: activation never writes without consent).

## Problem

Flow's headless CLI is a developer build that is never installed on `PATH`, cannot read a note's body, leaves full-text search off unless a vault setting is changed, has no safe update/append writes and no MCP integration, so external agents (Claude Code, Cursor, OpenCode) cannot discover or use it the way they use Tolaria's bundled, auto-registered MCP server.

## User scenarios

- As a Flow user, I install or update the extension and open a new terminal; `flow help` works without cloning the repo or building the CLI.
- As a Claude Code/Cursor/OpenCode user, I run `Flow: Connect agents (MCP)` once and my agent gets Flow's vault tools with paths confined to the vault I pass.
- As an agent, I call `flow doc <note>` and get the note body, or `flow search <query>` and get matches on a fresh vault with default settings.
- As an agent, I update or append a note with an expected mtime and get a refusal instead of overwriting a concurrently edited file.
- As a user, I can see in Doctor whether the CLI is installed and on `PATH`, and repair it from the Command Palette.

## Requirements

- **FR-001**: On extension activation, copy the bundled CLI (`flow.cjs` and `sql-wasm.wasm`) to `<Flow home>/cli/` and install `flow`/`flow.cmd` launchers in `<Flow home>/bin/`, refreshing when the extension version or launcher content changes.
- **FR-002**: Add `<Flow home>/bin/` to the user `PATH` once when missing (user registry `Path` on Windows, a marked `export PATH=...` line in the user's shell profile on POSIX); re-running install is idempotent.
- **FR-003**: Provide `Flow: Install flow CLI` to install/repair and report the launcher/bin/PATH status, and register a Doctor check for CLI installation.
- **FR-004**: `flow doc <note>` includes the note's raw `content` and `mtimeMs` when found.
- **FR-005**: The CLI index always stores search bodies so `flow search` works without editing `.vscode/settings.json`; `doc` can return content on a fresh vault.
- **FR-006**: `flow update-note <note>`, `flow append-note <note>` and `flow new-note <path>` accept content from `--content`, `--from-file` or `--stdin` (update/append; `new-note` also `--type` for default frontmatter), support `--dry-run` and (update/append) `--expected-mtime <ms>`, write atomically inside the workspace, and refresh the cache after writing.
- **FR-007**: Missing or ambiguous notes for `doc`, `comments`, `neighbourhood`, `blast` and `suggest` exit with code 1 (still printing the JSON result), and errors keep a non-zero exit code.
- **FR-008**: `flow mcp` runs a stdio MCP server exposing Tolaria-compatible primary tools (`search_notes`, `get_vault_context`, `list_vaults`, `attach_vault`, `get_note`, `create_note`, `update_note`, `append_to_note`) plus Flow's graph/linking extras, with optional `workspace`/`vaultPath`; CLI help documents it.
- **FR-009**: `Flow: Connect agents (MCP)` lets the user pick Claude Code, Cursor, OpenCode and/or generic `mcpServers` configs after confirmation, writes only Flow's entry, and preserves existing JSONC/comments.
- **FR-010**: Update the docs site CLI page, README, CLI help, ADR 0023/0016 and add ADR 0037; add `assessment.md`.

## Clarifications

- Owner (2026-12-24): auto-install a `flow` shim on activation plus a command; fix agent blockers rather than rewrite; add stdio MCP adapter and registration.

## Acceptance criteria

- **AC-001** (FR-001, FR-002): Jest service tests verify shim contents for Windows/POSIX, version-gated copy, idempotent PATH planning, and install into a temp Flow home.
- **AC-002** (FR-003): Command registration tests and Doctor check cover installed, missing, and not-on-PATH states.
- **AC-003** (FR-004, FR-005): CLI Jest test asserts `doc` returns file content/mtime and `search` returns results with default settings.
- **AC-004** (FR-006): CLI Jest test covers `update-note`/`append-note` success, dry-run, `--from-file`/`--stdin`, path refusal, and `expectedMtime` refusal leaving the file untouched.
- **AC-005** (FR-007): CLI Jest test asserts exit code 1 for missing and ambiguous notes while JSON output remains available.
- **AC-006** (FR-008, FR-009): MCP handler tests cover `initialize`, `tools/list` (Tolaria + Flow tool names), `tools/call` read/write including Tolaria contracts and vault session tools, and config tests cover entry shape, JSONC preservation and invalid-config refusal.
- **AC-007** (FR-010): `lint:docs`, `lint:specs`, `lint:adr-catalog`, focused Jest, `flow-review`, and `npm run gate` pass.

## Out of scope

- Semantic search, diagram validation/rendering, icon search and editor-context CLI/MCP tools.
- npm package publishing (`flow-md-cli`), installer-script CLI shims, and a VS Code MCP definition provider.
- A GUI MCP setup panel; registration is a Command Palette flow.

## Testing

- Layer: Jest service/CLI tests plus architecture/doc lints (`harness/docs/TESTING.md`).
- Proof: `npm test -- src/__tests__/cli/cli.test.ts src/__tests__/cli/mcp.test.ts src/__tests__/services/cliInstall.test.ts src/__tests__/services/mcpClientConfig.test.ts src/__tests__/features/cliCommands.test.ts`; `npm run lint:docs`, `npm run lint:specs`, `npm run lint:adr-catalog`; `flow-review`; `npm run gate`. Map AC-001..AC-007 to these checks.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/217-cli-agent-surface/{spec,plan,tasks,checklist}.md` | Feature documentation |
| `specs/217-cli-agent-surface/assessment.md` | Flow CLI vs Tolaria comparison and verdict (included above) |
