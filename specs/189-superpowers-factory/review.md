# Review — Superpowers discipline on the Flow software factory

- **Base SHA**: `afd322c` (develop at branch start).
- **Reviewed implementation**: `ddcd692` (complete implementation before review); fixes re-reviewed at `3e7f8fa`; final low fix `6b97e54` applied after re-review and verified by the focused suite.
- **Reviewer**: one bounded fresh subagent (session `ses_d66cb3e0bffeGFLwV1QA3bbAC6`), report-only, no edits and no subagents; the same session performed the bounded re-review of fixes.
- **Scope**: `afd322c..ddcd692` plus fix diff `ddcd692..3e7f8fa`; checked independently against the spec/plan, not only prose.
- **Files inspected**: `harness/lib/specs.js`, `harness/checks/lint-specs.js`, `harness/checks/baselines/spec-understanding-baseline.json`, `harness/tests/specNew.test.ts`, `harness/tests/lintSpecs.test.ts`, `harness/tests/factorySkills.test.ts`, `harness/tests/lintRatchetsDocs.test.ts`, `.agents/skills/flow-build/SKILL.md`, `.agents/skills/flow-debug/SKILL.md`, `.agents/skills/flow-review/SKILL.md`, `.opencode/agents/flow-wave.md`, `AGENTS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `harness/state/STATE.md`, `docs/adr/0027-superpowers-skills-on-harness.md`, `docs/adr/0019-harness-lifecycle-and-acceptance.md`, generated ADR index/catalog, the three new eval task JSON files, `harness/evals/README.md`, `harness/lib/agentEval.js` check semantics, this spec/plan/tasks/checklist.

## Findings

No critical or high findings. Six low findings, all resolved:

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| low | `harness/checks/baselines/spec-understanding-baseline.json:2` | Comment said a missing Understanding fails as stale/invalid although listed legacy specs are exempt. | Corrected the baseline comment in `3e7f8fa`. |
| low | `harness/checks/lint-specs.js:128-140` | Placeholder heuristic accepted `TODO: ...` text, heading-only content and a lone bold sentence; it skipped bold concrete prose. | Restricted label handling to known scaffold labels, ignored headings and `TODO`/`TBD`/`TBA` lines, and added test cases in `3e7f8fa` and `6b97e54`. |
| low | `harness/evals/tasks/review-artifact-for-contract-change.json:5` | Prompt did not ask to fulfil `lint-specs` (Understanding/FR/AC/tasks/plan), so a literal-compliant solution could fail the command check. | Prompt now asks for valid Understanding, FR/AC, plan, tasks and checklist (`3e7f8fa`). |
| low | `harness/evals/tasks/debug-reproduction-record.json:16` | Regression check accepted `hypothesis`, already covered by the root-cause check, so a record without a regression check could pass. | Check now requires regression/failing-test/focused-test wording (`3e7f8fa`). |
| low | `.agents/skills/flow-debug/SKILL.md:8-10` and `.agents/skills/flow-debug/SKILL.md:28-30` | Return-to-`flow-build` routing did not say how approval works when the fix changes plan/scope. | Step 5 now returns for approval before editing when the fix changes plan/scope; intro/step 6 route back after verification (`3e7f8fa`). |
| low | `harness/state/branches/superpowers-factory.md:5` <!-- lint-docs-ignore --> | Branch note still said implementation had not started. | Updated to the completed implementation/review status; `feature:finish` deletes branch notes on merge. |

Re-review verdict (`3e7f8fa`): no critical/high issues introduced; four findings resolved and the remaining two low notes addressed by `6b97e54` (bulleted TODO placement, tested) and this branch-note update.

## Tests and evidence

- Focused: `npm test -- harness/tests/specNew.test.ts harness/tests/lintSpecs.test.ts harness/tests/factorySkills.test.ts harness/tests/agentEval.test.ts` — 4 suites, 51 tests passed.
- Full harness: `npm test -- harness/tests` — 28 suites, 334 tests passed.
- `npm run lint:docs` OK (78 files); `npm run lint:specs` OK (10 specs); `npm run lint:evals` OK (14 tasks); `npm run generate:adr-catalog -- --check` up to date (27 ADRs).
- No `src/`, `skills/`, `skills-lock.json` or `package.json` changes; STATE is 31 physical lines; ADR metadata/amends/catalog consistent.

## Residual risk

- Understanding placeholder detection and skill routing are heuristics/instructional checks, not behavioural proof.
- The three factory-discipline eval tasks check produced artifacts only: they cannot prove reproduction happened before a fix, conversation quality or reviewer independence.
- No live `eval:agent run` trials or skill-behaviour runs were executed; review independence is recorded as reviewer context in this artifact, not cryptographic proof.
