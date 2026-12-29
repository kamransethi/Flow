# History rewrite plan (brief 1B plan; executed under brief 1C owner authorisation)

**Spec**: [spec.md](spec.md)
**Owner authorisation**: Kamran, 2026-12-28 18:57 EST ("Delete the docs and
rewrite history — permanent removal").

## Verified freeze baseline

- Refs at freeze: `develop` = `9a71541` (matches `origin/develop`, `origin/HEAD`),
  `gh-pages` = `702e562` (`origin/gh-pages`), local `listing-fix-227` =
  `3eeaefc` (contained in `develop`), tags `v2026.12.2301` (`b84986a`),
  `v2026.12.2401` (`14d7503`), `v2026.12.2701` (`853fdfa`). No stashes; no
  unpushed commits; main and parked worktree clean tracked; only ignored local
  env/release/build files present.
- Pickaxe counts over all history: 6 commits touch the employer word pattern,
  8 commits touch the billing-example word pattern, 1 commit touches the
  example document name. These will be re-measured after the rewrite.

## Approach

1. **Backup first**: outside any tracked tree, create `git clone --mirror` and
   `git bundle create --all`; verify the bundle clones back with the exact
   ref map. The private path is reported only to the coordinator, never tracked.
2. **Clean HEAD first**: land the spec-236 tree cleanup normally on `develop`
   (deletions, neutral copy, guards, gate/finish/push), so post-rewrite HEAD is
   already clean.
3. **Fresh mirror rewrite**: clone `--mirror` into scratch; use
   `git filter-repo` (installed via pip because absent; no global npm).
   - `--invert-paths` with the exact brief-1B deleted paths (including the
     whole `specs/216-docs-site-open-source/` folder) removes them from all <!-- lint-docs-ignore -->
     history and refs (`develop`, `gh-pages`, tags).
   - `--replace-text` with a private replacements file (phrase-level only) and
     `--replace-message` scrub remaining copy in blobs and commit messages.
     Never blanket-swap the generic word: AGPL licence wording, spreadsheet PMT
     description and tokenizer vocabulary must survive unmangled.
   - `--replace-refs update-no-add` / refs kept; export commit map and map
     old-to-new refs for `develop`, `gh-pages`, tags and parked branches.
4. **Stop points**: if remote refs moved since freeze, stop and report; if
   rewrite verification shows any unjustified hit, stop before force-push; if
   replacement would alter a kept generic file, stop and refine phrases.
5. **Force-push + verify**: `--force-with-lease` for branches (using verified
   old values) and explicit tag updates; verify synced remote refs. Fresh
   clone: `git grep` across `git rev-list --all`, pickaxe searches, commit
   message scan; expected result = zero unjustified hits. GitHub release
   notes/discussions edited if needed; release VSIX assets/gh-pages binaries
   containing old changelog text either regenerated from the rewritten tag
   when safe or reported.
6. **Restore**: reset/re-clone main checkout to rewritten `develop` preserving
   ignored local env and release files; move parked worktree branch to the
   mapped rewritten commit preserving ignored files; update live pointers,
   STATE/handoff/verification; final full gate through the queue.

## Impact and residuals

Every SHA from the first tainted commit onward changes; the three tags
re-point; forks were 0 at baseline (re-verified via GitHub API); open PRs/
issues/discussions referencing old SHAs break; GitHub Pages redeploys from
rewritten branch. GitHub unreachable objects, direct old-SHA URLs and caches
can persist until GitHub GC/support; the final report lists old SHAs for a
possible purge request. Marketplace/Open VSX listings are unaffected (no
extension publish); release asset binaries may retain old changelog text
unless safely regenerated.
