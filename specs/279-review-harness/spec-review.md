# Spec review — 279-review-harness

- **Spec**: specs/279-review-harness
- **Verdict**: pass
- **Reviewer**: flow-spec-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest

Reviewed spec.md / plan.md / tasks.md / checklist.md against HEAD b6e9382b. Shell was denied (read-only review), so runtime results are taken from recorded evidence; all code claims below were verified by file reads and greps.

## Verified points

- FR-001 ✓ `.opencode/agents/flow-reviewer.md` and `flow-spec-reviewer.md` exist with `mode: subagent`, `model: openrouter/~z-ai/glm-flash-latest`, deny-all + read/glob/grep, edit scoped to the artifact globs, read-only git shell allows (incl. `git merge-base*`), `steps: 40`; `flow-wave.md` untouched.
- FR-002 ✓ `harness/lib/reviewPolicy.js:9-16` trigger list matches spec.md:53 exactly; `harness/checks/lint-review.js` implements merge-base coverage, ancestor check (fail-closed), needs-changes + Owner disposition, multi-block any-valid-passes; `validation.json:5,22` has `lint:review` in `always` and `documentation.levels`; `package.json:2952` confirms it is not in `lint:all`; missing base ref fails loudly (`lint-review.js:84-90`).
- FR-003 ✓ `reviewerModel.js` (injectable runner, 30s timeout, fail-closed on missing pin/CLI failure); `check-review-model.js` exits non-zero; `session-start.js:158-170` + `sessionState.js:109-120` print status/warning; `waveRunner.js:333-340` throws before any state mutation or launch.
- FR-004/FR-005 ✓ `WORKFLOW.md § Review` (lines 380-404) and AGENTS.md routing name the agents, metadata block, `lint:review`, `check:review-model` and failed-dispatch blocker; `flow-build` names the advisory `spec-review.md` step (asserted in `factorySkills.test.ts:144-158`); no gate check reads `spec-review.md` (`reviewFiles()` only matches `review.md`).
- FR-006/AC-002 ✓ `lintReview.test.ts` covers all specified negatives (missing artifact, stale Head, uncommitted-after-Head, untracked trigger, wrong Base, needs-changes without disposition, Head-not-ancestor, unresolvable base) plus prefix acceptance and multi-block cases; `validation.test.ts:27-101`, `reviewerModel.test.ts`, `sessionStart.test.ts`, `harnessHygiene.test.ts:20-21` match their ACs. Tasks are all checked and map 1:1 to FRs/ACs.

## Findings

| Severity | Where | Finding |
|---|---|---|
| Low | `specs/279-review-harness/checklist.md:3-12` | All ten checklist boxes are unchecked while `spec.md:6` declares `Status: Implemented` and `tasks.md` is fully checked. The gate lints checked *tasks*, so this is not a gate failure, but the checklist contradicts the status and should be ticked or the status reverted. |
| Low | `specs/279-review-harness/spec.md:74` (AC-008) | Gate-green evidence is for the finish-gated HEAD `c7c3ffb5` (cost.md finished row); develop has since moved two commits (`13cfd9a4`, `b6e9382b`, specs/ + harness/state/ only) with no fresh stamp on `b6e9382b`. Docs/state-only, so a documentation-tier rerun is near-certain to pass, but the AC's "green on the committed HEAD" is only indirectly evidenced. |
| Info | `specs/279-review-harness/review.md:79-84` | Latest review block records Head `c7c3ffb5` vs current HEAD `b6e9382b`; the two intervening commits touch only allowed-after-review paths, so coverage logic is unaffected, and `lint:review` passes trivially on a clean develop (no trigger changes). |
| Info | `harness/lib/reviewPolicy.js:131` | `Model` is required but its value is never compared to the pinned model — consistent with the spec's recorded exclusion ("artifact presence and diff coverage, not reviewer independence", spec.md:30), not a defect. |
| Info | spec.md:56 (FR-005) | The spec could not be spec-reviewed by its own new agent during implementation (chicken-and-egg); this file closes that advisory gap retroactively. |

## Residual risk

- Reviewer independence is unverified by design (self-recorded artifact); a reviewer could write its own pass verdict — accepted exclusion in spec.md:30.
- Runtime verification was impossible this session (shell denied): `test:harness`, `lint:docs`, `lint:specs` and `check:review-model` results rely on the recorded evidence in `review.md` and the cost row rather than fresh runs.
- GLM Flash Latest is a fast, shallow model; subtle spec/design findings may be missed. Model change is one frontmatter line per agent.
