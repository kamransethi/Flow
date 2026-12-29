# Implementation Plan: public-tree-cleanup

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-28

## Approach

1. Freeze and inventory local/remote refs, tags, worktrees, stashes, dirty/ignored state and named local commits; verify remote refs match before rewriting. Create the private off-repo mirror and `git bundle create --all` backup and verify the bundle clones with the same ref map.
2. Tree cleanup in a feature worktree from `develop`: delete the brief-1B paths, prune dangling references, replace example copy with neutral Website Redesign/incident wording, sync skills via `generate:skills`, regenerate screenshots/evidence through the existing Playwright and `acceptance:verify` tools, and add the fragment-built guards. Run focused tests, then gate/finish/push `develop` normally.
3. Rewrite in a fresh mirror clone (never the main checkout) with `git filter-repo --invert-paths` for the exact deleted paths and `--replace-text`/`--replace-message` for phrase-level replacements only. Cover `develop`, `gh-pages` and all tags; keep generic kept vocabulary intact; export commit map and old/new ref mapping.
4. Confirm remote refs still equal the freeze inventory, force-push rewritten `develop`, `gh-pages` and tags with lease semantics where possible. Fresh-clone verify all refs and history; inventory/edit GitHub release notes/discussions and report asset/cache residuals.
5. Restore main checkout to rewritten `develop` (preserve ignored local env/release files), update parked worktree branch to the mapped commit, verify parked/local assets intact, update live state/pointers and spec evidence in a post-rewrite commit, gate through the queue, push, and report.

## Architecture and contracts

- No production runtime, message contract, schema or dependency changes. Only test guards, example copy, docs/specs/state and git metadata.
- Guard contract: `copyGuards.test.ts` uses `git ls-files -z`, reads tracked text files (skips binary extensions, lockfile and explicit allowlist), builds both banned patterns from fragments, and runs inside normal Jest; allowlist reasons never contain the banned terms.
- Rewrite contract: path deletion applies to all refs; replacements are phrase-level so the AGPL licence, spreadsheet PMT description and tokenizer vocabulary survive; backup and verified bundle exist outside any tracked tree before rewrite.
- Restore contract: no unpushed commit, stash, dirty tracked change or ignored local env file is lost; `CREDENTIALS.env` is never read.

## Files and layers

- Docs/specs/state: deleted brief-1B paths and every remaining reference; `docs/analysis/phase-1-growth-status.md`, `docs/analysis/README.md`, specs 226/228/229/230, 227 retained plan/tasks, handoffs and STATE.
- Neutral copy: identity/sync/chrome tests, `themes.spec.ts`, `theme-switcher.html`, `specs/001-themes/flow-themes-placemat.html`, `specs/208-evening-mode/*`, `skills/flow-presentation/*` + `.opencode` generated copy, `CHANGELOG.md`, speckit skill examples.
- Guards/tests: `src/__tests__/architecture/copyGuards.test.ts`, `listingManifest.test.ts`; acceptance evidence for 001 themes and 208 evening mode.
- Git/rewrite: private backup outside repo, fresh mirror + filter-repo scratch dir, remote force-push, restored checkout/worktree, spec history evidence.

## Risks and out of scope

- Force-pushing all refs changes every SHA after the first tainted commit; remote moving after the freeze inventory is a stop point. Old GitHub objects/caches/forks/direct-SHA URLs may persist until GitHub GC/support; report exact old SHAs.
- Rewrite tool availability/behaviour: filter-repo must be installed via pip (no global npm); verify phrase replacements preserve generic kept uses and no binary asset breaks.
- Release assets and `gh-pages` VSIX binaries embed old changelog text; handle per brief 1C §4 (replace only if safely regenerable from rewritten tag, otherwise report).
- Out of scope: extension publish, production features, deleting backup, GitHub support ticket, `main`, generic "bank" vocabulary removal.
