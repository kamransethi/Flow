# Review — 279-review-harness

- **Base**: 1dc5ceafd5744f2223c61c46ae8acd8bcb039913
- **Head**: 52b8bc1fed7a338499d1dd6e8909604a2b564998
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

## Scope

Single commit `52b8bc1f` on top of `develop` (`1dc5ceaf` = merge-base, verified via `git rev-parse`; tree clean at HEAD). Reviewed the full diff: `harness/checks/lint-review.js`, `harness/lib/reviewPolicy.js`, `harness/lib/reviewerModel.js`, `harness/bin/check-review-model.js`, `harness/bin/session-start.js`, `harness/lib/sessionState.js`, `harness/lib/waveRunner.js`, `harness/config/validation.json`, `package.json`, both reviewer agents, `flow-wave.md`, skills/docs, and all seven touched test files, plus `specs/279-review-harness/*`.

## Findings

| Severity | Where | Finding | Resolution |
|---|---|---|---|
| Low | `harness/checks/lint-review.js:112` | `changedAfterHead` only sees committed changes (`git diff <head>..HEAD`); uncommitted/untracked code edits after `Head` don't invalidate a block. Mitigated: finish refuses dirty worktrees, flow-build commits code before review, and untracked files do count toward trigger detection (`changedFiles`). | Optional hardening: include working-tree diff + untracked in `changedAfterHead`. Deferred. |
| Low | `.opencode/agents/flow-reviewer.md:22-36` (also flow-spec-reviewer) | Shell allowlist lacks `git merge-base*`, yet the contract requires the reviewer to record the merge-base as `Base`; a reviewer cannot independently verify it (experienced firsthand this session — chained/plain `git merge-base` rejected). Parent brief supplies the base SHA per SKILL.md, so unblocking is fine. | Add `git merge-base*` allow or state in SKILL.md that the brief must carry the merge-base. |
| Low | `harness/lib/reviewPolicy.js:129` | Verdict rule accepts `"clear"`, which is not in the documented contract (`pass | needs-changes`). Permissive drift. | Remove `"clear"` or document it. |
| Low | `specs/279-review-harness/spec.md:87`, `plan.md:29`, `tasks.md:17` | AC-005/FR-006/T005 claim `harnessHygiene.test.ts` asserts/updates reviewer routing; the file is untouched and contains no such assertions (grep confirms). Substance is covered by `factorySkills.test.ts:128-158`. | Amend spec/plan/tasks wording, or add the assertions to `harnessHygiene.test.ts`. |
| Low | `harness/lib/reviewPolicy.js:136-138` | `isReviewArtifact` is exported but unused (dead export). | Remove or wire into a check. |
| Low | `harness/checks/lint-review.js:85` | Fail-open when neither `develop` nor `origin/develop` resolves (silent `{checked:0}`). Canonical clones always have `develop`, so acceptable; a missing base ideally fails loudly. | Deferred. |
| Low | `harness/tests/lintReview.test.ts` | Negative paths not directly tested: Head-not-an-ancestor, untracked trigger file, `resolveBase` fallback, prefix-length Base matching. Core cases (missing artifact, stale Head, wrong Base, needs-changes, multi-block, allowed-after) are covered. | Deferred; optional additions. |

## Contract checks (verified against the diff)

- **lint:review logic** (`reviewPolicy.js`/`lint-review.js`): trigger matching incl. Windows path separators and exact-boundary files; merge-base match with 7+ char prefix either direction; Head must be a SHA *and* `merge-base --is-ancestor` (spawn error → fail-closed); only `specs/`/`harness/state/` may change after Head; multiple blocks supported and any valid block passes (earlier stale sections don't block — wave-phase append works); `needs-changes` requires Owner disposition; working tree/untracked counted for trigger detection; git failures fail closed. Verified `lint:all` (package.json:2952) does **not** include `lint:review`, and `validation.json` adds it to `always` + `documentation.levels` + all code tiers → correctly a gate level; pre-commit (`precommit` = `lint:all`) cannot block the first commit.
- **reviewerModel preflight**: frontmatter-only `model:` extraction; missing pin, `opencode models` error/ENOENT and unavailable model all fail closed with reasons; 30s timeout; session-start wraps best-effort with a `REVIEWER MODEL WARNING` line; waveRunner throws **before** any state mutation (only reads before `setWaveStatus`/`writeManifest`) and before `startFeature`/launch.
- **Agent permissions** (both reviewers): deny-all then read/glob/grep, edit scoped to `specs/**/review.md` / `specs/**/spec-review.md` <!-- lint-docs-ignore -->, read-only git shell commands, `mode: subagent`, `steps: 40`, model pin `openrouter/~z-ai/glm-flash-latest` — matches FR-001 and house style in `flow-wave.md`; runtime enforcement confirmed by this session's own shell rejections (chained commands don't match the prefix globs).
- **Docs/skills**: AGENTS.md invariant row + gate list, HARNESS.md step 7/machine table, WORKFLOW.md new `§ Review`, README.md, flow-build/flow-review skills and flow-wave.md all consistent; no stale `flow-review` reviewer references left in the routing prose.
- **AC coverage**: AC-001/002/003/004/006/007 evidenced in tests and commands; AC-005 partially (factorySkills only — see Low finding); AC-008 is this artifact + pending gate (T006 open, correctly unchecked).

## Tests run

- Parent-provided focused evidence: `npm run test:harness` (49 suites / 554 tests), `npm run lint:all`, `npm run lint:docs` (595 files), `npm run lint:specs` (96 specs), `npm run check:review-model` (model available).
- This review: inspected full diff, verified Base/Head SHAs via `git rev-parse` (base = merge-base = `develop`), clean status, and package.json/validation.json wiring.

## Residual risk

The gate check proves artifact presence and diff coverage, not reviewer independence (spec records this honestly). Uncommitted edits after `Head` escape `changedAfterHead` until commit/finish. GLM Flash may miss subtle findings; a wrong `Base`/`Head` survives only if git itself is broken (fails closed in practice). No Critical or High correctness, security, data-loss or contract findings remain.

## Re-review — a84780c2

- **Base**: 1dc5ceafd5744f2223c61c46ae8acd8bcb039913
- **Head**: a84780c2e6bd179573338698793ccfc645235fba
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

Reviewed fix commit `a84780c2` (`52b8bc1f..a84780c2`): `harness/checks/lint-review.js`, `harness/lib/reviewPolicy.js`, both reviewer agents, `harness/tests/lintReview.test.ts`, `harness/tests/harnessHygiene.test.ts`, `specs/279-review-harness/spec.md`; earlier sections unchanged.

### Disposition of first-review findings — all resolved

| First-review finding | Resolution in `a84780c2` | Verified by |
|---|---|---|
| `changedAfterHead` missed uncommitted/untracked code after Head | Now `git diff --name-only <head>` (committed-after-Head + uncommitted vs working tree) plus `ls-files --others --exclude-standard`, filtered by `allowedAfterReview` | New tests: "fails when uncommitted code changed after the reviewed Head", "fails on an untracked trigger file" (`lintReview.test.ts`) |
| Reviewer shell allowlist lacked `git merge-base*` | Added to both `flow-reviewer.md` and `flow-spec-reviewer.md`, matching existing prefix-glob style | Diff inspection |
| Undocumented `"clear"` verdict accepted | Removed; now only `pass` / `needs-changes` (+ Owner disposition) | `reviewPolicy.js:129-134` diff |
| AC-005 claimed `harnessHygiene.test.ts` coverage that didn't exist | Both reviewer agents added to the Windows-shell-rules test; AC-005 wording corrected to match reality | `harnessHygiene.test.ts:17-23` diff, `spec.md` AC-005 |
| Unused `isReviewArtifact` export | Removed (function and export) | `reviewPolicy.js` diff |
| Fail-open when base ref unresolvable | Now fails loudly: `base ref "<ref>" not found; cannot verify review coverage` (exit 1), with a test | `lint-review.js:85-90`, new "fails when the base ref cannot be resolved" test |
| Untested negative paths | Added: Head-not-an-ancestor (40×`f` SHA), untracked trigger, missing base, 7-char Base prefix acceptance | Four new `lintReview.test.ts` cases |

### Correctness notes on the new logic

- `git diff --name-only <head>` with `head == HEAD` now also catches uncommitted code edits before the gate — stricter than the old two-dot range and consistent with the contract ("code changed after `Head` invalidates the review"); `specs/` and `harness/state/` (incl. this untracked `review.md`) stay exempt.
- Fail-loud missing base is a deliberate trade-off: a clone without `develop`/`origin/develop` now fails `lint:review` on any branch instead of silently passing. Safer direction; canonical clones always carry `develop`.
- `merge-base --is-ancestor` and spawn failures still fail closed.

### Residual (trivial, non-blocking)

- `specs/279-review-harness/plan.md:21` still lists the agent shell allows without `git merge-base*` — historical plan prose, not gate-relevant.
- `lint:all` was last run before the `review.md` `lint-docs-ignore` edit; that edit touches only this untracked spec artifact, so no production path is affected; `lint:docs` (596 files) and `lint:specs` (96 specs) ran after it.

Evidence: parent ran `npm run test:harness` (49 suites / 559 tests), `npm run lint:docs`, `npm run lint:specs`; this review verified the full fix diff, the new tests, and the current `review.md` state (original section intact, untracked — exempt from `changedAfterHead`).

## Re-review — c7c3ffb5

- **Base**: 8206e39f0125c54d0c0930ed1baa8b2d251d29ee
- **Head**: c7c3ffb5aa43e97031cbf2b73291b466fb21903a
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

Re-review after integrating `origin/develop` (merge `c7c3ffb5`; new merge-base `8206e39f`). Earlier sections unchanged.

### Scope of this pass

- `a84780c2..c7c3ffb5` contains only: the develop integration, `8206e39f docs(samples)` (removes the banned copy term from the mermaid node label in `samples/diagrams/01-inline-mermaid.md` — benign docs-only copy-guard fix), `1bfec70f docs(spec-279)` (commits this `review.md`, a handoff and feedback fragment, sets spec status `Implemented (2027-01-01)`, checks T006, and fixes the `plan.md` shell-allow list to include `git merge-base*` — resolving the previous section's trivial residual).
- **No harness code changed**: `harness/lib/`, `harness/checks/`, `harness/tests/`, `harness/config/`, agents, skills and package.json are byte-identical to the reviewed `a84780c2` (verified via `git diff --stat a84780c2..c7c3ffb5`). The three-dot diff `8206e39f...c7c3ffb5` is the same 279 work already reviewed plus committed spec artifacts.
- Working tree clean; `harness/state/` additions are exempt paths under `allowedAfterReview`.

### Why a new block is required

Both prior blocks record `Base: 1dc5ceaf…`, which no longer matches the new merge-base `8206e39f` — `lint:review` fails until this section records the new Base/Head. With this block (Base = merge-base, Head = HEAD), the artifact covers the integrated diff again.

### Findings

- Low / process note: `tasks.md` T006 (which includes "run `npm run gate` and `npm run feature:finish`") is checked and spec status set to `Implemented` before a green gate exists — the previous gate failed on `copyGuards` (fixed upstream by `8206e39f`) and two Jest timeouts (`cli.test.ts`, `ofkDiagrams.test.ts`) that pass individually. `feature:finish` re-runs the gate, so this self-corrects on finish; no code action needed.
- No correctness, security, data-loss or contract findings on the integrated tree.

Evidence: parent ran `npm run test:harness` (49 suites / 559 tests), `npm run lint:all`, `npm run lint:docs`, `npm run lint:specs`, `npm run check:review-model`; this review verified HEAD/merge-base SHAs, the integration diff scope, and that the reviewed harness code is unchanged.
