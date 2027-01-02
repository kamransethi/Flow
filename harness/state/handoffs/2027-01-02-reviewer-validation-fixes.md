# 2027-01-02 - reviewer validation fixes (spec 282)

Fixed the reviewer validation frictions from spec 281: reviewer artifacts are writable from worktree-relative paths, the review contract checks stale tests/specs, shell guidance works on PowerShell and POSIX, advisory spec review is required and visible, and the worktree session Location is documented for permissions and cost tracking.

## Done

- Both reviewer agents allow editing their artifact under `specs/*/` and `.opencode/worktrees/*/specs/*/`, keeping deny-all/read-only rules.
- `flow-review` skill and `flow-reviewer` require checking existing tests, fixtures and specs that assert old behaviour for changed surfaces.
- Shell guidance in both reviewers, `flow-wave`, `flow-review` and `WORKFLOW.md` is host-agnostic (Windows PowerShell 5.1 or POSIX).
- `flow-build` requires dispatching `flow-spec-reviewer` before implementation for spec-kit specs; new-spec checklists include a spec-review item; `lint:specs` prints a non-failing advisory notice for non-Draft post-cutoff spec-kit specs missing `spec-review.md`.
- `feature:start` output and `flow-build`/`WORKFLOW.md`/`HARNESS.md` tell the parent to make the worktree the session Location (a shell `cd` alone does not move it) so worktree-relative reviewer permissions and cost tracking use the worktree.
- Harness tests updated in `factorySkills`, `harnessHygiene`, `lintSpecs`, `specNew` and `startFeature`.

## Decisions

- Spec review stays advisory (owner decision 2027-01-02) but is reliably invoked; no gate-blocking `spec-review.md`.
- The `intel-ctrl-harness` FlowIntel/FlowCtrl recommendation remains a separate follow-up and is not folded into spec 282.
- Finished spec 279/281 records are not rewritten; the retro gaps are recorded in spec 282 and the feedback row.

## Checks run

- Focused harness Jest: `factorySkills`, `harnessHygiene`, `lintSpecs`, `specNew`, `startFeature` (69 tests) passed; `npm run test:harness` 49 suites passed after the review artifacts landed.
- `flow-spec-reviewer` wrote `spec-review.md` itself from the worktree Location (pass; the live permission test).
- `flow-reviewer` wrote `review.md` itself from the worktree Location (pass at Head `95fa0a33`).
- `npm run lint:all` (626 docs, 100 specs), `npm run check:review-model` and full `npm run gate` passed on the final HEAD before finish.

## Notes

- Review artifact: `specs/282-reviewer-validation-fixes/review.md`.
- Feedback row: `harness/state/feedback/2027-01-02-reviewer-validation-fixes.md`.
