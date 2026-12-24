# Feature Specification: harness-session-audit

**Spec**: `199-harness-session-audit`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->

- **Goal**: turn the friction evidence from session `ses_d65775807ffdD7v2zPh05T6Kng` (spec 196 implementation, see `audit.md`) into harness enforcement and guidance so the same cost is not paid again: catch encoding corruption at pre-commit, warn about the STATE.md line budget at session start, make two lint messages actionable, and codify one session per phase.
- **Scope**: (1) new `lint:encoding` changed-file check (U+FFFD plus a newly introduced BOM) wired into the pre-commit hook and `lint:all`; (2) PowerShell/UTF-8 discipline line; (3) STATE.md line-budget warning in `session:start`; (4) `check-untracked-imports` and `lint:message-contracts` error-message hints; (5) one-session-per-phase norm; (6) the assessment preserved in `audit.md`; (7) the stale STATE.md flake-retry line removed.
- **Assumptions / exclusions**: changed-files scope avoids touching the 121 pre-existing BOMs (117 under `src/`, 4 root files); U+FFFD is allowed in three test fixtures that use it deliberately; excluded: ledger mechanics, the Playwright known-failures ratchet, the `rg` no-match discipline line (owner deferred); no new ADR, because no new record home or cross-cutting mechanism is introduced beyond the existing check pattern.
- **Confirmed paraphrase**: owner picked fixes 1 (encoding guard), 3 (STATE.md quick wins) and 6 (lint ergonomics hints), the spec artifact and one-session-per-phase from card questions on 2026-12-22, then approved the plan.
- **Closes recorded friction**: "PowerShell Get-Content default corrupted UTF-8 in historical docs and needed UTF-8 rewrite" (specs/196-ux-surface-consistency Phase 4 row) and "`lint:untracked-imports` failed on newly added harness lib files before they were `git add`ed" (specs/193-harness-final-alignment row).

## Approaches considered

<!-- Record alternatives and the chosen approach; for a trivial change, note why no alternative was needed. -->

- **Option 1** (chosen): a new `harness/checks/lint-encoding.js` scanning **changed** text files only: `--staged` in pre-commit, merge-base diff against `develop` in `lint:all`. No baseline file: pre-existing BOMs are outside the diff, and a new BOM or U+FFFD in a touched file fails with the fix hint. Reuses the existing check and fixture-test pattern (`untrackedImports.test.ts`, the pre-commit hook, the `lint:all` concurrently list).
- **Option 2**: whole-tree check with a shrink-only baseline of the 121 legacy BOMs. Rejected: adds a 121-entry debt list and asks for a legacy `src/` BOM sweep nobody needs; the friction is corruption introduced while editing, which the diff scope catches exactly.
- **Option 3**: discipline line only (the deferred item "C"). Rejected by the session evidence: the agent already knew UTF-8 discipline was a hazard and still lost about 45 minutes across four corruption forms; a check fails in seconds where prose warnings rely on attention.
- **Chosen**: Option 1, plus the discipline line, the session-start warning, the two lint hints, the one-session-per-phase norm and the stale-line cleanup.

## Problem

Session `ses_d65775807ffdD7v2zPh05T6Kng` paid about 45 minutes for PowerShell encoding corruption that no check caught until a human read mojibake, discovered the STATE.md 40-line budget only at the end of a gate, read lint source to learn `EXTRA_HANDLER_FILES`, re-ran gates for a flake `STATE.md` still told agents to retry, and ran five phases (1172 tool calls, 3.6M input tokens) in one session where the documented norm is short runs with handoffs. The evidence lives in `audit.md`.

## User scenarios

- As an agent editing files on Windows, a commit that adds a BOM or U+FFFD to a touched file fails in pre-commit with the encoding fix named, instead of surfacing as mojibake 30 minutes later.
- As an agent starting a session, I see the STATE.md line count when it approaches the 40-line budget, and a standalone panel file's `lint:message-contracts` failure names `EXTRA_HANDLER_FILES` instead of requiring me to read the check source.
- As the owner, I read `WORKFLOW.md` and find the one-session-per-phase norm and the PowerShell UTF-8 rule.

## Requirements

- **FR-001**: `npm run lint:encoding` (`harness/checks/lint-encoding.js`) fails on every changed text file — staged files with `--staged`, otherwise files changed since `git merge-base HEAD develop` — that contains U+FFFD (except an inline allowlist of deliberate fixtures) or carries a UTF-8 BOM its base version lacked; binary files are skipped; a clean change exits 0.
- **FR-002**: the pre-commit hook runs `lint-encoding.js --staged`, and `npm run lint:all` includes `lint:encoding`; `harness/docs/WORKFLOW.md`, `harness/HARNESS.md` and the `AGENTS.md` Enforced table name the check.
- **FR-003**: `harness/docs/WORKFLOW.md` (Code standards) states the PowerShell UTF-8 rule: no `Get-Content`/`Set-Content` round-trip on tracked files; use the edit tool or .NET `[IO.File]::ReadAllText`/`WriteAllText` with `UTF8Encoding($false)`.
- **FR-004**: `check-untracked-imports.js` failure output names both `git add` and the mid-development `git add -N` intent-to-add option; the `lint-message-contracts.js` UNHANDLED fix block says a standalone panel host file must be listed in `EXTRA_HANDLER_FILES`.
- **FR-005**: `session:start` prints a line-budget warning when `STATE.md` has 36 or more physical lines, and nothing when it has fewer.
- **FR-006**: `harness/docs/WORKFLOW.md` (Branching and worktrees) states the one-session-per-phase norm for multi-phase specs: each phase runs in its own session and ends with a handoff.
- **FR-007**: `specs/199-harness-session-audit/audit.md` records the session assessment with its evidence, findings and dispositions.
- **FR-008**: `harness/state/STATE.md` on `develop` no longer instructs retrying `src/__tests__/editor/diagramCustomEditors.test.ts`; the race was fixed with a poll loop in spec 196 phase 1.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/encodingCheck.test.ts` runs the script in temp git repos and proves: a new file with BOM fails; a touched file gaining a BOM fails; U+FFFD fails; a clean change passes; an allowlisted fixture passes; binary files are skipped; a pre-existing base BOM on a touched file passes.
- **AC-002** (FR-002): the same test asserts the pre-commit hook invokes `lint-encoding.js --staged`, and `package.json` `lint:all` includes `lint:encoding`; `lint:docs` keeps the doc references resolving.
- **AC-003** (FR-003, FR-006): `harness/tests/factorySkills.test.ts` asserts `WORKFLOW.md` carries the PowerShell UTF-8 sentence and the one-session-per-phase sentence; `lint:docs` passes.
- **AC-004** (FR-004): `harness/tests/untrackedImports.test.ts` asserts the `git add -N` hint in the failure output; `harness/tests/factorySkills.test.ts` asserts the `EXTRA_HANDLER_FILES` sentence in `lint-message-contracts.js`.
- **AC-005** (FR-005): `harness/tests/sessionStart.test.ts` proves the warning appears at 36 or more lines and is absent below.
- **AC-006** (FR-007): `audit.md` exists tracked in the spec folder and `lint:specs` passes.
- **AC-007** (FR-008): `STATE.md` on `develop` lacks the retry line, and the harness Jest suite passes its 40-line STATE.md budget test.

## Out of scope

- The ledger mechanism (append helper, per-spec rows, prettierignore) — owner deferred.
- The 7 pre-existing full-Playwright failures and the `rg` no-match discipline line — owner deferred.
- Fixing the 121 legacy BOM files or adding a BOM baseline file.
- Any ADR.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — harness checks and pure helpers, Jest under `harness/tests/`, plus the checks themselves.
- Proof: `npx jest harness/tests/encodingCheck.test.ts harness/tests/sessionStart.test.ts harness/tests/untrackedImports.test.ts harness/tests/factorySkills.test.ts`; `npm run lint:docs`; `npm run lint:specs`; `npm run gate`.

## Files

| File                                        | Role                                                    |
| ------------------------------------------- | ------------------------------------------------------- |
| `harness/checks/lint-encoding.js`           | New changed-file encoding check                         |
| `harness/tests/encodingCheck.test.ts`       | AC-001/AC-002 fixture tests                             |
| `harness/githooks/pre-commit`               | Runs the check staged                                   |
| `package.json`                              | `lint:encoding` script and `lint:all` member            |
| `harness/checks/check-untracked-imports.js` | `git add -N` hint                                       |
| `harness/checks/lint-message-contracts.js`  | `EXTRA_HANDLER_FILES` hint                              |
| `harness/lib/sessionState.js`               | STATE.md line-budget warning                            |
| `harness/tests/sessionStart.test.ts`        | AC-005 tests                                            |
| `harness/docs/WORKFLOW.md`                  | PowerShell rule, check list, one-session-per-phase norm |
| `harness/HARNESS.md`                        | Check list mention                                      |
| `AGENTS.md`                                 | Enforced table row and hook description                 |
| `harness/tests/factorySkills.test.ts`       | AC-003/AC-004 doc and hint assertions                   |
| `harness/tests/untrackedImports.test.ts`    | AC-004 hint assertion                                   |
| `harness/state/STATE.md`                    | FR-008 stale flake line (on `develop`)                  |
| `specs/199-harness-session-audit/audit.md`  | Assessment report                                       |
