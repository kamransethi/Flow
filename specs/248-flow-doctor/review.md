# Review: flow-doctor

## Scope and base

- Spec: `specs/248-flow-doctor/spec.md`, plan `specs/248-flow-doctor/plan.md`.
- Base SHA: `6b8d912` (`develop`). Initial reviewed head: `33a1309`; fixes head: `ab1b9a5`. Final artifacts commit follows.
- Changed scope: shared vscode-free doctor core (`src/core/graph/{doctorTools,doctorReport,chromeExecutable,cliStatus,vaultDetection,diagramCli}.ts`), Settings Doctor refactor (`services/{doctorChecks,diagramCli,cliInstall}`, `features/{gitUtils,chromeDetection,plugins/pythonEnv}`), CLI/LM wiring, canonical registry (`src/shared/toolRegistryExtrasCapabilities.ts`), generated `package.json`/tool docs, docs/README/ADR/changelog, tests, spec folder.

## Reviewer

- One bounded fresh flow-review subagent (`ses_d3d8dade6ffeBnLYS4Z3VEw9bJ`), read-only, did not edit or spawn agents.
- Inspected diff `6b8d912..33a1309` and re-reviewed `33a1309..ab1b9a5`; files inspected included shared core, CLI program/help/workspace, LM handler, settings wrappers, registry/package generated outputs, docs and tests.
- Focused evidence provided to reviewer: typecheck/eslint/lint:all green; docs:build green; 14 focused Jest suites (201 tests) green; CLI/MCP suites green; known pre-existing Windows gitSync realgit failures noted separately.

## Findings and resolutions

1. **[Medium] `src/core/graph/doctorReport.ts:189-210`** — Linux fixes for draw.io and LibreOffice used `brew install --cask ...`, unsupported on Linux.
   - **Resolved (`ab1b9a5`)**: Linux fixes are now `sudo snap install drawio` and `sudo apt install libreoffice`; tests assert both Linux commands.
2. **[Medium] `src/core/graph/doctorReport.ts:449-469`, `src/features/llm/languageModelTools.ts:496-509`** — Chrome check ignored the configured `flow.chromePath` (CLI never read workspace settings; LM handler did not pass it), diverging from Settings Doctor.
   - **Resolved (`ab1b9a5`)**: CLI reads workspace/env/cwd `flow.chromePath` through `readChromePathSetting` in `src/cli/workspace.ts` and passes `chromeConfiguredPath`; LM handler passes `getExtensionConfig().chromePath`; missing-Chrome detail names `flow.chromePath`; tests cover configured-path precedence and CLI argument threading.
3. **[Low] `src/shared/toolRegistryExtrasCapabilities.ts:597`, `package.json:941`** — `$(stethoscope)` is not a shipped codicon.
   - **Resolved (`ab1b9a5`)**: changed to `$(pulse)`; `scripts/generate-lm-tools.js` regenerated `package.json` (`flow_doctor`).
4. **[Low] `src/cli/help.ts:43`, `docs/site/04.ai/03.cli.md:37-38`** — exit-code wording implied doctor failures print a JSON error on stderr, and Quick start showed doctor before the next-release caveat.
   - **Resolved (`ab1b9a5`)**: help says doctor core failure prints the report on stdout; Quick start doctor lines moved into the doctor section after the next-release caveat.
5. **[Low] tests** — Linux fix commands and configured Chrome path were untested, and CLI tests mocked the report builder.
   - **Resolved (`ab1b9a5`)**: added Linux fix assertions, configured-chrome precedence test, and an unmocked `flow doctor --json` real-report CLI test asserting schema/check count/exit-code agreement.

## Verdict

- Initial review: changes requested (no High/Critical; two Medium, three Low above).
- Re-review at `ab1b9a5`: **clear** — all findings resolved, no regression seen.

## Residual risk / not checked by reviewer

- Plain `npm run gate` on SHITBOX fails two pre-existing real-git gitSync suites (`gitRestoreService.realgit.test.ts`, `gitRecovery.realgit.test.ts`) because Windows system Git config `core.autocrlf=true` leaks into temp clones; both fail identically on clean `develop` main checkout. Re-run gate with `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false` to match the repository's own `core.autocrlf=false`; recorded in `evidence/evidence-log.md` and a harness feedback fragment.
- Release CLI bundle: 398,768 B vs 321,536 B budget (delta +16,800 B over develop baseline 381,968 B; develop was already +60,432 B over budget). Existing overage remains an owner/RC decision.
- Not verified on macOS/Linux hardware; platform fix strings align with the diagram-tools page and shared code is unit-tested per platform.
