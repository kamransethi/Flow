# 2027-01-01 - review harness (spec 279)

Pinned named reviewer agents (`flow-reviewer`, `flow-spec-reviewer`) to `openrouter/~z-ai/glm-flash-latest`, made `lint:review` a gate level requiring a `review.md` metadata block covering mandatory-risk diffs, and added `check:review-model` preflight to `session:start` and `wave:next`.

## Decisions

- `lint:review` is a gate level (`validation.json` `always` + `documentation.levels` + risk-tier plans), not part of `lint:all`, so pre-commit does not block the first commit before review.
- `review.md` metadata block: `Base` (merge-base), `Head` (reviewed commit), `Reviewer`, `Model`, `Verdict` (`pass` or `needs-changes` with `Owner disposition`). Multiple blocks support appended wave phases; only `specs/` and `harness/state/` may change after `Head`.
- Reviewer agents are read-only except writing their own artifact; `flow-wave` keeps its name and model pin; `opencode.json` is unchanged.
- Spec review is advisory (`spec-review.md`), not gate-blocking.

## Verification

- `npm run test:harness`: 49 suites / 559 tests passed.
- `npm run lint:all`, `npm run lint:docs`, `npm run lint:specs`, `npm run check:review-model`: passed.
- Mandatory `flow-reviewer` review: first pass `52b8bc1f` (7 Low findings), fix commit `a84780c2` re-reviewed with Verdict pass; see `specs/279-review-harness/review.md`.
- Gate and `feature:finish` run on the final committed HEAD.

## Residual / next

- Reviewer model is GLM Flash Latest; change the `model:` line in both reviewer agent files when moving to a stronger model.
- No automatic model fallback; preflight fails fast and `lint:review` still requires the artifact.
- `lint:review` proves artifact presence and diff coverage, not reviewer independence.
