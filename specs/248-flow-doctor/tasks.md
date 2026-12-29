# Tasks: flow-doctor

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Shared core and Settings Doctor refactor

- [ ] T001 Add vscode-free shared detection in `src/core/graph/` (`doctorTools.ts`, `chromeExecutable.ts`, `cliStatus.ts`, `vaultDetection.ts`, diagram descriptor probe export) and refactor Settings Doctor checks onto it (`services/diagramCli.ts`, `features/gitUtils.ts`, `features/plugins/pythonEnv.ts`, `features/chromeDetection.ts`, `services/cliInstall.ts`, `services/doctorChecks.ts`) (FR-005; AC-005)
- [ ] T002 Build `doctorReport.ts` with human table, stable `schemaVersion: 1` JSON shape (FR-002; AC-002), exit-code rules and core vs optional checks (FR-003; AC-003), per-OS fixes, workspace detection (FR-001, FR-004, FR-006; AC-001, AC-004, AC-006)

## Phase 2: Surfaces and parity

- [ ] T003 Wire `flow doctor` in `src/cli/program.ts` and help/exit codes in `src/cli/help.ts`; add LM handler `flow_doctor` (MCP delegates through CLI); register `doctor` in canonical registry and regenerate LM tools/package + tool docs; update counts/parity/MCP/LM tests 27/23 -> 28/24 (FR-007, FR-008; AC-007, AC-008)
- [ ] T004 Add unit tests for each check present/missing/old, JSON shape (FR-002; AC-002), exit codes (FR-003; AC-003), human table, CLI default/`--json`/usage error/no-vault, and keep Settings Doctor regression suites green (FR-010; AC-001, AC-002, AC-003, AC-004, AC-005, AC-006)

## Phase 3: Docs and evidence

- [ ] T005 Update CLI guide and diagram-tools Verify wording truthfully (next release after 2026.12.2701; published build lacks doctor), README/ADR/changelog counts and agent-tools intro; run generated doc checks (FR-009; AC-009)
- [ ] T006 Run focused tests, `lint:all`, `docs:build`, full `npm run gate` on branch tree; measure existing vs branch release CLI bundle size delta; capture real `flow doctor` table and `--json` excerpt on SHITBOX in evidence log (FR-010, FR-011; AC-010)
- [ ] T007 Run flow-review for the `src/shared/` change, record `review.md`, fix findings, recheck; complete spec/checklist/cost artifacts; commit and push branch; stop before merging/pushing `develop` and report ready-to-finish with SHAs (FR-011; AC-011)
