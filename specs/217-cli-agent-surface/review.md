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

- `npm test -- src/__tests__/core/graph/noteContent.test.ts src/__tests__/services/cliInstall.test.ts src/__tests__/services/mcpClientConfig.test.ts src/__tests__/cli/mcp.test.ts src/__tests__/features/cliCommands.test.ts src/__tests__/cli/cli.test.ts src/__tests__/cli/reviewCommentsCli.test.ts src/__tests__/extension.activatorOrder.test.ts src/__tests__/architecture/commandContributions.test.ts src/__tests__/architecture/packageNls.test.ts` — passed before the fix additions (10 suites / 55 tests); focused re-run after the Tolaria-compatibility follow-up passed 7 suites / 46 tests (noteContent, cliInstall, mcpClientConfig, mcp, cliCommands, cli, reviewCommentsCli).
- `npm run typecheck`, `npm run lint`, `npm run lint:all` — passed before and after the follow-up (`lint:all` re-run green).
- Full gate: see `tasks.md` T010 and the final gate stamp.

## Follow-up after merge conflict (owner request)

- After the initial review, the owner asked for the MCP surface to match Tolaria's tool names and contracts as the primary interface, with Flow's features added on top. Added `src/cli/mcpTypes.ts`, `src/cli/mcpTolaria.ts`, `createNoteWithContent` in `src/core/graph/noteContent.ts`, and `new-note --content/--from-file/--stdin/--type`; replaced Flow's create/update/append MCP tools with Tolaria's `search_notes`, `get_vault_context`, `list_vaults`, `attach_vault`, `get_note`, `create_note`, `update_note`, `append_to_note` while keeping Flow's graph/linking tools. <!-- lint-docs-ignore -->

### Follow-up review findings

| Severity | Finding | Resolution |
| --- | --- | --- |
| medium | `vaultPath` bypassed the `attach_vault` guard and accepted filesystem roots. | Fixed: explicit `vaultPath`/`workspace` must be the cwd, `FLOW_WORKSPACE_PATH` or an attached vault (realpath compare); `attach_vault` rejects filesystem roots and non-directories. Tests cover inactive and nested vaults. |
| medium | `get_vault_context` scanned the filesystem itself, ignoring Flow exclusions and counting `AGENTS.md` as a note. | Fixed: uses the shared CLI index (`ensureIndexed` + `readVaultState`), filters `.md`/`.markdown` notes while excluding `AGENTS.md`/`CLAUDE.md`, and derives types/folders/recent notes from indexed documents. |
| low | Workspace not validated; missing path silently returned empty context. | Fixed: `resolveWorkspace` validates directory existence with `realpath` and throws clearly. |
| low | `defaultActiveVaults` did not realpath, so symlinked/case-different paths could attach twice. | Fixed: `defaultActiveVaults` and `attach_vault` normalize with `realpathSync`. |
| low | `create_note` path validation, error reporting and duplication. | Fixed: rejects trailing separators/non-Markdown extensions, reports real write errors except `EEXIST`, and the MCP handler now delegates default title/type content to `new-note --type` (no duplicated template). Tests cover traversal and CLI `--content`/`--type`/dry-run. |
| low | Update/append schema omitted `dry_run`/`expectedMtime`; `isInside` used a naive `..` check. | Fixed: schemas expose `dry_run` and `expectedMtime` on both writes; `isInside` checks path segments. |
| low | `get_note` trims body (not byte-exact around leading/trailing whitespace) and BOM frontmatter falls back to whole content. | Deferred: matches Tolaria's trimmed `content` contract; `update_note` accepts full replacement content and `mtimeMs` guard still protects stale writes. |
| low | `str`/`requiredString` duplication and schema-shape pinning against upstream Tolaria. | Deferred: small helpers stay local to the CLI tool mapper; Tolaria contracts are covered by `mcp.test.ts` fixtures for the fields Flow commits to. |

## Fix verification

- Independent bounded re-review (read-only, ~15 calls): all five re-review items fixed; verdict "fixed / no blocking findings". It noted the Windows PowerShell raw-Path/registry-kind path is code-verified only, so a raw-value `planPathUpdate` assertion was added.

## Residual risk

- Windows PATH registry write and `WM_SETTINGCHANGE` broadcast are covered by pure logic tests but not by a live registry test in this environment; manual verification on Windows is still the proof for the persisted Path value.
- MCP config registration targets the documented paths for Claude Code, Cursor, OpenCode and generic `mcpServers`; client-specific schema changes upstream can break a client until the registry is updated.
- The note mtime guard is check-then-rename, not an OS-level lock; a write landing in the narrow window between the final check and rename can still be overwritten.

## Usability review follow-up (2026-12-24)

A fresh bounded review subagent exercised every CLI command and all 23 MCP tools in an isolated sandbox
(`C:\Users\DK\AppData\Local\Temp\opencode\cli-review`, isolated `LOCALAPPDATA` cache). Full evidence is kept in
[cli-usability-review.txt](cli-usability-review.txt).

| Severity | Finding | Resolution |
| --- | --- | --- |
| high | BOM-prefixed notes: `add-tag`/`set-property` prepended a second frontmatter block; MCP `get_note` returned empty frontmatter. | Fixed in `frontmatterLines.ts` (BOM split/join keeps the BOM at file start) and `parseNote` (`mcpTolaria.ts`); core and CLI tests cover BOM notes with existing frontmatter. | <!-- lint-docs-ignore -->
| high | MCP active-vault guard applied to Tolaria tools only; `flow_*` tools read/wrote any path and disagreed on `vaultPath` vs `workspace`. | Fixed with one shared `resolveWorkspace` in `mcpTypes.ts` for both tool families: explicit vault must be active, `vaultPath` wins, and all CLI-mapped tools pass the resolved workspace. Tests cover outside paths on read/write tools and both-keys precedence. |
| medium | `list --property` case-sensitive despite help; missing paging fields on `unlinked`. | Fixed in `listDocs` (case-insensitive key match returning the matched value) and `findUnlinkedDocs` (`limit`/`offset`). |
| medium | MCP `attach_vault` accepted a folder nested inside the cwd vault; `list_vaults` dropped the cwd vault and labels. | Fixed: default active vaults include the default cwd/`FLOW_WORKSPACE_PATH` vault, attach labels are stored in the active vault map, and nesting checks include the default vault. |
| medium | Implicit-cwd guard accepted a container with root `.md` files and indexed nested vaults. | Fixed: `isLikelyVaultRoot` rejects a folder whose child directory carries vault markers (`.git`/`.vscode`/`.flow`). |
| medium | `flow mcp` silently ignored arguments. | Fixed: `parseMcpArgs` supports `--workspace`/`--workspace=` and `--help`, rejects unknown args and missing/non-directory workspaces with exit 1; documented in help/docs. |
| medium | Missing write targets reported "must be a Markdown note"; template basenames failed. | Fixed: `resolveNoteDocumentPath`/`linkNote` report "not found" while preserving outside-workspace errors; `new-note --template` resolves note basenames and rejects mixing template with content flags. |
| low | Fresh `index` claimed to reindex; malformed settings silently ignored; raw EPERM; extra positionals ignored; dash-value hint missing; `--from-file` cwd-relative; undocumented flags/aliases; MCP types not validated; path `.`/`..` produced odd errors. | Fixed: `reindexed` result and honest message, stderr warning for malformed settings, friendly read-only write error, positional limits, parser hint plus help note, workspace-relative `--from-file`, documented `--include`/`--query`/`--kind`/`neighbors`, MCP schema type checks, and `.`/`..` file validation. |

### Follow-up review results

- Independent bounded review of `703e675..c93e058` found one blocking medium and five lows:
  - blocking medium: MCP default cwd vault seeded without the implicit-vault plausibility guard, so a container cwd still indexed nested folders; fixed by `defaultActiveVaults` using `readWorkspaceSettings` + `isLikelyVaultRoot` for implicit cwd, keeping empty shared maps, and refusing vault-requiring tools until `attach_vault` succeeds.
  - lows fixed: `hasOwnProperty` property matching; `linkNote` keeps non-Markdown source errors for existing/extensioned files; `search_notes` uses the attached label; malformed-settings warnings threaded through MCP; Tolaria write guard tests added.
- Independent bounded re-review of `c93e058..7b1f7cb` verdict: "no blocking findings"; three remaining lows fixed in `0b4a104` (explicit env vault settings warning, extensionless existing non-Markdown `linkNote` source, missing explicit env vault warning).
- Release-note risk: `--from-file` now resolves relative paths from the workspace instead of cwd (absolute paths unchanged); documented in help and the docs site.

## Usability fixes verification

- Focused Jest: `src/__tests__/cli/{mcp,usability,cli}.test.ts`, `src/__tests__/core/graph/{noteContent,writeToolsAddTag,writeToolsSafety,vaultOps}.test.ts` plus CLI install/config/commands/review-comment suites — 11 suites / 74 tests passed before the follow-up review; after final lows, 7 focused suites / 55 tests passed.
- Added `src/core/graph/frontmatterLines.ts` (BOM-safe split/join and YAML scalar helper) to keep `writeTools.ts` within the 800-line limit.
- Full gate: see `tasks.md` T013 and the final gate stamp.
