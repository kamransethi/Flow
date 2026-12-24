# Feature Specification: harness-friction

**Spec**: `209-harness-friction`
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

- **Goal**: remove the harness friction the spec 202 phase sessions actually hit (evidence in [assessment.md](assessment.md)), so concurrent sessions stop colliding on shared state and finish boundaries stop wasting full gate runs.
- **Scope**: `harness/bin/start-feature.js`, `harness/bin/session-start.js`, `harness/bin/gate.js`, `harness/lib/finishFeature.js`, `harness/lib/waveRunner.js`, `harness/lib/gitPush.js`, `harness/lib/sessionState.js`, `harness/githooks/pre-commit`, `harness/state/` (new `feedback/` and `handoffs/` folders, `STATE.md` curation), `.gitignore`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-build/SKILL.md`, `.agents/skills/flow-review/SKILL.md`, `harness/docs/WORKFLOW.md`, `harness/HARNESS.md`, `harness/README.md`, the two flaky specs (`src/__tests__/e2e/21-copy-paste-markdown.spec.ts`, `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts`) and their harness tests.
- **Assumptions / exclusions**: no new dependencies; `--no-verify` stays forbidden, so hook-rejection paths recover by unstaging and reporting, never by bypassing hooks; never force-push; the feedback ledger keeps its append-only per-run semantics, only its home changes; spec 202 Phase 6 (T014–T016) and every item already graduated in `harness/state/HARNESS-FEEDBACK.md` (800-line cap, acceptance hash invalidation, `lint:docs` markers, Prettier discipline, untracked-import ordering, stale baselines, UTF-8) stay out of scope. <!-- lint-docs-ignore -->
- **Confirmed paraphrase**: the owner confirmed the direction — shared single-file state (`HARNESS-FEEDBACK.md`, `STATE.md`) moves to one-file-per-record folders with an ordered-concat digest for the reading agent, the agent may delete graduated records to keep them clean, and the remaining transcript findings get ground-up fixes; a separate implementer (DeepSeek) executes this spec.

This spec kills the recorded friction: "the ledger is a shared-append magnet: phase 2's Prettier alignment broke a strict test and spec 197's finish conflicted on it the same day", "Prettier on the feedback table reformats its header and fails the harness test expecting the compact header", the spec 202 Phase 5 row "`HARNESS-FEEDBACK.md`" merge-conflict friction, and the STATE Next graduation items "HARNESS-FEEDBACK.md shared-append mechanics" and "`rg` no-match discipline" (via the Windows shell rules).

## Approaches considered

- **Option 1**: git union merge drivers or `.gitattributes` for the shared files. Rejected: hides real conflicts, interleaves table rows, and does nothing for `STATE.md` last-writer-wins or the git index races on `develop`.
- **Option 2**: serialize everything — one session at a time, no concurrent specs. Rejected: the owner runs concurrent sessions by design; the harness should tolerate them.
- **Option 3**: one file per record for append-only ledgers (feedback rows, session handoffs), written under unique names and digested in order by `session:start`; curated singleton files shrink to what genuinely needs single ownership. Chosen: unique paths never conflict, the digest keeps the reading experience unchanged, deletion replaces "never edit earlier rows" for graduation.
- **Option 4**: a real database for harness state. Rejected: git-tracked Markdown is the harness's audit trail; a DB adds a runtime dependency and loses history for a problem unique-path files already solve.

## Problem

Nine real sessions (spec 202 Phases 1–5 and their reviews) lost turns to the harness itself: worktrees without a `tmp` scratch directory (4 of 5), POSIX-shell habits on a PowerShell host (all sessions, up to ~15% of a bounded reviewer's budget), opaque `wave:finish` merge failures and a hook-rejected failure-mark commit that left `harness/config/waves.json` staged, a shared-append `HARNESS-FEEDBACK.md` that conflicted on merge (confirmed Phase 5, probable Phase 2), a full gate rerun wasted because an untracked root log blocked stamping, exit-1 noise from stderr warnings after successful commits, two timing-flaky specs inside the all-or-nothing gate, and `develop`-side state edits (`STATE.md`, cost rows, manifest) that collide whenever sessions finish concurrently.

## User scenarios

- As an implementing agent, I start a feature or wave worktree and its `tmp` scratch directory exists, so log redirection works and no scratch file ever lands at the repo root.
- As an implementing agent on Windows, the guidance I read at session start tells me the host shell rules once, so I never burn calls on `&&`, `sed` or bare `rg` globs.
- As either of two agents finishing concurrently, my feedback row and session handoff are separate files that merge without conflict, and a rejected push recovers with one pull-and-retry instead of a manual procedure.
- As an agent whose merge fails, the error names the conflicted files and the tree is left clean with a printed remediation, so I can fix and retry without archaeology.
- As the owner reading `npm run session:start`, I see the same digest as before (STATE.md, branch notes, recent feedback rows plus graduation candidates) plus recent handoffs, without any single-file bottleneck underneath.

## Requirements

- **FR-001**: `harness/bin/start-feature.js` creates the worktree's gitignored `tmp` directory at worktree creation, and `harness/bin/session-start.js` ensures the `tmp` directory exists in the checkout it runs in, so log redirects never fail and never fall back to the repo root.
- **FR-002**: `harness/docs/WORKFLOW.md` gains a Windows host shell rules block (no `&&`/`sed`/`head`/`wc`; use `;` or the dedicated read/grep tools; quote globs as `rg -g '<glob>'`; `rg` with no matches exits 1 and is not an error; run the full gate with output to a log in the worktree `tmp` scratch directory and expect >10 minutes on Windows), and the one-line reminder appears in `.opencode/agents/flow-wave.md` and the `.agents/skills/flow-review/SKILL.md` reviewer brief.
- **FR-003**: when the gate passes but the tree is dirty, `harness/bin/gate.js` prints the offending `git status --porcelain` entries (up to 10) so the agent removes the exact file instead of re-running the gate blind.
- **FR-004**: when `git merge` fails in `harness/lib/finishFeature.js`, the error includes the conflicted paths (`git diff --name-only --diff-filter=U`) and a short `git status --short`, captured before the abort.
- **FR-005**: when the wave manifest commit in `harness/lib/waveRunner.js` (`commitManifest`) is rejected by pre-commit hooks, the manifest change is unstaged (`git reset -q -- harness/config/waves.json`), nothing stays staged on the base, and the printed remediation names the file to commit manually after fixing the hook failure.
- **FR-006**: `harness/lib/gitPush.js` retries a rejected non-fast-forward push once via `git pull --no-rebase origin <branch>` then re-push; on any remaining failure it keeps the current recovery message. It never force-pushes and never touches `main`.
- **FR-007**: harness feedback becomes one file per finished run under `harness/state/feedback/` (`YYYY-MM-DD-<slug>.md`, one table row per file, never edited after write; a `README.md` in the folder carries the convention including graduation-by-deletion and the closure convention). `session:start` digests the folder exactly as before (recent rows plus repeated check-ids as graduation candidates). The 25 existing rows of `harness/state/HARNESS-FEEDBACK.md` are migrated one file per row and the old file is removed; docs and tests that name the old home are updated in the same change. <!-- lint-docs-ignore -->
- **FR-008**: session handoffs become one file per session under `harness/state/handoffs/` (`YYYY-MM-DD-<branch-slug>.md`, written on the branch before finishing, never edited after merge; a `README.md` carries the rule). `harness/state/STATE.md` stays the curated `## Now` / `## Next` view within its 40-line budget and points at the handoffs folder; `session:start` prints the three most recent handoff fragments after STATE.md. Finishing agents stop editing `STATE.md` on `develop` except for occasional curation; the dated bullets of the current `STATE.md` are migrated into handoff fragments. <!-- lint-docs-ignore -->
- **FR-009**: `harness/githooks/pre-commit` exports `NODE_NO_WARNINGS=1` so Node warning noise (e.g. the `node:sqlite` ExperimentalWarning) never reaches stderr, and `harness/docs/WORKFLOW.md` documents the PowerShell stderr caveat (a successful commit may print NativeCommandError noise; verify with `git log -1` only when the command actually failed).
- **FR-010**: the two timing-flaky specs are stabilized: `src/__tests__/e2e/21-copy-paste-markdown.spec.ts` polls for the clipboard/editor state instead of fixed `waitForTimeout` waits, and `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts` gets a per-file timeout raise or serialization so a parallel-loaded gate run cannot time it out.
- **FR-011**: `.gitignore` ignores `.codegraph/` (the CodeGraph index directory; already in the worktree-cleanup REGENERABLE set), and the `harness/docs/WORKFLOW.md` command table keeps `codegraph` marked optional with the `rg` fallback.

## Clarifications

- Owner confirmed (2026-12-22): the folder-of-fragments design with an ordered-concat digest and agent-managed deletion is the wanted direction for the collision-prone state files; CodeGraph is now installed on the host (1.6.7) and OS-level changes to keep it working are approved.

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/startFeature.test.ts` asserts a started worktree contains the `tmp` directory, and `harness/tests/sessionStart.test.ts` asserts `session:start` creates a missing `tmp` directory in the checkout it runs in.
- **AC-002** (FR-002): `harness/tests/factorySkills.test.ts` (or the docs ratchet test that scans guidance) asserts the Windows shell rules text exists in `harness/docs/WORKFLOW.md`, `.opencode/agents/flow-wave.md` and `.agents/skills/flow-review/SKILL.md`.
- **AC-003** (FR-003): `harness/tests/gate.test.ts` covers a passing gate on a dirty tree and asserts the refusal message names the dirty path.
- **AC-004** (FR-004): `harness/tests/finishFeature.test.ts` induces a real merge conflict and asserts the thrown error names the conflicted file.
- **AC-005** (FR-005): `harness/tests/waveRunner.test.ts` injects a hook-failing `git commit` and asserts the manifest is unstaged afterwards and the remediation names `harness/config/waves.json`.
- **AC-006** (FR-006): `harness/tests/gitPush.test.ts` covers the rejected-then-pull-then-push success and the pull-fails recovery path; both without force flags.
- **AC-007** (FR-007): after migration, every pre-existing feedback row exists verbatim as a fragment under `harness/state/feedback/` (a migration self-check asserts the row count and that no row text was lost), `harness/tests/sessionStart.test.ts` digests fragments (recent rows, graduation tally), and `harness/tests/factorySkills.test.ts` plus `harness/tests/validation.test.ts` pass with the new home. <!-- lint-docs-ignore -->
- **AC-008** (FR-008): `harness/tests/sessionStart.test.ts` asserts recent handoffs print after STATE.md; `harness/tests/lintRatchetsDocs.test.ts` still passes with `STATE.md` inside its 40-line budget; the dated bullets migrated into `harness/state/handoffs/` fragments exist and `STATE.md` points at the folder. <!-- lint-docs-ignore -->
- **AC-009** (FR-009): a harness test asserts `harness/githooks/pre-commit` sets `NODE_NO_WARNINGS=1`; a manual PowerShell check (recorded in `review.md`) confirms a trivial commit exits 0 with no NativeCommandError from Node warnings.
- **AC-010** (FR-010): the clipboard spec contains no fixed `waitForTimeout` before clipboard reads (asserted by a grep ratchet or code review in `review.md`), and the realgit suite's timeout/serialization change keeps two consecutive `npm test` runs green.
- **AC-011** (FR-011): `git check-ignore .codegraph` exits 0 and `harness/docs/WORKFLOW.md` still documents the optional `codegraph` with `rg` fallback.

## Out of scope

- The seven pre-existing full-Playwright failures and the stale acceptance-evidence refresh workflow (spec 206 owns sweeping; `acceptance:verify` rerun budget stays a STATE Next item).
- Any change to the gate's level set, the wave-chain lock design beyond the named fixes, or the per-spec `cost.md` append (ADR 0029 already moved it into the owning spec).
- CodeGraph query quality or indexing configuration beyond the ignore entry.
- A real database or JSONL ledger for harness state (rejected in Approaches considered).

## Testing

- Focused harness Jest per phase (`npm run test:harness -- <file>` style single-suite runs for `startFeature`, `sessionStart`, `gate`, `finishFeature`, `waveRunner`, `gitPush`, `factorySkills`, `validation`, `lintRatchetsDocs`), the migration self-check for FR-007, two consecutive root `npm test` runs for FR-010, then `npm run lint:all` and the full `npm run gate` on Windows with `FLOW_PW_PORT=4399`. Mandatory `flow-review` (this spec touches `harness/` and `.opencode/agents/`), appended to `review.md`, before the final gate.

## Files

- `harness/bin/start-feature.js`, `harness/bin/session-start.js`, `harness/bin/gate.js` — scratch creation, digest inputs, stamp-refusal detail.
- `harness/lib/finishFeature.js`, `harness/lib/waveRunner.js`, `harness/lib/gitPush.js` — merge diagnostics, manifest-commit recovery, push retry.
- `harness/lib/sessionState.js` — feedback/handoff digests.
- `harness/state/feedback/` (new), `harness/state/handoffs/` (new), `harness/state/STATE.md`, `harness/state/HARNESS-FEEDBACK.md` (removed after migration). <!-- lint-docs-ignore -->
- `harness/githooks/pre-commit`, `.gitignore`.
- `.opencode/agents/flow-wave.md`, `.agents/skills/flow-build/SKILL.md`, `.agents/skills/flow-review/SKILL.md`.
- `harness/docs/WORKFLOW.md`, `harness/HARNESS.md`, `harness/README.md`.
- `src/__tests__/e2e/21-copy-paste-markdown.spec.ts`, `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts`.
- Harness tests listed in the acceptance criteria; evidence in [assessment.md](assessment.md).
