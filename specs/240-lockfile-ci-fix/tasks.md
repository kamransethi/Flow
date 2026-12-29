# Tasks: lockfile-ci-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Regenerate `package-lock.json` with npm 10.9.4 `--package-lock-only` and review the diff (FR-001)

## Phase 2: Verification

- [x] T002 Verify npm 10 and npm 11 clean install checks and run the gate (FR-001, AC-001)
