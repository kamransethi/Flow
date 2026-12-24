# Flow CLI vs Tolaria — assessment

Date: 2026-12-24. Sources: Flow `src/cli/`, `scripts/build-cli.js`, `docs/adr/0023-headless-vault-engine-and-cli.md`, `specs/186-cli-evaluation/evaluation.md`; Tolaria repository `main` at `refactoringhq/tolaria`: `README.md`, `mcp-server/index.js`, `mcp-server/tool-service.js`, `mcp-server/agent-instructions.js`, `site/concepts/ai.md`, `docs/adr/0011`, `0119`, `0120`, `0158`, `0175`, `src-tauri/src/mcp.rs`, `src-tauri/src/mcp/opencode.rs`, `src-tauri/resources/agent-docs/AGENTS.md`. <!-- lint-docs-ignore -->

## What Tolaria ships to agents

- **One stdio MCP server**, bundled with the desktop app, auto-registered into Claude Code, Cursor, OpenCode, Antigravity and a generic `mcpServers` config. Registration is vault-neutral (resolved from Tolaria's mounted vault registry at call time), so workspace switches do not require reconnecting.
- **12 tools**: `search_notes`, `get_vault_context` (types, folders, recent notes and the vault's `AGENTS.md`), `list_vaults`, `attach_vault`, `clone_vault`, `get_note` (parsed frontmatter + content + `mtimeMs`), `create_note` (never overwrites), `update_note` (atomic replace with optional `expectedMtime` conflict guard), `append_to_note` (single append), `open_note`, `highlight_editor`, `refresh_vault`.
- **Agent guidance**: generated local product docs bundled in the app, vault `AGENTS.md` read and returned through `get_vault_context`.
- **In-app AI panel** streams local CLI agents (Claude Code, Codex, Copilot, OpenCode, Pi, etc.) with Safe/Power User permission modes, plus a direct-model chat path. External MCP setup is an explicit flow with a config snippet/copy button.

## What Flow ships to agents

- **VS Code language-model tools** (`flow_*`, 19 tools): strong graph queries and diagram/markdown validation, available only inside VS Code's agent surface.
- **Headless CLI** (`src/cli/`, ADR 0023): 17 commands over the shared vscode-free engine. It is genuinely strong at graph work: overview, list/filter, doc metadata with links/backlinks, search, review comments, neighbourhood, blast radius, broken links, orphans/unlinked, link suggestions, and conservative dry-run writes (`fix-link`, `add-tag`, `set-property`, `new-note`, `link`).
- **No MCP server**: ADR 0016 records that the old one was removed and "superseded by the headless CLI" (ADR 0023).
- **No installation path**: the CLI is only built to `dist/cli/flow.cjs` and documented as `npm install && npm run build:cli && node dist/cli/flow.cjs`. ADR 0023 explicitly says the extension package keeps no CLI `bin`. Although the VSIX ships `dist/cli/`, nothing copies it to a stable location, creates a launcher, or puts `flow` on `PATH`.
- **No agent docs or workspace guidance**: the CLI has no equivalent of `get_vault_context`, no bundled agent docs and no AGENTS.md awareness.
- **No note body reading**: `flow doc` returns metadata, tags, properties, outgoing links and backlinks, but **not the note content**. Tolaria's `get_note` returns content and `mtimeMs`.
- **Search is opt-in twice**: the CLI needs `flow.indexer.fullTextSearch: true` in `.vscode/settings.json` plus a refresh; with the default settings `flow search` returns 0 results and a note. Tolaria searches any vault out of the box.
- **No body write primitives**: no `update-note`/`append-note`; `set-property`/`add-tag` are string/frontmatter-only. Agents would fall back to raw shell edits with no conflict guard.
- **Error semantics**: missing/ambiguous notes exit 0 with `found: false`; an agent must parse payloads to know a call failed.

## Verdict

The Tolaria team's criticism is right about the **product surface**, not the engine. Flow's CLI is not broken internally (spec 186 fixed flag validation, paging, hex tags, help), but as shipped it is a developer build: not on `PATH`, no MCP path for the external agents Tolaria targets, no way to read a note's text, search off by default, no safe body writes, and quiet failures. That makes it comparatively useless for the "second brain for AI agents" use case even though its graph queries are deeper than Tolaria's.

## Gaps to close in spec 217

1. Install `flow` system-wide from the extension (stable bundled copy + launcher shim + user `PATH`), with a repair command and a Doctor check.
2. Make the CLI usable by agents without ceremony: `doc` returns body and `mtimeMs`; full-text search always indexed for the CLI cache; missing/ambiguous notes exit non-zero; add `update-note`/`append-note` with `--expected-mtime`, atomic writes and `--dry-run`.
3. Add a stdio MCP adapter (`flow mcp`) over the same engine and a consent-driven client registration command (Claude Code, Cursor, OpenCode, generic `mcpServers`), matching Tolaria's primary integration path without bringing back a separate engine. Use Tolaria's tool names and core contracts (`search_notes`, `get_vault_context`, `list_vaults`, `attach_vault`, `get_note`, `create_note`, `update_note`, `append_to_note`) as the primary surface and add Flow's graph/linking tools on top.
4. Keep deliberate exclusions: semantic search, diagram validation/rendering, icon search, editor-context tools, and npm publishing stay out until asked.
