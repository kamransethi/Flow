# Implementation Plan: harness-session-audit

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- New `harness/checks/lint-encoding.js` scans only **changed** text files: `--staged` mode reads `git diff --cached --name-only --diff-filter=ACMR`; the default mode reads `git diff --name-only $(git merge-base HEAD develop)..HEAD`. For each file: skip binary (NUL in the first 8 KB or a known binary extension), fail on U+FFFD unless the path is in the inline 3-file allowlist, fail on a leading UTF-8 BOM when the base version had none (`git show <ref>:<path>`), or when the file is new.
- Reuses the house check shape: standalone Node script, exits 1 with a named fix hint, fixture tests in `harness/tests/`, hook call in `harness/githooks/pre-commit`, member of the `lint:all` concurrently list.
- Extends `harness/lib/sessionState.js` (`buildSessionContext`) with a conditional line-budget line for `STATE.md` (36+ physical lines), tested in `sessionStart.test.ts`.
- Two lint hints: one sentence each in `check-untracked-imports.js` and the `lint-message-contracts.js` UNHANDLED fix block.
- Docs: PowerShell UTF-8 rule, `lint:encoding` in the sibling-check list, one-session-per-phase norm in `WORKFLOW.md`; `HARNESS.md` and the `AGENTS.md` Enforced table plus hook sentence.
- FR-008 (stale STATE.md retry line) lands as a docs-only commit on `develop` before the feature finish.

## Architecture and contracts

- No runtime (`src/`) change, no message types, no persisted state. Harness-only: Node check scripts, one pure helper (`sessionState.js`), git hooks and docs.

## Files and layers

- `harness/checks/lint-encoding.js` — new check. Test layer: Jest fixture repos, `harness/tests/encodingCheck.test.ts`.
- `harness/githooks/pre-commit`, `package.json` — wiring (`--staged` hook call; `lint:all` script). Asserted in `encodingCheck.test.ts`.
- `harness/checks/check-untracked-imports.js`, `harness/checks/lint-message-contracts.js` — hint sentences. Asserted in `harness/tests/untrackedImports.test.ts` and `harness/tests/factorySkills.test.ts`.
- `harness/lib/sessionState.js`, `harness/tests/sessionStart.test.ts` — pure function + unit test.
- `harness/docs/WORKFLOW.md`, `harness/HARNESS.md`, `AGENTS.md`, `harness/tests/factorySkills.test.ts` — docs + contract assertions.
- `harness/state/STATE.md` — docs-only edit on `develop` (FR-008).
- `specs/199-harness-session-audit/audit.md` — research note, checked by `lint:docs`/`lint:specs`.

## Risks and out of scope

- The default `lint:all` mode needs a `develop` ref; in the feature worktree it exists. On `develop` itself the merge-base diff is empty, so the check passes trivially there; corruption is caught when it enters via a branch or pre-commit.
- The 3-file U+FFFD allowlist is fixed inline; widen it only for deliberate fixtures.
- Changed-files scope intentionally leaves the 121 pre-existing BOM files untouched.
- Out of scope: ledger mechanics, Playwright known-failures ratchet, `rg` no-match discipline line, new ADR.
