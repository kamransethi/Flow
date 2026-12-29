# Implementation Plan: flow-doctor

**Spec**: [spec.md](spec.md)

## Approach

1. Extract vscode-free shared detection into `src/core/graph/`: `doctorTools.ts` (types, probe helpers, diagram/git/python env/LibreOffice/Node detections), `chromeExecutable.ts` (shared browser discovery), `cliStatus.ts` (read-only CLI installed/PATH inspection), `vaultDetection.ts` (shared `isLikelyVaultRoot`). Re-export in services/CLI wrappers so existing imports/tests keep working.
2. Refactor Settings Doctor checks (`services/diagramCli.ts`, `features/gitUtils.ts`, `features/plugins/pythonEnv.ts`, `features/chromeDetection.ts`, `services/cliInstall.ts`) onto the shared detectors, preserving statuses/fix hints.
3. Add `doctorReport.ts`: `buildDoctorReport()` with dependency injection (`probe`, `inspectCli`, `resolvePath`, `findChrome`) for unit tests; `formatDoctorReport()` human table; stable `schemaVersion: 1`; core checks (Flow CLI, Node >= 22, git) gate exit 0/1, optional checks warn/missing only; per-OS fixes, docs URL and diagram-tools installer one-liners.
4. Add `doctor` capability to the canonical registry (CLI + MCP + LM, read-only, no waivers); wire CLI (`src/cli/program.ts`) human table default / `--json`, help/exit codes, and LM handler `flow_doctor`; MCP inherits CLI `--json` delegation. Regenerate LM tools/`package.json` and tool docs; update counts/tests from 27/23 to 28/24.
5. Add tests: `doctorReport.test.ts` (schema shape/version, each check present/missing/old, exit codes, human table), `doctorCli.test.ts` (format/flags/usage/no-vault), usability help, parity/counts/generated outputs; keep existing Settings Doctor tests green.
6. Update docs truthfully: CLI guide doctor section/exit codes/MCP count, diagram-tools Verify wording with next-release availability, README/ADR/changelog counts, agent-tools intro count; run `generate:tool-docs`.
7. Fill `spec.md`/`tasks.md`/`checklist.md`, run `flow-review` for `src/shared/` change (record `review.md`), run focused tests + `lint:all` + `docs:build` + full `npm run gate` on branch tree, measure release CLI bundle delta, capture real `flow doctor` and `--json` evidence on SHITBOX, record `cost.md`, push branch, stop before merge/push `develop` and report ready-to-finish.

## Files and layers

- Core (vscode-free, CLI-importable): `src/core/graph/{doctorTools,doctorReport,chromeExecutable,cliStatus,vaultDetection,diagramCli}.ts`.
- Host wrappers: `src/services/{doctorChecks,diagramCli,cliInstall}.ts`, `src/features/{gitUtils,chromeDetection}.ts`, `src/features/plugins/pythonEnv.ts`, `src/features/llm/languageModelTools.ts`.
- CLI adapter: `src/cli/{program,help}.ts`.
- Shared registry/generated: `src/shared/toolRegistryExtrasCapabilities.ts`, `package.json`, `docs/site/04.ai/02.agent-tools-and-cli.md`.
- Docs: `docs/site/04.ai/{03.cli,04.diagram-tools}.md`, `README.md`, `docs/adr/{0016,0037}*.md`, `CHANGELOG.md`.
- Tests: new `src/__tests__/core/graph/doctorReport.test.ts`, `src/__tests__/cli/doctorCli.test.ts`; updates to parity/catalog/MCP/LM/usability/quickWins tests; existing Settings Doctor tests.

## Test layer

Layer 1 Jest unit tests for every check/status/JSON shape/exit code/parity/regression; CLI behavior exercised in-process through `runCli` with mocked report builder plus core report tests; docs verified by `lint:docs`, generated-doc `--check`, `lint:specs` and `docs:build`; full gate on branch tree; real-machine evidence for CLI table and JSON.

## Risks and mitigations

- CLI bundle over budget on develop: keep doctor imports within existing bundled modules (`diagramCli` descriptors, `probeTool`, `storagePaths`), no host services/new deps; measure release bundle before/after and report delta.
- Detection refactor regressions in Settings Doctor: keep wrappers' statuses/messages/tests unchanged; run existing focused suites.
- Real tool probing in unit tests is machine-dependent: inject `probe`/`inspectCli`/`resolvePath`/`findChrome` into `buildDoctorReport`.
- Docs truthfulness: explicitly mark `flow doctor` next-release availability after 2026.12.2701 and retain Settings Doctor fallback.
- Process queue: branch stays local/pushed only, no merge/push `develop` until finish token.

## Out of scope

Publishing, version bump, docs deploy, auto-install/`--fix`, new host UI changes, and merging `develop`.
