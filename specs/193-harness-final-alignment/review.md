# Review — Harness final alignment (spec 193)

- **Base SHA**: `8ac856c` (develop at branch start; same as the plan commit).
- **Reviewed implementation**: `3d03ccd` (single implementation commit); review fixes landed in the commit immediately after it on this branch.
- **Reviewer**: one bounded fresh subagent (session `ses_d66308214ffeWhs5J6g3UW6CXZ`), report-only, no edits, no subagents.
- **Scope**: `git diff 8ac856c..3d03ccd` across `harness/`, `.opencode/`, `docs/adr/`, `specs/`, `src/__tests__/playwright/`, `package.json` and root routers.
- **Files inspected**: `specs/193-harness-final-alignment/{spec,plan}.md`; `harness/lib/{featureSpec,finishFeature,gate,validation,adrCatalog,acceptance,waveRunner,waveQueue,agentEval}.js`; `harness/bin/{start-feature,finish-feature,gate,agent-cost,adr-new}.js`; `harness/checks/lint-{acceptance,docs}.js`; `harness/config/{validation,waves}.json`; `harness/tests/{finishFeature,startFeature,adrNew,validation,gate,waveRunner,waveQueue,factorySkills,acceptance}.test.ts`; `docs/adr/{README,0029,0030}.md`; `harness/HARNESS.md`, `harness/README.md`, `harness/docs/{WORKFLOW,ACCEPTANCE,TESTING}.md`, `harness/state/{STATE,HARNESS-FEEDBACK}.md`, `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `harness/evals/README.md`.

## Findings

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| medium | `harness/lib/adrCatalog.js:232`, `harness/bin/adr-new.js:26` | `createAdr` interpolated the title raw into `title: "…"`, wrote an unvalidated `--today` date, and only validated by re-reading after writing, leaving a broken ADR on disk on error; a trailing `--title`/`--id`/`--today` with no value was silently ignored. | `title` is serialised with `JSON.stringify`, single-line enforced, date validated `YYYY-MM-DD`, and the scaffold is built and validated with `parseAdr` in memory before any write; missing option values error with exit 1. Covered by new `harness/tests/adrNew.test.ts` cases. |
| medium | `harness/bin/start-feature.js:78`, `harness/lib/featureSpec.js:29` | Spec existence and name inference checked the main checkout's working tree instead of the `--base` ref the worktree is created from, so an uncommitted/other-branch spec could be associated with a worktree that lacks it, or a committed one be rejected. | `normalizeSpecDir` and `findMatchingSpec` accept a `ref` option; `start-feature` validates explicit `--spec` and infers by name against `plan.base` (`git cat-file -e <ref>:<spec>/spec.md` and `git ls-tree -d --name-only <ref> specs/`). |
| medium | `.agents/skills/flow-build/SKILL.md:101`, `harness/HARNESS.md:60`, `harness/docs/WORKFLOW.md:240` | Flow-build and `HARNESS.md` put the feedback-row append after the gate with no commit step, while `finishFeature` refuses a dirty tree and a post-gate commit invalidates the stamp; `WORKFLOW.md` implied `finish-feature.js` writes the row. | All three now say to append and commit the `HARNESS-FEEDBACK.md` row before the final commit and gate; `WORKFLOW.md` states explicitly that `finish-feature.js` does not write that row. `flow-wave.md` already had the correct commit-then-gate order. |
| low | `harness/bin/agent-cost.js:78` | `--record` trusted the association without validating the spec in the repo, and its file header differed from `finishFeature`'s. | Both paths use the shared `costFileHeader(spec)` in `harness/lib/agentCost.js`; the association goes through `normalizeSpecDir(repo, …)` with a clean error message. New `harness/tests/agentCost.test.ts` cases cover `record` and the CLI `--record --spec` path. |
| low | `harness/lib/gate.js:97`, `harness/bin/gate.js:21` | `runGate` defaulted `tier` against `develop` even when the caller computed `steps` for another `--base`, so a stamp could record the wrong tier. | `harness/bin/gate.js` passes `tier: tierFor(worktree, base)` alongside `steps`. |
| low | `harness/tests/` | Missing coverage for quoted/invalid-date `adr:new` input, non-`.md` spec artifacts in the documentation tier, and `agent-cost --record`. | Added cases in `harness/tests/adrNew.test.ts`, `harness/tests/validation.test.ts` (spec `.json`/`.png` artifacts) and `harness/tests/agentCost.test.ts`. |

No critical or high correctness, security, data-loss or contract findings.

## Tests run

- `npm run test:harness` — 29 suites, 357 tests passed (after review fixes).
- `npm run lint:docs` (94 files), `npm run lint:specs` (14 specs), `npm run lint:acceptance` (7 checklists, 31 complete items), `npm run lint:evals` (14 tasks), `npm run lint:adr-catalog` (29 ADRs) — all passed.
- `npm run lint:all` and `npm run gate` run on the final HEAD before `feature:finish`.

## Residual risk

- The normal `feature:start` then `spec:new` inside a worktree flow leaves the branch unassociated until `feature:finish --spec <spec-folder>` is passed (intended per FR-005, slightly friction-prone).
- A documentation-only branch gates with the documentation tier only (no build, Playwright or E2E) by design (ADR 0030).
