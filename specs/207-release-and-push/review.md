# Review — spec 207 release-and-push

- **Reviewed scope**: diff `3eb678b..636fc9e` (first implementation commit), re-review `636fc9e..912801b` (review fixes), plus low follow-up in the final commit (`.vscodeignore` `**/*.env` and dry-run local-tag note).
- **Reviewer**: one bounded fresh `flow-review` subagent session `ses_d6143dabaffeF8fjUT36cUIeDk` (read-only; files inspected: `scripts/release.mjs`, `scripts/lib/{releaseCredentials,releasePlan,dateVersion,packaging,changelogCut}.js`, `scripts/verify-build.js`, `scripts/package.js`, `harness/lib/gitPush.js`, `harness/lib/waveRunner.js`, `harness/bin/{finish-feature,wave-finish,chain-next}.js`, tests, `.vscodeignore`, workflow, skill/ADR/WORKFLOW and rename sites).

## Initial findings and resolutions

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| high | `scripts/release.mjs`, `.vscodeignore` | `CREDENTIALS.env`/`.env` were not excluded from packaging; `verify-build` would fail or tokens could ship. | Added `.env`, `.env.*`, `*.env`, `**/*.env`, `CREDENTIALS.env`, `**/CREDENTIALS.env`, nested dotfile exclusions (with `.env.example` re-included) and a packaging test. |
| high | `.agents/skills/flow-release/SKILL.md`, `harness/docs/WORKFLOW.md`, frontmatter fixtures | Remaining personal-name/old-publisher literals. | Replaced with `legacy-publisher` placeholder/credential key examples and `owner: flow` fixtures; case-insensitive scan is clean. |
| high | `harness/bin/wave-finish.js` | Pushed even when `runFinish` returned `ok: false`. | Extracted `runWaveFinish`: push only on `ok: true`, inside the queue lock; tests cover success/failure/push-failure/next-error. |
| high | `harness/bin/chain-next.js` | Pushed after failed `runNext` and outside the queue lock. | Extracted `runChainNext`: push only after successful `runNext` inside `withQueueLock`; tests cover success/failure/dry-run. |
| medium | `scripts/release.mjs`, `scripts/lib/releasePlan.js` | Legacy-only product set was promoted to primary and attached as `latest.vsix`. | `selectProducts` now rejects sets omitting the package identity as primary; first-product fallback removed; tests/docs updated. |
| medium | `scripts/release.mjs` | `--dry-run` ran docs build, network PAT verification, `gh`/dependency checks and wrote docs output. | `--dry-run` exits before fetch/sync, credentials, `gh`, dependencies, docs build, PAT verification and changelog cut; empty `[Unreleased]` previews as a prompt. Integration tests in a temp repo cover dry-run/primary/empty-notes paths. |
| medium | `scripts/release.mjs` | Packaging failure left earlier VSIXs/version folder and next run skipped the version. | `rollbackRelease` rolls back bump files and removes `releases/v<version>` on build/packaging failures. |
| medium | `scripts/release.mjs` | Commit/tag failure left dirty/staged bump (and local commit). | Commit/tag failure unstages or resets the local commit (nothing pushed), rolls back the bump and removes artifacts. |
| low | `scripts/release.mjs` | `VSCE_PAT=<KEY>` retry lines were shell redirection syntax. | Retry output now prints a `# load ... key` comment line followed by the command. |
| low | `harness/bin/finish-feature.js` | Push failure exited before the leave-worktree hint. | Hint prints before push; extracted `afterFinish` with tests. |
| low | `.opencode/agents/flow-wave.md` | Force-push deny missed `+refspec` force pushes. | Added `git push*+*` / `git * push*+*` deny patterns. |
| medium | tests | No caller push-wiring or release orchestration tests. | Added `wavePush.test.ts` (chain-next/wave-finish/finish-feature push wiring and failure suppression) and `releaseDryRun.test.ts` (temp-repo dry-run, product-set primary validation, empty-notes preview). |

## Re-review

Re-review of `636fc9e..912801b` reported all original findings resolved; two low follow-ups were applied:
- `.vscodeignore` now covers nested `**/*.env` (and packaging test asserts it).
- WORKFLOW and `flow-release` skill note that `--dry-run` reads local tags only; run `git fetch --tags` first when remote tags may be newer.

## Tests run and residual risk

- Focused: `harness/tests` 423 passed (35 suites), affected Jest files 72 passed, typecheck/docs/specs/acceptance/encoding lints, `npm run docs:build`, acceptance re-verify for `specs/181-visual-uplift` after header hash change.
- Residual risk: real release dry-run/publish was not run because `gh` is not installed/authenticated and the `flux-software` publisher/Open VSX namespace/PATs do not exist yet; GitHub repo/Pages still need moving to `flux-software/Flow`; git history still records the previous author/email; docs-site copy that says "Flux" was left out of scope; release orchestration is tested through the dry-run path and pure helpers, not live registry publication.
