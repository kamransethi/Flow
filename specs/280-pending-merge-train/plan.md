# Implementation Plan: pending-merge-train

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-01

## Approach

- Record the 2027-01-01 snapshot of everything pending merge, push or landing across the Flow repository, the `flow-ops-private` control plane and the public `flowintel` repository.
- Land items in a serial train: unblock first, then small high-value fixes, then the large active diagram feature, then control-plane sync, then cleanup and record fixes.
- Keep each item in its own branch/spec/finish flow; this plan only fixes order, collisions, ownership and verification. Recheck live git state and spec numbers before each finish.

## Pending merge inventory — Flow repository (observed 2027-01-01)

`origin/develop` was at `b6e9382b`; the main checkout was dirty with four spec-review artifacts. Evidence commands: `git for-each-ref`, `git rev-list --left-right --count origin/develop...<branch>`, `git worktree list`, `git status --short`.

| Item | Git state | Contents / evidence | Blocker | Target |
| --- | --- | --- | --- | --- |
| `origin/fix-crlf-lane-hygiene` | Pushed; 5 ahead / 23 behind `origin/develop`; prior full gate green on `465affdc` | Root LF fix (`.editorconfig`, `.gitattributes`, Jest `GIT_CONFIG_NOSYSTEM`, `scripts/lib/lfGitEnv.js`, real-git test env) and unattended-lane hygiene (`AGENTS.md`, `.opencode/agents/flow-wave.md`, `harness/tests/lineEndings.test.ts`, `harness/tests/laneHygiene.test.ts`); 25 files in branch diff | Spec folder `275-crlf-lane-hygiene` collides with `specs/275-diagram-save-host-apply`; `review.md` predates spec-279 metadata block; touches mandatory review paths | Renumber to **281**; integrate fresh develop; fresh `flow-reviewer`; re-gate; finish | <!-- lint-docs-ignore -->
| `unified-diagram-experience` | Pushed; 3 commits ahead / 0 behind (`a46eb071`, `9ab46000`, `0de1a51b` = spec 276 phases 1–2); worktree has 44 changed paths, active session editing/running Playwright | Spec `specs/276-unified-diagram-experience` is Draft, tasks 0/20; `spec-review.md` verdict `needs-changes`; uncommitted phase 3–5 WIP removes/replaces viewer panels and app files | Active session `ses_d2bec5ad5ffdimEjcuNo1W6B8o` owns the worktree; Vega-Lite registry-row ownership conflict with spec 233; scan-scope and Surfaces findings; no fresh code review/gate | No touch until session hands off; resolve spec 276/233 ownership; complete or park phases 3–5; fresh review, full gate, acceptance/visual; finish |
| Local `flow-knowledge-index` (and older duplicate `knowledge-index-harness`) | Local only, unpushed; no merge base with `origin/develop` (pre-rewrite history); 2 new commits `36c0ff20` + `e71cd7a5` on top of old history | `harness/config/capability-registry.json` (114 entries), generator/lint, finish-time update, schema/rule commits; `develop` has no registry file; lane `ceef44944c8c` skipped full gate and `flow-review` | Old history cannot merge; needs cherry-pick of the two commits; review artifact and full gate missing; duplicate older branch | Cherry-pick onto fresh branch; fresh review (touches `harness/`, `AGENTS.md`); full gate; finish; delete `knowledge-index-harness` after | <!-- lint-docs-ignore -->
| `docs-changelog-overnight` | Local branch + clean worktree; 2 ahead / 27 behind; unique commit `ac55d647` | Real fixes still missing on develop: README CLI examples (`flow doc onboarding` → `flow get-doc onboarding` and update-note flag), get-started Doctor checks, knowledge page Undo-last-share, delete orphan `media/readme/office.gif`, update `harness/tests/releaseChecks.test.ts` / `src/__tests__/cli/quickWins.test.ts`, add spec/feedback | Spec folder `274-docs-changelog-overnight` collides with `specs/274-remove-upstream-attribution`; branch 27 behind; touches `harness/tests/` and `src/__tests__/` | Cherry-pick `ac55d647`; renumber to **282**; docs/test gate; fresh review if mandatory paths hit; finish |
| `file-is-truth-apply-to-note` worktree (spec 278) | Branch pointer `f931a186` already merged/historical; 31 modified tracked files + new `src/editor/blockSourceApply.ts`, `src/__tests__/editor/blockSourceApply.test.ts`, `src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` uncommitted; old untracked spec copy, branch note and handoff; base 17 behind develop | `specs/278-file-is-truth-apply-to-note` on develop is Implemented with tasks checked and evidence/review, but develop has no `blockSourceApply.ts`; review is old format with Base `cd6f38c5` | Work uncommitted; duplicate old spec copy; old-format review fails spec-279 `lint:review`; must not lose working tree | Recover diff onto fresh branch from develop; keep develop's spec 278 and drop duplicate copy; align branch note/handoff; fresh `flow-reviewer` metadata; `acceptance:verify` 188/201/215; full gate incl. visual; finish | <!-- lint-docs-ignore -->
| Dirty main checkout `develop` | 4 files: modified `specs/276-unified-diagram-experience/spec-review.md`; untracked `specs/275-diagram-save-host-apply/spec-review.md`, `specs/278-file-is-truth-apply-to-note/spec-review.md`, `specs/279-review-harness/spec-review.md` | Assessment-session review artifacts; spec 276 review is the newer `needs-changes` pass; 275/278/279 are pass reviews | Undecided commit vs discard; blocks clean-tree work | Phase 0: commit as spec-review records or explicitly discard; do not silently stash |
| Local `comment-slash-residue` + worktree; local `spec-275-file-is-truth-apply-to-note`; detached `/srv/dev/workspaces/flow-rc-20261230`, `/srv/dev/workspaces/flow-rc-final`, `/srv/dev/workspaces/flow-rc-test` | Clean worktrees; local branches not pending content | `comment-slash-residue` is pre-rewrite duplicate of merged `origin/comment-slash-residue` (only old `sample-image.png` differs); `spec-275-file-is-truth-apply-to-note` is a merged historical pointer; RC worktrees are clean detached candidates | Cleanup only after checking nothing unique remains | Delete stale worktrees/branches; optional prune of merged remote branches |
| Develop record gaps (no branch) | Tracked specs on `develop` | `specs/279-review-harness/checklist.md` 10 items unchecked and gate evidence references older HEAD `c7c3ffb5`; `specs/275-diagram-save-host-apply/spec.md` names nonexistent test files (`markdownCodeRanges.test.ts`, `diagramPanelApplyError.test.tsx`); spec 278 status ahead of code | Follow-up docs/spec fixes | Phase 4: fix in docs commits or the owning finish | <!-- lint-docs-ignore -->

## Pending merge inventory — private / control-plane (observed 2027-01-01)

| Item | Git state | Contents / evidence | Blocker | Target |
| --- | --- | --- | --- | --- |
| `flow-ops-private` `session-map` | Clean worktree `flow-ops-topology`; 2 commits ahead of `main` (`056a04c` handoff watcher, `ae9f179` session map); no `origin/session-map` remote | Includes `session-handoff-reader` (`056a04c`), which is pushed as `origin/session-handoff-reader` but not merged into `main` | Unpushed (credential isolation masked GitHub credentials in APPSERV lane); `session-map` contains both commits | Push from credentialed machine; merge/fast-forward `main` to `ae9f179`; verify live `/srv/flowctl` matches |
| Older `flow-ops-private` remotes | `origin/delegation-verification` (`2045939`, 2 ahead/11 behind `main`); `origin/spec003-speculative-gates` (`3252b16`, 1 ahead/11 behind) | Older flowctl features; likely superseded by 12-31 reliability/P0 work | Triage needed | Merge only unique still-needed commits; close branches otherwise |
| `flow-ops-private` checkout hygiene | Canonical checkout is on `flow-knowledge-index` with 1 unpushed commit `89660ec`; dirty `reports/gate-nightly.json`, untracked `verdict_flow.md`; branch 21/22 ahead / 32 behind `origin/main` | FlowIntel deployment branch plus unpushed npm/PyPI blocker note | Branch long-lived by design; unpushed commit; dirty files | Push `89660ec`; decide commit of dirty report and `verdict_flow.md`; keep FlowIntel branch separate from `main`; switch checkout to `main` for flowctl merges | <!-- lint-docs-ignore -->
| Live `/srv/flowctl` drift | Live vs `flow-ops-topology` copy: `flowctl.py`, `sessions_web.py`, `session_map.py`, `session_handoff_watch.py`, `machines.json`, `test_chaos.py` same; live `sessions.py` untracked in repo; live `test_flowctl.py` differs; `desired.json` newline-only diff | Deployed flowctl code equals `session-map` branch; drift is in helper/tests/whitespace | Reconcile before/with `session-map` merge | Copy/commit `sessions.py` and test parity into `session-map`; verify live and repo match after merge |
| `flowintel` public repo | Clean `main`, 1 ahead of `origin/main` (`755f9ef docs(packages): point placeholder READMEs to FlowIntel repo`) | Unpushed docs commit | Push only | Push `main` to origin |
| Workstation execution-node follow-ups | No branch yet | From 2027-01-01 investigation: Windows lane launch payload sent as argv base64 (`/srv/flowctl/flowctl.py` start_lane); default `opencode.json` and `.opencode/agents/flow-wave.md` pinned to exhausted `opencode-go` model; flowctl proof verifier rejects private-repo branches as “not pushed to origin” | Not started | After merge train: branch with tests for long-prompt launch, model fallback/default, private-repo proof handling |

## Merge train

### Phase 0 — unblock

1. Do not edit bytes under the `unified-diagram-experience` worktree while session `ses_d2bec5ad5ffdimEjcuNo1W6B8o` runs; wait for its handoff or owner stop.
2. Resolve the dirty `develop` spec-review files by explicit commit (documentation tier) or discard decision; do not stash.
3. Recheck next free spec numbers: reserve **281** for `crlf-lane-hygiene`, **282** for `docs-changelog-overnight`; recheck before each finish because the number must be free on fresh `origin/develop`.

### Phase 1 — small high-value fixes

1. **`fix-crlf-lane-hygiene`** (target 281): rebase onto fresh develop; rename spec folder and references; refresh `review.md` to spec-279 metadata with fresh `flow-reviewer` (mandatory paths `harness/`, `AGENTS.md`, `.opencode/agents/flow-wave.md`); run gate; finish and verify `git branch --no-merged origin/develop` no longer lists it.
2. **`file-is-truth-apply-to-note`** (spec 278): recover the worktree diff onto a fresh branch from develop; commit code/tests; keep develop's spec 278, drop duplicate old spec copy; update branch note/handoff and review metadata; run `acceptance:verify` for specs 188, 201, 215; run full user-visible gate including `test:visual`; finish.
3. **Capability registry**: cherry-pick `36c0ff20` and `e71cd7a5` onto a fresh branch; run full gate including `lint:capability-registry` and harness tests; fresh `flow-reviewer` artifact; finish; remove `knowledge-index-harness`.
4. **`docs-changelog-overnight`** (target 282): cherry-pick `ac55d647`; rename spec folder and references; verify doc edits against current develop; run docs/test gate and fresh review for changed `harness/tests/` and `src/__tests__/`; finish.

### Phase 2 — large feature

1. **`unified-diagram-experience`** (spec 276): after the active session ends, evaluate its handoff and uncommitted WIP; resolve the spec-review findings (Vega-Lite ownership with spec 233, legacy-symbol scan scope, Surfaces list); integrate fresh `origin/develop`; run fresh `flow-reviewer`, full gate, acceptance/visual verification; finish. If phases 3–5 are incomplete, land only a coherent completed slice or park the branch with a handoff rather than merging partial WIP.

### Phase 3 — control plane and FlowIntel

1. Push `session-map` from a credentialed machine; merge `session-handoff-reader` and `session-map` into `flow-ops-private` `main`; reconcile live `/srv/flowctl` drift (`sessions.py`, tests, whitespace) and verify live/repo parity.
2. Triage and merge or close `origin/delegation-verification` and `origin/spec003-speculative-gates`.
3. Push `flow-ops-private` `89660ec`, handle dirty `reports/gate-nightly.json` and `verdict_flow.md`, and push `flowintel` `755f9ef`. <!-- lint-docs-ignore -->
4. Branch and implement the workstation execution-node fixes with regression tests.

### Phase 4 — cleanup and records

1. Delete stale worktrees/branches (`comment-slash-residue`, merged `spec-275-file-is-truth-apply-to-note`, detached RC worktrees) and optionally prune merged remote branches.
2. Fix develop record gaps: check off `specs/279-review-harness/checklist.md` and update its gate evidence HEAD; fix stale test paths in `specs/275-diagram-save-host-apply/spec.md`; align spec 278 status/evidence with landed code.
3. Update this spec: check tasks, record finish SHAs and set status.

## Verification per item

- Gate tiers/levels come from `harness/config/validation.json`: `build:debug`, `lint:all`, `lint:review`, `test`, `test:playwright:smoke`, `test:e2e:smoke`, plus `test:visual` when `src/webview/` or `src/shared/` changes; documentation tier for `.md` under `specs/`, `docs/adr/`, `harness/state/`.
- Mandatory review paths (`src/shared/`, `harness/`, `.opencode/agents/`, `src/editor/webviewShell.ts`, `src/core/graph/uvRuntime.ts`, `src/core/graph/diagramCli.ts`) require a `review.md` metadata block with `Base`, `Head`, `Reviewer`, `Model` and `Verdict`; run `npm run check:review-model` before dispatch and let `flow-reviewer` write the artifact.
- User-visible changes run acceptance re-verification for affected checklists and `test:visual`; specs with screenshots refresh tracked evidence only.

## Risks and out of scope

- The inventory can change while this plan is executed; recheck branches, active sessions, dirty files and spec numbers before every finish.
- `docs-changelog-overnight` is 27 commits behind and its doc edits may need manual reconciliation with later develop copy.
- `unified-diagram-experience` active session may leave partial phase 3–5 changes; do not merge partial WIP.
- Control-plane pushes depend on a credentialed machine; APPSERV lanes cannot push private repo branches under secret isolation.
- This plan does not implement code changes, publish releases or delete remote branches without owner approval.
