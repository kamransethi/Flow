# 2026-12-24 - cli-usability-fixes

Fixed the high/medium/low findings from an independent sandbox usability audit of spec 217's CLI and MCP surfaces: BOM notes now keep their BOM and edit existing frontmatter instead of duplicating it (shared `frontmatterLines.ts`; MCP `get_note` parses BOM frontmatter); all 23 MCP tools share one active-vault guard and `vaultPath` precedence (`mcpTypes.ts`), attach labels persist and `list_vaults` includes the default cwd/env vault; `flow mcp` parses `--workspace` and rejects unknown args; implicit-cwd vaults refuse container folders with nested vault markers; missing write targets report "not found" and template basenames resolve; `list --property` is case-insensitive; `index` reports `reindexed`; malformed settings warn on stderr; read-only writes get a friendly error; extra positionals, dash-value hints, workspace-relative `--from-file`, documented flags/aliases, `unlinked` paging, MCP arg type validation and `--template` + content conflicts are fixed.

## State / Decisions

- Sandbox report retained at `specs/217-cli-agent-surface/cli-usability-review.txt`; findings and independent review rounds recorded in `specs/217-cli-agent-surface/review.md`.
- MCP default vault validation reuses `readWorkspaceSettings` + `isLikelyVaultRoot` from `src/cli/workspace.ts`; when cwd is not a plausible vault, the session starts with zero active vaults and tools require `attach_vault`.
- Shared active vault map is preserved even when empty across `runMcpServer` calls; `handleMcpMessage` direct calls without a map derive a fresh default.
- `--from-file` now resolves relative to the workspace (release-note risk); absolute paths unchanged.
- Out of scope: root-drive scan performance, real concurrent-write race, Tolaria UI tools, live PATH/MCP registration testing.
