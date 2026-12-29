# Feature Specification: public-tree-cleanup

**Spec**: `236-public-tree-cleanup`
**Mockup**: `(manual)`
**Created**: 2026-12-28
**Status**: Implemented (2026-12-28)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Remove employer-identifying docs and example billing copy from the public Flow tree, replace shipped examples with neutral Website Redesign/incident content, add a cheap tracked-tree copy guard, then execute the owner-authorised history rewrite (including `gh-pages` and the three release tags) with a private off-repo backup, verification and working-state restore.
- **Scope**: Delete the brief-1B paths; fix every dangling reference they create; neutralise theme, 208 frame, presentation-skill and spec-kit example copy; rebuild the affected acceptance screenshots/evidence through Playwright and `acceptance:verify`; rework `listingManifest.test.ts` and add the tracked-tree scan in `copyGuards.test.ts` using split patterns; finish the tree cleanup on `develop` normally; rewrite all refs in a fresh mirror with `git filter-repo`, force-push with lease, verify a fresh clone, restore the SHAs/worktrees, update live pointers and finish with a full gate.
- **Assumptions / exclusions**: Tree cleanup uses the Flow feature worktree/gate/finish path and never force-pushes; the history rewrite uses the owner's 2026-12-28 18:57 EST authorisation and only runs after the cleanup is pushed. Kept generic finance vocabulary in the AGPL licence, the spreadsheet PMT description and the third-party tokenizer vocabulary is allowlisted; the guard regex is built from fragments. The summary employer term is removed entirely from tracked text and history, with its only residual in old GitHub unreachable objects/caches as documented. Never read `CREDENTIALS.env` or any `.env`; no extension publish/release/post; never touch `main`; the private backup lives outside the repository and its path stays out of tracked files.
- **Confirmed paraphrase**: Briefs 1, 1B and 1C direct the removal, the deletion of the named docs (superseding scrub-in-place), and the authorised 2026-12-28 18:57 EST history rewrite/force-push. Neutral examples: Website Redesign, Q1 Roadmap, Team Handbook, Launch Checklist.

## Approaches considered

- **Option 1 - scrub docs in place (brief 1 first draft)**: superseded by brief 1B; the owner chose deletion so the employer name leaves the public tree and history permanently.
- **Option 2 - delete docs and rewrite history (chosen)**: a normal cleanup commit on `develop` gives a clean tree to verify, then `git filter-repo` in a fresh mirror removes the exact paths from all history and phrase-replaces remaining copy in blobs and commit messages across branches/tags. Backup precedes any rewrite; pickaxe/phrase-level replacement preserves generic kept vocabulary.
- **Option 3 - BFG**: rejected as primary because `git filter-repo` gives exact path deletion, explicit phrase replacement, commit-message rewriting and a commit map in one reproducible Python tool; BFG would be a fallback only if filter-repo were unavailable (it is installed via pip for the rewrite).

## Problem

The public repository contains employer-named internal analysis/spec records and example billing copy in tests, mockups, presentation skills and shipped strings; the published history and release notes/assets still expose those terms even after a forward deletion. A guarded, verified rewrite is needed without losing unpushed work or the private local environment.

## User scenarios

- As an open-source visitor, I see neutral Website Redesign and incident examples and no employer-named internal docs in files, history, tags or `gh-pages`.
- As a maintainer, a normal gate fails if the removed copy reappears in tracked text, while legitimate AGPL/PMT/model vocabulary stays allowlisted.
- As the owner, I can restore the exact pre-rewrite repository from a verified private backup if needed, and every parked worktree/unpushed commit survives the rewrite.
- As the coordinator, I get the backup path, deleted paths, old-to-new ref mapping, verification evidence and residual GitHub cache/purge notes.

## Requirements

- **FR-001**: Delete the brief-1B tainted paths (two analysis docs, the 2026-12-24 docs-site handoff, whole `specs/216-docs-site-open-source`, `specs/227-tier1-listing-fix/{checklist,spec,verification}.md`, `specs/229-cli-mcp-release-readiness/release-checklist.md`) and remove/repoint every dangling reference in analysis indexes, status docs, specs, state files and remaining 227/229 records. <!-- lint-docs-ignore -->
- **FR-002**: Replace example-document names in the identity/sync/chrome tests, theme example copy in `themes.spec.ts`/`theme-switcher.html`/`specs/001-themes/flow-themes-placemat.html`, the 208 chip/frame/spec/acceptance text, presentation-skill incident copy in both copies via `generate:skills`, CHANGELOG wording and spec-kit examples; refresh affected screenshots and acceptance evidence only through Playwright and `acceptance:verify`.
- **FR-003**: Rework `listingManifest.test.ts` so its banned pattern is built from fragments, and extend `copyGuards.test.ts` with a fast tracked-tree scan of text files using fragment-built patterns, an explicit allowlist (licence, PMT description, tokenizer vocabulary) with generic reasons, skips for lockfile/binaries, and a fixture test proving it bites.
- **FR-004**: Perform the owner-authorised history rewrite from a fresh mirror clone: verified `--all` bundle + mirror backup outside the repo first; `git filter-repo` with exact path deletion and phrase-level blob/commit-message replacement across `develop`, `gh-pages` and all tags; record the old-to-new mapping; force-push with lease after confirming remote refs match the freeze inventory; verify from a fresh clone (all refs grep, pickaxe, commit messages) with only justified kept hits; inventory/edit GitHub releases/discussions and report residual binary assets/caches.
- **FR-005**: Restore the main checkout to rewritten `develop`, preserve ignored/local environment files and parked worktree work, update live pointers/handoff/STATE/feedback/cost evidence, run the full gate through the FIFO queue on the final HEAD, and report everything without publish, secrets or model changes.

## Clarifications

- Brief 1B supersedes brief 1 §5 scrub-in-place with outright deletion; brief 1C authorises the rewrite and force-push that brief 1B had left as plan-only.
- Kept hits: AGPL licence wording (statutory text), spreadsheet PMT description, third-party model tokenizer vocabulary. Generic "bank" uses outside the guard scope (task bank, emoji data, Mermaid C4 template) stay unchanged.
- Release asset VSIX binaries are handled per brief 1C §4: inventory and either regenerate/replace safely or report clearly; never publish the extension.

## Acceptance criteria

- **AC-001** (FR-001): Deleted paths are absent at final HEAD; `git grep` for their paths returns nothing outside this spec's removal record and `lint:docs`/`lint:specs`/`lint:acceptance` are clean.
- **AC-002** (FR-002): Neutral copy is present in tests, theme harness/mockup, 208 files and both presentation-skill copies; Playwright themes run and `acceptance:verify` for 001 and 208 pass with fresh evidence/screenshots.
- **AC-003** (FR-003): `copyGuards.test.ts` scans tracked text quickly inside Jest, fails on a temporary fixture containing a banned term and passes on the tree; `listingManifest.test.ts` passes with fragment-built regex.
- **AC-004** (FR-004): Backup clones and contains all refs; rewritten mirror has zero unjustified employer-term hits and only allowed generic hits across all refs/messages; remote refs/tags match the rewritten mirror; fresh-clone verification is clean; mapping and residuals are recorded.
- **AC-005** (FR-005): Tree cleanup and post-rewrite HEAD pass the full gate through the queue; main checkout/worktree/parked state is restored; spec evidence, cost row, feedback and handoff are present; no extension publish, no `.env`/`CREDENTIALS.env` read, no model change.

## Out of scope

- Extension publish, release bump, Marketplace/Open VSX changes, new dependencies, production app features, `main` branch, deleting the private backup, support-request submission (report only).
- Removing generic "bank" vocabulary or the justified licence/PMT/tokenizer keeps.

## Testing

- Layer: Jest unit/architecture guard tests; Playwright theme/visual captures; harness acceptance verification; documentation/spec lints; full `npm run gate`; git history/ref verification commands.
- Proof: focused Jest files (`documentIdentity`, `documentSyncHandler`, `editorChrome`, `copyGuards`, `listingManifest`), `npx playwright test src/__tests__/playwright/themes.spec.ts`, `npm run acceptance:verify -- specs/001-themes/acceptance/themes.md` and `specs/208-evening-mode/acceptance/evening-mode.md`, `git ls-files`/history scans, `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/236-public-tree-cleanup/*` | Spec, plan, tasks, checklist, verification and history rewrite evidence |
| `docs/analysis/`, `specs/`, `harness/state/` | Deletions and reference fixes |
| `src/__tests__/architecture/{copyGuards,listingManifest}.test.ts` | Fragment-built guards and tracked-tree scan |
| theme/harness/skill/acceptance files | Neutral example copy and regenerated evidence |
| `history-rewrite-plan.md`, `history-rewrite.md` | Rewrite plan, old/new mapping and verification |
