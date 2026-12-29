# Evidence log — spec 247 canonical-tool-registry

Branch `spec-247-canonical-tool-registry`, base `origin/develop` `6dba19934d942a8371019d110f2c9eacd494045a`.
Commits: `e7b1770 feat(tools): one canonical registry for CLI, MCP, LM and docs (spec 247)`; `50c62c9 fix(tools): resolve review findings for spec 247`; `843a1b1 docs(spec): record spec 247 evidence, review and completion`; finish-fixes commit follows (atomic writes, LM no-graph fix, stale-reference corrections, regenerated outputs, review/evidence updates).

## Implementation checkpoints

- Registry added (`src/shared/toolRegistry.ts` + `toolRegistryModel.ts` / `toolRegistryCoreCapabilities.ts` / `toolRegistryExtrasCapabilities.ts`); 27 capabilities; 23 CLI / 23 MCP / 23 LM; exact waivers.
- LM generator rewritten (`scripts/generate-lm-tools.js`) -> `package.json` languageModelTools regenerated (23 tools).
- CLI help/program generated from registry (`src/cli/help.ts`, `program.ts`, `parseArgs.ts`, `errors.ts`, `assets.ts`); MCP rewritten (`src/cli/mcp.ts`, `mcpTypes.ts`); `src/cli/mcpTolaria.ts` removed. <!-- lint-docs-ignore -->
- CLI-safe helpers moved to `src/shared/{markdownLinter,syntaxRegistry,iconCatalog}.ts` and `src/core/graph/{validateMarkdown,toolProbe,uvRuntime,diagramCli,cliDiagramChecks,writeToolFs}.ts`; service wrappers re-export; diagram seam and child-process allowlist updated.
- Docs generator `scripts/generate-tool-docs.js` + `generate:tool-docs`/`lint:tool-docs` in `lint:all`; docs bundle package script; `docs/site/04.ai/02.agent-tools-and-cli.md` regenerated; `03.cli.md` rewritten.
- MCP provider contribution (`flow.mcp`) + provider registration; Factory AI and Devin Desktop clients; `cliInstall` copies/hashes side bundles + icon index; `dist/`/`out/`/`build/` indexing exclusion; ADR 0016/0037/0021, ARCHITECTURE, RECIPES, README, CHANGELOG updated; skills regenerated.
- Factory AI path verified: https://docs.factory.ai/cli/configuration/mcp (`~/.factory/mcp.json`).
- Devin Desktop path verified: https://docs.devin.ai/desktop/devin-local/customizations and https://docs.devin.ai/cli/extensibility/mcp/configuration (`~/.config/devin/mcp_config.json`, Windows `%APPDATA%\devin\mcp_config.json`). <!-- lint-docs-ignore -->

## Command results

- `npm run lint:all` (after checkpoint fixes): PASS.
- Focused Jest (`toolRegistryParity`, `toolCatalog`, `reviewComments`, `cli/*`, `features/llm`, `core/graph`, `mcpClientConfig`, `cliInstall`, `diagramCli`, `cliCommands`, `extension languageModelTools`, `sheetHandler`): 52 suites / 588 tests PASS.
- `npm run docs:build`: PASS (VitePress build complete in 3.97s; `docs/ai/agent-tools-and-cli.html` contains Capability table and Surface waivers). <!-- lint-docs-ignore -->
- Pre-existing doc lint ignores added on historical specs 217/232 lines referencing the deleted `src/cli/mcpTolaria.ts`. <!-- lint-docs-ignore -->
- Review: `review.md` records one bounded fresh reviewer (`ses_d3e0db0d9ffednLKAOgR2afdrX`), verdict no Critical; 1 High, 1 Medium, 4 Low — High/Medium and all Low findings fixed and covered by tests.
- Full gate (HEAD `50c62c9`, `xvfb-run -a npm run gate`): PASS in 487.3s — build:debug 4.2s, lint:all 33.1s, test 53.9s (882 suites passed, 9652 tests passed, 36 skipped, 3 todo), test:playwright:smoke 170.5s, test:e2e:smoke 204.6s, test:visual 20.6s; HEAD stamped.
- `npm run docs:build` on the final tree: PASS (VitePress build complete in 3.79s; generated agent-tools listing rendered at docs/ai/agent-tools-and-cli.html with Capability table, Surface waivers, Factory AI and vault_overview entries).

## Finish fixes (2026-12-29)

Independent diff review reported Mediums before RC; fixed on top of `843a1b1`:

- **Atomicity route — made writes truly atomic (preferred route).** Shared `writeAtomicReplace` / `writeAtomicCreate` in `src/core/graph/writeToolFs.ts` now back `fix_broken_link`, `add_related_link`, `add_tag`, `set_property`, `update_note`, `append_note` and `create_note`:
  - replace writes a same-directory unique temp file (`wx`), preserves existing POSIX mode bits, runs the mtime `verify` callback before `renameSync`, maps errors through `WriteToolError`, and removes the temp file on any creation/write/rename failure;
  - exclusive create writes the complete temp file then hard-links it into place (race-safe `EEXIST`, never overwrites), unlinks the temp, and falls back to an exclusive `wx` fd write on filesystems without hard links (`ENOSYS`/`ENOTSUP`/`EOPNOTSUPP`/`EXDEV`/`EPERM`/`EINVAL`, documented `shortcut:`); read-only refusal and symlink resolution/workspace boundary behavior of `resolveInsideWorkspace` are unchanged (in-workspace symlink targets update the target and keep the link; external symlinks remain refused).
  - `noteContent.ts` reuses the shared atomic replace helper (`update_note`/`append_note` now also enforce the documented read-only refusal).
- **`create_note` output — aligned code to documented shape.** `createNote` now returns `{ file, absolutePath, summary, changed, mtimeMs? }` (+ `dryRun`/`preview` on preview), restoring the documented optional fields; `writeNoteFile` returns the mtime directly so no post-create stat race remains. Registry `create_note` description updated to "atomic create (temp file + exclusive publish)"; `generate:lm-tools` and `generate:tool-docs` regenerated `package.json` and `docs/site/04.ai/02.agent-tools-and-cli.md`.
- **LM missing-graph regression fixed.** `resolveWriteNoteArg` in `src/features/llm/languageModelTools.ts` loads the graph cache only for bare note/template names; explicit `.md`/`.markdown` paths and `dry_run` previews of the write tools work with no `graph.json`; blank strings still validate without touching the graph. Bare-name and `add_related_link` resolution still need the indexed graph (CLI ensures the index first). `createToolFixture` gained opt-in `{ writeGraph: false }`; tests in `features/llm/writeTools.test.ts` cover explicit-path writes (`add_tag`, `update_note`) and dry-run previews (`fix_broken_link`, `create_note`) without `graph.json`.
- **Stale references fixed.** `AGENTS.md`, ADRs 0012/0021/0027/0028, `harness/docs/ABSTRACTIONS.md`, `harness/docs/RECIPES.md`, `.agents/skills/flow-review/SKILL.md`, `harness/tests/factorySkills.test.ts`, and the ESLint child-process message now point at the core seams (`src/core/graph/{uvRuntime,diagramCli,toolProbe}.ts`) and note the service wrappers; `RECIPES.md § Add a flow_* tool (LM)` now describes the `src/shared/toolRegistry.ts` flow with `generate:lm-tools` + `generate:tool-docs`.
- **New/updated tests**: `src/__tests__/core/graph/writeAtomic.test.ts` covers temp-free atomic replaces, mode preservation (`0600`/`0640`), `create_note` documented fields and overwrite refusal, race-shaped exclusive publish refusal, verify-failure cleanup leaving the original intact, read-only refusal, no-hard-link fallback, in-workspace symlink target writes and external symlink refusal. `features/llm/writeTools.test.ts` adds the no-graph regression suite and blank-template validation.
- **Review**: follow-up `flow-review` (`review.md`) reviewer `ses_d3dcab949ffeSo7WVRBaDhbLPs` found no Critical/High, 3 Medium + 2 Low; all fixed and follow-up confirmed no remaining Critical/High/Medium.
- **Focused checks before final gate**: Jest 9 suites / 105 tests PASS (`writeAtomic`, `noteContent`, `writeToolsSafety`, `writeToolsAddTag`, `features/llm/writeTools`, `cli/mcp`, `cli/cli`, `toolRegistryParity`, harness `factorySkills`); `typecheck`, `lint:lm-tools`, `lint:tool-docs`, `lint:docs`, `lint:arch`, focused ESLint PASS.
- `npm run docs:build` on the finish-fixes tree: PASS (VitePress `build complete in 3.78s`, total 4.1s).
- Full gate: run on the final finish-fixes branch HEAD after committing all changes; per-level results and timings are recorded in the gitignored session finish-fixes report and the HEAD stamp is left by `npm run gate`. No merge, push, finish, version bump or docs deploy performed.

### Finish-fixes residuals

- Rename-based replacement preserves POSIX mode bits only (not ownership/ACLs/xattrs or extra Windows attributes).
- Verify→rename and read-only-check→rename TOCTOU windows remain narrow.
- No-hard-link fallback is not atomic to concurrent readers (documented `shortcut:`).
- Windows runtime behavior was not executed on APPSERV; POSIX tests cover mode/symlink/fallback.
- LM bare-name and `add_related_link` still require `graph.json` (they genuinely need graph resolution); bare-name writes still rely on host index refresh like before.
