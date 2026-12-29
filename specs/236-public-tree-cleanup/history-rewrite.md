# History rewrite verification — spec 236

## Backup and freeze

- Private off-repo backup created before any rewrite: full `git clone --mirror`
  plus `git bundle create --all`. The bundle SHA-256 is
  `3D24A75F4C9527157820214FA8ACA093696B38CFD0210C63D0DCD9EB8497EB82`; a mirror
  clone from the bundle matched every recorded ref. The private path is
  reported to the coordinator only and is not tracked. Backup was never pushed.
- Freeze inventory before changes: `develop` `9a71541` (matched
  `origin/develop`/`origin/HEAD`); `origin/gh-pages` `702e562`; local merged
  worktree branch `listing-fix-227` `3eeaefc`; tags `v2026.12.2301` `b84986a`,
  `v2026.12.2401` `14d7503`, `v2026.12.2701` `853fdfa`. No stashes, no
  unpushed commits, main and parked worktrees clean tracked. Named commits
  `3e6bbb5`, `97a1002`, `c2e186e`, `e54ba10` were ancestors of `develop`.
  Ignored local state (local env, release/build artifacts, installed modules
  and scratch files) was preserved; no env file was read.
- Freeze pickaxe counts over all history: 6 commits touched the employer word
  pattern, 8 commits touched the billing-example word pattern, 1 commit
  touched the example document name.

## Rewrite and ref mapping

- Cleanup commit landed first on `develop` (`c4c65d3`, `8dc28c3`, `e49080d`)
  and pushed with the documented cost commit `416ee1a`, then the fresh mirror
  was cloned from the remote.
- `git filter-repo` ran in the scratch mirror (never the main checkout) with
  `--invert-paths` for the exact brief-1B path list, `--replace-text` and
  `--replace-message` with phrase-level literal replacements, and
  `--prune-empty never`; all 123 commits were preserved. A corrective second
  pass replaced one redundant literal occurrence that the first word-boundary
  pattern missed inside an old regex source; the final pass is the result.
- Final old-to-new mapping:

| Ref | Old (pre-rewrite) | New (final) |
| --- | --- | --- |
| `develop` | `416ee1a825f82f2f1a61f7497545d8ae80e345c9` | `09a705d1354511f017322ae8b34ad40930580257` |
| `gh-pages` | `702e562da4542e425ed42b0f0adc39768d22f67b` | `702e562da4542e425ed42b0f0adc39768d22f67b` (unchanged; its single commit tree had no banned text/paths) |
| `v2026.12.2301` | `b84986a0f2ef256f589bd4f1f6a40a79db26f892` | `7cdbeeccfcf11648e5a81b0b29fecfbcd9c6d2b4` |
| `v2026.12.2401` | `14d7503f92c9d5df660ab35b856a3ac0a3544a9b` | `397044b0481ac4ce203efc98a398fdba247b9f64` |
| `v2026.12.2701` | `853fdfa88ccfa3f18015105fc4d2202ca27d7397` | `a02a066f66bdf84d20a9f061e2a0ed5c3d25a956` |
| `listing-fix-227` (local parked worktree branch) | `3eeaefc9bb18b97700b86f7fd98ef8f4f0094c7d` | `6d1ea6f56e79c309fd843a61f4bfb6f7bdd9a528` |

- Intermediate first-pass remote tips `74545ad...` (develop), `f817b61...`,
  `d29096f...`, `734979e...` (tags) were overwritten by the corrective final
  pass; they are transient residual SHAs only.

## Verification (fresh clone from remote)

- Remote refs verified before each force-push; pushed with
  `--force-with-lease` against the verified old values, tags separately.
- Fresh clone from the remote: all refs fetched; 4 focused verification checks
  passed.
- Deleted paths: **0** matches across all historical trees/objects.
- Text blob scan over every reachable commit/ref: only the 3 allowlisted
  files/4 lines remain — AGPL licence statutory wording in `LICENSE.md`,
  generic vocabulary in the third-party tokenizer JSON, and the spreadsheet
  PMT description in `formulaAutocomplete.ts`. **0 unjustified files/lines.**
- Exact employer-term search across all text commits: **0**; word-boundary
  pickaxe: **0** commits. Exact-substring pickaxe matched only binary PNG/VSIX
  byte changes (no text).
- Billing-example word pickaxe matched 3 commits, all only the allowlisted
  licence/tokenizer/PMT text (`7cdbeec`, `388f91b`, `702e562`). Commit message
  scan: **0** hits.
- Kept generic strings confirmed unchanged at HEAD; `package-lock.json` still
  has only its 3 integrity-hash substring matches (not words).
- GitHub API: releases/discussions/issues/repo metadata **0** hits after
  editing the `v2026.12.2701` release notes to the neutral wording; `v2026.12.2401`
  notes were already clean; 0 forks confirmed. GitHub code search still
  returned pre-rewrite paths immediately after the rewrite (search index
  lag/cache; raw GitHub contents and git refs are final and clean) — residual
  tracked below.

## Residuals to track

- GitHub unreachable objects / direct old-SHA URLs / caches can persist until
  GitHub GC or a Support purge request. Old pre-rewrite tips and first-pass
  tips are listed in the mapping above; earliest tainted commits are ancestors
  of those tips. Ask GitHub Support to purge unreachable objects for the
  repository if immediate removal is required.
- Release asset binary `gpt-ai-markdown-editor-2026.12.2701.vsix` (SHA-256
  `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68`)
  and the `gh-pages` downloads `latest.vsix` / versioned copy embed the old
  changelog text inside the zip; `v2026.12.2401` asset inspection showed no
  changelog match. Not replaced: packaging bumps the version and a rebuilt
  binary changes published hashes while still containing generic third-party
  vocabulary; flagged for owner decision.
- GitHub code search index still showed old paths at verification time; it
  should refresh after GitHub reindexes the rewritten default branch (no
  GitHub-side code change was made).

## Restore and final state

- Main checkout reset to rewritten `develop` `09a705d1354511f017322ae8b34ad40930580257`;
  tags and remote-tracking refs updated; old local objects pruned (verified old
  tip objects no longer resolve); ignored local files preserved.
- Parked `listing-fix-227` worktree reset to mapped `6d1ea6f56e79c309fd843a61f4bfb6f7bdd9a528`
  with its ignored local files preserved; the finished
  `public-tree-cleanup` worktree/branch was removed.
- Live pointers (`harness/state/STATE.md`) updated to final SHAs. Historical
  handoffs/specs keep pre-rewrite SHAs as historical record.
- Fresh-clone scripts and replacement/map files stayed in OS scratch outside
  the repo; no extension publish, no secret/`.env` reads, model unchanged.
- Final full gate: run on this exact commit through the FIFO queue
  (`build:debug`, `lint:all`, Jest, Playwright smoke, E2E smoke) — passed and
  stamped. Phase 0 and spec 221 holds can lift after this completion (relay via
  coordinator).
