# Review — 210 deepseek spec assessment

- **Base**: `46c33cf` (`develop`); reviewed implementation commit `34e889c`, with follow-up fixes in the working tree on top of it.
- **Reviewer**: one bounded fresh `flow-review` subagent (session `ses_d604b65ffffeiW4piygrnXDwy9`), read-only, report-only, no nested agents.
- **Files inspected**: `git diff 46c33cf..34e889c`; `specs/210-deepseek-spec-assessment/`; `.agents/skills/flow-assess/SKILL.md`; moved Flow skills; `.agents/skills/speckit-*`; `.specify/` integration and assess extension; `.ignore`; `AGENTS.md`; `docs/adr/{0009,0019,0035,README,adr-catalog.tsv}`; `harness/{HARNESS.md,README.md,checks/lint-docs.js,docs/WORKFLOW.md,docs/DESIGN.md}`; `harness/tests/{lintDocs,factorySkills,harnessHygiene}.test.ts`; historical spec path updates.
- **Result**: no blocking findings (no critical or high).

## Findings

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| low | `AGENTS.md` (line 24), `.agents/skills/flow-build/SKILL.md` (line 82) | `tmp` scratch was described as logs/caches/worktrees only, while `flow-assess` allows throwaway prototypes under its `assess` scratch subfolder. | Added the throwaway-prototype exception to both statements. |
| low | `.agents/skills/flow-assess/SKILL.md` (lines 10, 22) | "Run as-is" could conflict with upstream `speckit-assess-decide` handing `go` to `/speckit-specify`. | Stated that the upstream stages are followed with `npm run spec:new` substituted for `/speckit-specify`, including in the `go` bullet. |
| low | `.agents/skills/flow-assess/SKILL.md` (lines 15, 20, 29) | Research and shape subagent limits could read as three each rather than one shared cap. | Both steps now use the shared three-subagent budget. |
| low | `docs/adr/0009-agent-docs-and-recipes.md:1-5` | `0035` amended `0009`, `0019` and `0029`, but reciprocal `amendedBy` fields were missing (also the pre-existing `0034`/`0035` gap on `0019`/`0029`). | Added `amendedBy` to `0009`, `0019` and `0029`; regenerated the ADR index/catalog. |

## Post-review hardening

- `.vscodeignore` now excludes `.agents/**`, `.specify/**` and `.ignore`, with a test assertion, so development tooling never ships in the VSIX (the existing list covered `.opencode/**` but not the new portable/tooling homes).
- `THIRD_PARTY_LICENSES.md` records the GitHub Spec Kit (specify-cli 1.5.1) MIT attribution for the installed `.specify/` files and generated skills.
- `harness/tests/lintDocs.test.ts` covers both upstream skill author signatures (`spec-kit-core` and quoted `github-spec-kit`).

## Verification

- `npm run lint:docs` — OK (197 files); Flow skills in `.agents/skills/` scanned, upstream `speckit-*` skipped.
- `npm run lint:specs` — OK (31 specs).
- `npm run lint:encoding` — OK.
- `npm test -- harness/tests/lintDocs.test.ts harness/tests/factorySkills.test.ts harness/tests/harnessHygiene.test.ts` — 3 suites, 32 tests passed.
- Reviewer verified `.ignore` discovery (`rg --files` lists the `.specify/` files), no remaining `.opencode/skills/flow-*` path references for moved skills, and upstream manifest checksums intact (0 mismatches).
- Smoke assessment wrote `intake.md`, `research.md`, `problem.md`, `concept.md`, `decision.md` only under `.specify/assessments/<slug>/`; the smoke directory was removed after inspection.
- `uvx --from specify-cli==1.5.1 specify integration status --json` — status `ok`, 0 missing/modified managed files.

## Residual risk

- `.specify/extensions/assess/` has no per-file hash check in the repository; drift is caught by `specify integration status`, not the gate.
- Cross-agent discovery of `.agents/skills/` by VS Code and Antigravity is documented behaviour, not tested here.
- The reviewer did not run a live end-to-end `/speckit-assess-*` pass or the full gate; the implementer ran the focused checks above and the gate before finish.
