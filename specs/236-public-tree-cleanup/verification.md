# Verification: public-tree-cleanup (spec 236)

Tree cleanup evidence below was checked in the feature worktree before the
authorised history rewrite; history rewrite, restore and final gate evidence
live in [history-rewrite.md](history-rewrite.md).

## Audit at starting HEAD

- Starting `develop` HEAD `9a71541` (match `origin/develop` at freeze).
- Word-boundary audit `git grep -n -I -i -E` over tracked text: **74 matching
  lines in 30 files** (brief baseline at `0afe345`: 78 hits / 30 files; 235/P0
  changes account for the difference). Case-insensitive filename search
  returned none.
- Binary/`-a` matching files were false positives (font, gifs, preview PNG,
  Playwright PNG snapshot, tokenizer, package-lock integrity hashes); no text
  violation hid behind them.
- Local VSIX inspection (`releases/**/*.vsix`, ignored scratch): 4 archives
  inspected; text entries include the old changelog wording in the 2026.12.2701
  and 2026.12.2801 archives and generic bundle vocabulary in `dist/`; release
  asset follow-up is tracked in [history-rewrite.md](history-rewrite.md).

## Deleted paths (brief 1B)

<!-- lint-docs-ignore-start -->

- `docs/analysis/obsidian-alternative-in-vs-code-guide-draft.md`
- `docs/analysis/seo-analytics-and-growth.md`
- `harness/state/handoffs/2026-12-24-docs-site-open-source.md`
- `specs/216-docs-site-open-source/` (checklist, cost, plan, spec, tasks)
- `specs/227-tier1-listing-fix/checklist.md`
- `specs/227-tier1-listing-fix/spec.md`
- `specs/227-tier1-listing-fix/verification.md`
- `specs/229-cli-mcp-release-readiness/release-checklist.md`

<!-- lint-docs-ignore-end -->

Kept in `specs/227-tier1-listing-fix/`: `assets/`, `previews/`, `plan.md`,
`tasks.md`, `publish-readiness.md`, `cost.md`. Kept in
`specs/229-cli-mcp-release-readiness/`: audit, checklist, cost, plan, review,
spec, tasks.

## Reference fixes

- `docs/analysis/README.md`: removed the two deleted-doc index rows; kept
  `phase-1-growth-status.md`.
- `docs/analysis/phase-1-growth-status.md`: pruned deleted-doc links, removed
  draft-only bullets for deleted records, kept the Icon C assets/status and
  the live decisions/next steps.
- `specs/226-docs-growth-record/spec.md`, `specs/228-growth-phase-1/spec.md`:
  replaced deleted analysis-doc and removed listing-spec paths with generic
  "removed from the public tree" records; kept retained files.
- `specs/230-website-cli-docs/{spec,plan,verification}.md`: kept the retained
  status doc path; replaced the removed analysis record with generic wording.
- `specs/229-cli-mcp-release-readiness/{audit,plan,spec,tasks}.md`: replaced
  removed release-checklist and analysis-doc paths with generic removed-record
  notes while keeping FR/AC/task traceability intact.
- `specs/227-tier1-listing-fix/{plan,tasks}.md`: removed deleted spec/checklist
  pointers; recorded retained-file status.
- `harness/state/STATE.md` and handoffs `2026-12-26-*`, `2026-12-27-*`:
  pruned every deleted path mention and rewrote narrative only enough to keep
  references live.
- No spec-index/acceptance manifest listed spec 216 after deletion; no
  generator regeneration was needed for it.

## Neutral examples and regenerated evidence

- Identity/sync/chrome tests now use `website-redesign.md` /
  `website-redesign`.
- Theme example copy in `themes.spec.ts`, `theme-switcher.html` and
  `specs/001-themes/flow-themes-placemat.html` is Website Redesign
  requirements with `await publish(page.id, retry)`; mockup sha256 updated.
- `specs/208-evening-mode/{mockup.html,spec.md,acceptance/evening-mode.md,acceptance/evening-mode.frames.json}`
  use the Website Redesign chip; mockup sha256 updated.
- `skills/flow-presentation` pattern library and design-system reference use
  the Website incident example (`INC-2041 Website latency`, Website team,
  `website-oncall`, `status_page: website`, `for the site`); `npm run
  generate:skills` refreshed `.opencode/skills/flow-presentation` (synced
  check green; generated metadata updated to current version).
- `CHANGELOG.md` now says "obsolete internal content and images were removed".
- `.agents/skills/speckit-specify/SKILL.md` uses `fix-login-bug` /
  `fix-login-timeout`.
- `npx playwright test src/__tests__/playwright/themes.spec.ts` passed 14/14
  (27.4 s) and regenerated the 11 spec-001 screenshots plus the 4 evening-mode
  screenshots.
- `npm run acceptance:verify -- specs/001-themes/acceptance/themes.md` passed
  (11 rows verified) and `... specs/208-evening-mode/acceptance/evening-mode.md`
  passed (2 rows verified); evidence JSON files were written by the tool.

## Guards and focused tests

- `src/__tests__/architecture/copyGuards.test.ts` added a tracked-tree scan:
  `git ls-files -z`, all non-binary text files (binary-extension skip plus
  NUL-byte sniff), lockfile/allowlist skips, explicit allowlist (`LICENSE.md`
  AGPL text, spreadsheet PMT description, third-party model vocabulary), both
  banned patterns split in source, and a temporary fixture test proving it
  catches a violating `.ts`, `.md` and extensionless text file while skipping
  binaries. Gate runtime: single-file Jest 1.7 s (wall + npx startup 3.2 s).
- `listingManifest.test.ts` reworked its README hype regex to build the
  employer-name fragment pattern at runtime.
- Focused Jest: 5 suites / 40 tests passed (`documentIdentity`,
  `documentSyncHandler`, `editorChrome`, `copyGuards`, `listingManifest`).
- `lint:docs`, `lint:specs`, `lint:acceptance`, `lint:encoding` green on the
  cleanup tree.
- Fresh search after cleanup: only the 3 allowlisted files remain
  (`LICENSE.md` AGPL wording, `flow-assets/models/Xenova/all-MiniLM-L6-v2/tokenizer.json`
  vocabulary, `src/webview/spreadsheet-panel/formulaAutocomplete.ts` PMT
  description) = 4 matching lines; employer-term substring search outside the
  lockfile binary hashes = 0. Generic "bank" keeps (task bank, emoji data,
  Mermaid C4 template) were left untouched.
