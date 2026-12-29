# Evidence log — spec 247 canonical-tool-registry

Branch `spec-247-canonical-tool-registry`, base `origin/develop` `6dba19934d942a8371019d110f2c9eacd494045a`.
Commits: `e7b1770 feat(tools): one canonical registry for CLI, MCP, LM and docs (spec 247)`; `50c62c9 fix(tools): resolve review findings for spec 247`; final spec/evidence commit follows.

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
