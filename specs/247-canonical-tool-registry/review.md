# Review — Spec 247 canonical-tool-registry

- **Scope**: branch `spec-247-canonical-tool-registry`, base `origin/develop` `6dba19934d942a8371019d110f2c9eacd494045a`, reviewed HEAD `e7b1770` (commit `feat(tools): one canonical registry for CLI, MCP, LM and docs (spec 247)`).
- **Reviewer**: one bounded fresh general subagent (`ses_d3e0db0d9ffednLKAOgR2afdrX`), read-only, no nested agents. Inspected `src/shared/toolRegistry*`, `toolCatalog`, parity tests, CLI help/program/parseArgs/mcp/mcpTypes/main/assets, moved core graph modules (`writeToolFs`, `writeTools`, `noteContent`, `sheetWrite`, `vaultConfig`, `validateMarkdown`, `cliDiagramChecks`, `diagramCli`, `uvRuntime`, `queries/*`), `languageModelTools`, `mcpClientConfig`, `cliCommands`, `cliInstall`, `package.json`, both generators, docs pages, architecture lint rule/baseline.
- **Focused evidence before review**: `npm run lint:all` green; focused Jest (`toolRegistryParity`, `toolCatalog`, `reviewComments`, `cli/*`, `features/llm`, `core/graph`, `mcpClientConfig`, `cliInstall`, `diagramCli`, `cliCommands`, `extension/languageModelTools`, `sheetHandler`) 52 suites / 588 tests passed.
- **Verdict**: no Critical findings; 1 High, 1 Medium, 4 Low. High and Medium fixed and re-checked; Lows fixed or dispositioned below.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | LM `flow_get_doc` returned raw `getDoc` without `content`/`mtimeMs` while CLI/MCP enrich and registry describes both; LM agents could not read a body or get the mtime guard value. | Extracted `getDocWithContent` in `src/core/graph/queries/metadata.ts`, exported from core `index.ts`, used by CLI `program.ts` and LM handler; LM test asserts `content` and `mtimeMs` equal core output. |
| Medium | LM write handlers passed raw `file`/`template` to `.md`-only resolvers, rejecting unique bare names that CLI/MCP accept; registry `NOTE_FILE` promises bare names. | LM handlers resolve `file` and `create_note` `template` via `resolveNoteDocumentPath` against the graph cache; added bare-name parity tests for `add_tag`, `set_property`, `fix_broken_link`, `update_note`, `append_note`, `create_note` template, plus CLI/MCP bare-name write tests. |
| Low | Vault-wide `review_comments` scanned non-Markdown docs too. | Filtered to `.md`/`.markdown` documents; totals still count every Markdown doc with comments (required for grouped counts). |
| Low | `flow mcp <unknown-arg>` exited 1, not usage exit 2. | `src/cli/main.ts` sets exit code 2 for `parseMcpArgs` errors. |
| Low | `cliInstall` did not remove stale copied side bundles/icons on refresh, so installed hash could stay mismatched. | Refresh now removes `cli/side-bundles` and `cli/icons` before copying current assets. |
| Low | `createNoteWithContent` was production-dead duplicate of `createNote`. | Removed from `noteContent.ts` and its dead tests; single `createNote` path covers CLI/MCP/LM. |

Additional gaps found by the reviewer and addressed while fixing:

- Docs Inputs table now lists CLI-only input flags (`--from-file`, `--stdin`, `--file`).
- CLI/MCP dry-run tests now snapshot `storageRoot` as well as the vault (fresh cache is not rewritten by dry-run previews).
- LM `flow_diagram_syntax` now echoes input `family` for d2/dot like CLI.
- Deleted-name scan extended to README, both docs pages and both bundled flow-markdown skill copies (historical CHANGELOG entries and ADR explanatory prose excluded).
- VS Code MCP provider now awaits/auto-installs the CLI if not yet installed so an eager provider query cannot cache an empty tool list.

## Residual risk

- Vault-wide `review_comments` still reads every Markdown doc to compute exact grouped totals; acceptable for typical vaults, optimize with a content index if vault-wide comment scans become hot.
- LM write handlers resolve bare names against the indexed graph snapshot; a just-created note may need the host index refresh before a bare-name resolve (same as CLI cache refresh semantics; `.md` paths work immediately).
- Deleted-name scan intentionally excludes historical `CHANGELOG.md` release notes (records of past releases) and ADR 0016/0037 prose.
- Full Playwright/E2E smoke and visual suites are verified by `npm run gate` on the final branch tree (evidence log).
