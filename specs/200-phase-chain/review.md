# Review: spec 200 — phase-chain (planning review)

## Scope

- Planning review before owner approval; no implementation exists yet. Reviewed: `specs/200-phase-chain/spec.md`, `plan.md`, `tasks.md` against `harness/lib/waveQueue.js`, `harness/lib/waveRunner.js`, `harness/bin/chain-next.js`, `harness/bin/wave-finish.js`, `.opencode/agents/flow-wave.md`, `harness/githooks/pre-commit`-adjacent docs, `harness/tests/wave*.test.ts`, `harness/tests/factorySkills.test.ts`, and `specs/198-dmn-form-modelers/tasks.md`.

## Reviewer

Fresh bounded subagent (session `ses_d643adda8ffeJOVtbh62rRzZJ9`), report-only; probed `validateManifest` live with the proposed entries and checked every named file, test and doc pointer.

## Findings and resolutions

- **Blocker** AC-004 pinned all three manifest entries to `pending` — self-breaking: `wave:next` commits `running` for the current phase before its worktree exists, so Phase B's own full-Jest gate would fail on its own chain state and deadlock the chain. **Fixed**: AC-004 (and T005) assert exact id/tasks/title/spec/plan/branch/name with each `status` one of `pending`/`running`/`done`; the trap is also recorded in `plan.md` risks.
- **High** FR-007 omitted the required `title` for each entry (`validateManifest` requires it; kickoff and `opencode run --title` use it). **Fixed**: titles `Spec 198 Phase B — DMN`, `Spec 198 Phase C — Forms`, `Spec 198 Phase D — Closeout` (probed valid).
- **Medium** `harness/tests/factorySkills.test.ts:117` asserts `/one session per phase/i` against WORKFLOW.md. **Fixed**: FR-005 requires the rewritten paragraph to retain the phrase (assertion stays green) and AC-003 adds the never-"fresh session" clause.
- **Medium** FR-004's develop-side tail was under-mechanised (removed worktree cwd; direct develop commits unblessed). **Fixed**: `cd` to the main checkout first; develop-side edits land as direct commits on `develop` like the chain's own manifest commits.
- **Medium** review.md rule could rewrite earlier phases. **Fixed**: append a new `## <phase id>` section, never rewrite or delete earlier sections.
- **Medium** reviewer dispatch failure semantics unspecified. **Fixed**: a failed `flow-review` dispatch is a blocker to report, never a reason to skip.
- **Low** FR-006 pointed at a nonexistent "Finish step" section. **Fixed**: § 6 Build's finish/report bullets.
- **Low** FR-002's kickoff wording was elided. **Fixed**: exact sentence template given (single-task phase prints just that id).

## Checked and clear

- The FR-007 entry shape validates against today's `validateManifest`; `T002`–`T013` are exactly spec 198's unchecked tasks and match the Phase B/C/D groupings.
- Permission denies in `flow-wave.md` cover phases unchanged (no push, no `feature:finish`, no `wave:next`, no manifest edits).
- `resolveWaveId` via checked-out branch works for phase worktrees; `FLOW_WAVE_ID` is set by the runner; `--spec` cost association is real and tested.
- `session:start` cleanup cannot sweep a running phase worktree (unmerged/0-commit worktrees are kept).
- No `--max-waves` is used, so no cap interplay; every named doc target exists.

## Verdict after fixes

READY for owner approval and the DeepSeek build session, subject to `lint:specs`/`lint:docs` and the docs-tier gate on the spec commit.

## Implementation review

- **Scope**: uncommitted diff against base `182025e8bb58702fdfc163bbd2cd535a6489d026` in the `phase-chain` worktree: `harness/lib/waveQueue.js`, `.opencode/agents/flow-wave.md`, `harness/docs/WORKFLOW.md`, `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md`, `.agents/skills/flow-build/SKILL.md`, `harness/config/waves.json`, `harness/tests/waveQueue.test.ts`, `harness/tests/waveRunner.test.ts`, `harness/tests/factorySkills.test.ts`.
- **Reviewer**: fresh bounded `general` subagent (session `ses_d642e1db7ffeaXvd0JJtdyyY5w`), read-only, <=25 tool calls; inspected the diff plus `harness/lib/waveRunner.js`, `harness/tests/waveCli.test.ts` and the surrounding docs/agent files. Focused Jest (4 suites, 66 tests), `lint:docs` and `lint:specs` were green before dispatch.
- **Findings and resolutions**:
  - **Medium** final-phase tail raced `runFinish` auto-next when a later entry exists (`harness/lib/waveRunner.js:437`, `.opencode/agents/flow-wave.md:90`). **Fixed**: `flow-wave.md` step 5 and `WORKFLOW.md § Refactor wave chain` state a final phase must be the last queued entry so auto-next starts nothing while the tail runs (spec 198 Phase D is last).
  - **Medium** develop-side direct commits lacked a gate stamp (`flow-wave.md:88` vs `:90`). **Fixed**: step 3 and step 5 explicitly exempt those doc-only tail commits, matching the chain's own manifest commits; Workflow records the direct-commit rule.
  - **Low** final-phase status wording assumed a tail always exists. **Fixed**: status advances in step 5 only when a develop-side tail applies, otherwise in step 1, and only when no unchecked task remains.
  - **Low** steps 4 and 5 both appeared to invoke `wave:finish`. **Fixed**: step 5 is now explicitly "after step 4" with a single `wave:finish` call.
  - **Low** weak never-"fresh session" test (`factorySkills.test.ts:143-152`). **Fixed**: both `WORKFLOW.md` and `AGENTS.md` assertions match the exact banned phrase with whitespace tolerance.
  - **Low** manifest-order assertion missing in the spec-198 contract test (`waveQueue.test.ts:144-175`). **Fixed**: asserts `spec-198-b`, `spec-198-c`, `spec-198-d` order.
  - **Low** stale manifest description (`harness/README.md:36`). **Fixed**: now "the ordered wave and spec-phase manifest".
- **Re-review**: no critical or high findings; all findings were fixed and covered by the focused suite + lints re-run. Residual risk: the live chain start and final-phase develop-side tail semantics are exercised only when Phase D runs; a failed `wave:finish` still stops the chain with the worktree kept for recovery.
