# Feature Specification: flow-doctor

**Spec**: `248-flow-doctor`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Decisions
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: add a read-only `flow doctor` diagnostic to the Flow CLI (and expose the same read-only diagnostic as `flow_doctor` on MCP and LM) that diagnoses the local environment, prints a human table by default or a versioned JSON report with `--json`, and gives exact per-OS fix commands without ever installing anything.
- **Owner paraphrase**: Kamran, 2026-12-29 10:07 EST: "The flow CLI should have this doctor too - it will help users fix environmental issues and is key". Implement, do not just propose. The Settings Doctor exists and reports `mmdc`, `draw.io`, `d2`, `dot` and Chrome/Chromium, but the CLI has no doctor command, and the Settings Doctor has no Excalidraw CLI or LibreOffice check. The implementation shape requested: human table (check, status ok/warn/missing, version/path found, what it enables, exact fix command per OS); `--json` stable versioned schema for agents; exit 0 when core checks are ok and non-zero only on a core failure (optional tools only warn); checks for Flow CLI version + PATH resolution, Node >= 22, git, `mmdc`, `d2`, `dot`, `draw.io`, Excalidraw CLI, LibreOffice, Chrome/Chromium/Edge and workspace/vault detection; one shared detection core with the Settings Doctor refactored onto it (no duplicate detection code); per-OS fix guidance linking the diagram-tools page one-liner; never install silently and no `--fix` in V1; register in the canonical registry for parity and update counts/generated docs; update the CLI guide and diagram-tools page Verify section truthfully (published extension does not have doctor yet).
- **Scope**: shared vscode-free detection core under `src/core/graph/` reused by the Settings Doctor checks; `doctor` capability on CLI, MCP and LM through the canonical tool registry; CLI program/help wiring; LM handler; repo/scaffold artifacts necessary for this change; docs page updates; tests.
- **Assumptions / exclusions**: no extension publish, version bump, docs deploy or release; no silent installs and no `--fix`; no `CREDENTIALS.env`/`*.env` reads; neutral examples only (Website Redesign, Q1 Roadmap, Team Handbook, Launch Checklist); model/config unchanged; branch must not merge/push `develop` until the finish token is granted.
- **Watch items / constraints**: the CLI release bundle is already over its 321,536 B budget on develop (381,968 B reported before this change); doctor must stay light, reuse existing CLI-bundled modules where possible, and its release-bundle delta must be measured and reported rather than hidden.

## Approaches considered

- **Option 1**: implement `flow doctor` as its own probe module and leave the Settings Doctor checks untouched. Rejected: duplicates tool detection (versions, candidates, Chrome paths), which is exactly the drift this change must remove.
- **Option 2**: move all host Doctor checks into core and have CLI run the Settings Doctor registry. Rejected: the Settings Doctor registry includes VS Code-facing checks (Ollama, markitdown plugin, GitHub CLI) and host services that must not enter the CLI boundary.
- **Option 3**: one vscode-free shared detection core (`src/core/graph/doctorTools.ts`) plus a report builder (`doctorReport.ts`) shared by CLI/MCP/LM; Settings Doctor checks are refactored onto the shared detectors, with host wrappers keeping their existing statuses/fix hints. Chosen: one detection implementation, CLI stays inside the `cli -> core/graph -> shared` boundary, optional checks stay separate from core failures.
- **Option 4**: install/fix tools automatically in `flow doctor`. Rejected for V1: modifying user machines silently is unsafe; diagnose and instruct only.

## Problem

Users and agents hit missing or outdated local prerequisites (Flow CLI on PATH, Node older than 22, missing git, diagram CLIs, LibreOffice, browser) and have no terminal command to diagnose them. The existing Settings Doctor lives inside VS Code, does not report Excalidraw CLI or LibreOffice, and its detection was separate from what the CLI needs. Agents themselves have no read-only environment diagnostic.

## User scenarios

- As a CLI user, I run `flow doctor` from a vault or any folder and see a table: each check, `ok`/`warn`/`missing`, version/path found, what it enables, and the exact fix command for my OS plus a link to the diagram-tools one-liner.
- As a script or agent, I run `flow doctor --json` or call `flow_doctor` over MCP/LM and get a stable versioned JSON report with per-OS fix commands and a predictable exit code.
- As a user with a broken core prerequisite (Flow CLI not on PATH, Node < 22, git missing), I get a non-zero exit code and an exact repair command; when only optional diagram/export tools are missing, I get warnings and exit 0.
- As a Settings Doctor user, I see the same detected versions/paths as the CLI, from one shared detection core.
- As a docs reader, I see `flow doctor` in the CLI guide and diagram-tools Verify section with honest next-release availability wording.

## Requirements

- **FR-001**: `flow doctor` prints a human table by default (columns: check, status `ok`/`warn`/`missing`, version/path found, what it enables, exact fix command for the current OS) and a versioned JSON report (`schemaVersion: 1`) with `--json`.
- **FR-002**: The JSON report has a stable documented shape: `schemaVersion`, `cli { version, build }`, `platform`, `ok`, `exitCode`, `summary { ok, warn, missing, coreFailures }`, `docsUrl`, `installer` one-liners for macOS/Windows/Linux, and `checks[]` with `id`, `label`, `core`, `status`, `version?`, `path?`, `detail`, `enables`, `fix`, `fixes` per OS, `docsUrl?`.
- **FR-003**: Exit codes: `0` when every core check is ok (missing optional tools only warn/missing), `1` when any core check fails, `2` on usage errors (unknown flag such as `--fix`); documented in help, CLI guide and spec.
- **FR-004**: Checks cover Flow CLI version + PATH resolution (including stale PATH copy detection), Node >= 22, git, `mmdc`, `d2`, `dot`, `draw.io`, Excalidraw CLI, LibreOffice, Chrome/Chromium/Edge, and workspace/vault detection. Core checks are Flow CLI, Node >= 22 and git; the rest are optional.
- **FR-005**: ONE shared vscode-free detection core under `src/core/graph/` is used by both `flow doctor` and the Settings Doctor; existing Settings Doctor checks (diagram CLIs, git, Python/uv/node, Chrome, Flow CLI inspect) are refactored onto shared detection helpers with no duplicated detection logic, preserving current Settings Doctor behaviours/tests.
- **FR-006**: Fix guidance gives exact per-OS install/repair commands plus the diagram-tools page URL and one-line installer for the current OS; no silent installs and no `--fix` flag.
- **FR-007**: Register `doctor` in the canonical tool registry (`src/shared/toolRegistry*`) with CLI + MCP + LM parity (read-only capability, no waivers), update counts from 27/23 to 28/24, regenerate LM tools/package contributions and generated docs, and update parity tests/counts.
- **FR-008**: CLI/MCP/LM wiring: CLI command `flow doctor`, MCP tool `flow_doctor` via the shared CLI adapter, LM tool `flow_doctor` handler returning the JSON report; CLI help shows the doctor command, output mode and exit codes.
- **FR-009**: Update `docs/site/04.ai/03.cli.md` (doctor section, exit codes, quick start, MCP count, troubleshooting) and `docs/site/04.ai/04.diagram-tools.md` Verify section (replace settings-only wording) truthfully noting `flow doctor` is in the next release after 2026.12.2701 and the published extension does not have it yet; update current docs/README/ADR/changelog counts and descriptions.
- **FR-010**: Tests cover each check present/missing/old version, JSON schema shape/version, exit codes, CLI table/`--json`/usage error, registry parity, generated docs freshness, and Settings Doctor regression; full gate is green on the branch tree and the release-bundle delta is measured.
- **FR-011**: Spec artifacts (`spec.md`, `plan.md`, `tasks.md`, `checklist.md`, `review.md`, `evidence/evidence-log.md`, `cost.md`) are kept current; flow-review runs for the `src/shared/` change before gate/finish; no merge/push `develop` until the finish token.

## Clarifications

- None (unattended coding lane; routine decisions recorded under Decisions).

## Acceptance criteria

- **AC-001** (FR-001): `doctorReport.test.ts` verifies the human table contains check/status/version-path/enables/fix columns, findings and docs/installer line; CLI test verifies human default and `--json` output.
- **AC-002** (FR-002): `doctorReport.test.ts` asserts the exact versioned JSON shape, `schemaVersion: 1`, check ids/order, per-OS fixes and JSON round-trip.
- **AC-003** (FR-003): Tests assert exit 0 when only optional tools are missing, exit 1 for missing Flow CLI/old Node/missing git, and CLI exit 2 for `--fix`.
- **AC-004** (FR-004): Unit tests cover each check present/missing/old version and workspace vault vs non-vault; real `flow doctor` output is sampled from this machine in the evidence log.
- **AC-005** (FR-005): Settings Doctor tests (`documentExportDoctorCheck`, `gitUtils`, `pythonEnv`, `diagramCli`, `cliInstall`, `doctorChecks`) still pass after refactor; shared core has no duplicate detection.
- **AC-006** (FR-006): Tests assert per-OS commands for core and optional checks, docs URL/installer, and absence of a `--fix` flag (usage exit 2).
- **AC-007** (FR-007): `toolRegistryParity.test.ts`, `toolCatalog.test.ts`, `mcp.test.ts`, `languageModelTools.test.ts` assert 28 capabilities and 24 each on CLI/MCP/LM; generated LM tools/package and tool docs are fresh.
- **AC-008** (FR-008): `flow help doctor` and `flow doctor` CLI tests pass; LM handler exists and package contribution includes `flow_doctor`; MCP lists 24 tools.
- **AC-009** (FR-009): `lint:docs`/`lint:specs` pass; docs contain doctor guidance, exit codes and next-release honesty; no employer examples.
- **AC-010** (FR-010): `npm run lint:all`, focused Jest suites, `npm run docs:build` and `npm run gate` are green on the branch tree; bundle delta measured and recorded.
- **AC-011** (FR-011): `specs/248-flow-doctor/review.md` records flow-review verdict/fixes; evidence log has command results, sample output and bundle delta; spec checklist/tasks are complete; no merge/push `develop`.

## Decisions

- **D1 Core vs optional**: core checks are Flow CLI (installed/PATH/version match), Node >= 22 and git; they fail the exit code. Diagram CLIs, Excalidraw, LibreOffice, browser and workspace/vault detection are optional and only warn/missing, so `flow doctor` exits 0 on a machine without optional tools.
- **D2 Status vocabulary**: CLI report uses `ok`, `warn`, `missing`; outdated/conflicting tools (Node < 22, stale Flow CLI version, installed-not-on-PATH) are `warn`, absent tools are `missing`; core checks with non-ok status cause exit 1.
- **D3 Shared core placement**: shared detection lives in `src/core/graph/` (`doctorTools.ts`, `doctorReport.ts`, `chromeExecutable.ts`, `cliStatus.ts`, `vaultDetection.ts`) to stay inside the CLI import boundary, vscode-free; `services/doctorChecks.ts` keeps only the host registry and re-exports types; host features wrap shared detectors.
- **D4 Flow CLI detection**: reuse the read-only `inspectCli` moved to `core/graph/cliStatus.ts` and also probe `flow --version` on PATH; a PATH version different from the running CLI version warns.
- **D5 No installation**: `flow doctor` never runs installers; there is no `--fix`; fix output is exact commands (from the documented diagram-tools table/installers and standard OS commands) plus the diagram-tools page one-liner/docs URL.
- **D6 Parity**: register `doctor` as a read-only (`hints: "read"`) capability on CLI, MCP and LM; counts become 28 capabilities / 24 CLI (plus `help`) / 24 MCP / 24 LM; `mcp_server` description updated to 24 MCP tools; generated LM contributions/docs refreshed.
- **D7 Docs truthfulness**: `flow doctor` is documented as arriving in the next release after 2026.12.2701; published 2026.12.2701 lacks it, so docs keep the Flow settings Doctor fallback.
- **D8 Bundle**: doctor code is lazy in the sense that it imports only existing CLI-bundled core modules plus small pure helpers/strings; no host services or artifacts are pulled in; release bundle delta measured and reported (existing develop overage is noted, not hidden).
- **D9 Workspace check**: doctor runs without requiring a vault; it reports `--workspace`/`FLOW_WORKSPACE_PATH`/cwd detection as a non-core warning when the folder is not a vault.

## Out of scope

- `--fix` or automatic installer execution, package-manager calls, sudo elevation.
- Publishing/version bump/docs deploy; merging/pushing `develop` before the finish token.
- Replacing Flow's Settings Doctor UI with a new panel or adding non-requested checks (Ollama, gh, plugin) to the CLI doctor.
- Reading `CREDENTIALS.env`/`*.env` or employer-specific examples.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — Layer 1 Jest unit tests for shared detection/report/CLI/parity/LM/MCP/Settings Doctor regression; docs checks via `lint:docs`, `lint:specs`, generated doc `--check` and `npm run docs:build`; full `npm run gate` on the branch tree; evidence log with real machine CLI/JSON output and measured release-bundle delta.
- Proof: `src/__tests__/core/graph/doctorReport.test.ts`, `src/__tests__/cli/doctorCli.test.ts`, `src/__tests__/cli/usability.test.ts`, `src/__tests__/cli/quickWins.test.ts`, `src/__tests__/cli/mcp.test.ts`, `src/__tests__/shared/toolRegistryParity.test.ts`, `src/__tests__/shared/toolCatalog.test.ts`, `src/__tests__/extension/languageModelTools.test.ts`, `src/__tests__/services/*`, `src/__tests__/features/*`, `specs/248-flow-doctor/evidence/evidence-log.md`.

## Files

| File | Role |
| --- | --- |
| `src/core/graph/doctorTools.ts` | Shared tool detections and Doctor types |
| `src/core/graph/doctorReport.ts` | Doctor report builder, JSON schema and human table |
| `src/core/graph/chromeExecutable.ts` | Shared Chrome/Chromium/Edge discovery |
| `src/core/graph/cliStatus.ts` | Shared read-only Flow CLI installed/PATH inspection |
| `src/core/graph/vaultDetection.ts` | Shared vault-root detection |
| `src/core/graph/diagramCli.ts` | Exports descriptor probe helper for doctor |
| `src/services/doctorChecks.ts`, `src/services/diagramCli.ts`, `src/features/gitUtils.ts`, `src/features/plugins/pythonEnv.ts`, `src/features/chromeDetection.ts`, `src/services/cliInstall.ts` | Settings Doctor wrappers refactored onto shared detection |
| `src/cli/program.ts`, `src/cli/help.ts`, `src/features/llm/languageModelTools.ts` | CLI help/program and LM wiring |
| `src/shared/toolRegistryExtrasCapabilities.ts`, `package.json`, `docs/site/04.ai/02.agent-tools-and-cli.md` | Canonical registry parity and generated outputs |
| `docs/site/04.ai/03.cli.md`, `docs/site/04.ai/04.diagram-tools.md`, `README.md`, `docs/adr/*`, `CHANGELOG.md` | Docs and truth updates |
| `src/__tests__/...` | Unit, CLI, parity and regression tests |
| `specs/248-flow-doctor/...` | Spec artifacts, review, evidence, cost |
