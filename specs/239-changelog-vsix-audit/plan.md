# Implementation Plan: changelog-vsix-audit

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Complete `CHANGELOG.md` `[Unreleased]` in plain user-facing language; keep headings, compare links and `---` separators so `changelogCut` works.
- Build the candidate VSIX with the existing `npm run package` build-only version stamp (2026.12.2801) from a clean worktree; inspect its zip and packaged `changelog.md`; copy the candidate to a durable local `releases/v2026.12.2801/` path only after build (ignored artifact).
- Audit published v2026.12.2701 (exact hash) and the candidate with a scratch Node zip analyzer; smoke both in fresh VS Code profiles via an opt-in Playwright test run from the worktree (removed before commit), recording evidence under the spec.
- Fix the candidate build's eager-JS overrun (7,704,792 > 7,700,000 after Flow Home v0) without raising the owner-approved budget: set esbuild `charset: 'utf8'` in the extension and webview builds so minified bundles emit UTF-8 directly instead of ASCII `\uXXXX` escapes (~56 KB smaller extension bundle), add a packaging guard test.
- Record audit + A/B/C decision packet in markdown; finish through the FIFO queue.

## Architecture and contracts

- No message contract, setting, dependency or schema change. App code is unchanged; the build scripts only change emitted encoding (`charset: 'utf8'`), verified by the existing eager-JS budget in release `verify-build.js`.
- Changelog contract: `scripts/lib/changelogCut.js` (`## [Unreleased](...)`, body, `---` separator); copy guards scan tracked text for banned terms.

## Files and layers

- `CHANGELOG.md`: Unreleased entries.
- `scripts/build-extension.js`, `scripts/build-webview.js`: UTF-8 esbuild charset.
- `src/__tests__/architecture/packaging.test.ts`: guard for the charset option.
- `specs/239-changelog-vsix-audit/*.md`: spec, audit, decision packet, evidence.
- `harness/state/feedback/2026-12-28-changelog-vsix-audit.md`: feedback row.
- Test layer: focused Jest (changelogCut/copyGuards/listingManifest/packaging), release `verify-build`, clean-profile VSIX smoke, full gate.

## Risks and out of scope

- Published binaries stay stale until the owner approves A or B; no publish/asset replacement in this change.
- Local stale `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` in the main checkout is left untouched and reported.
- Sharp is an optional runtime require inside DOCX SVG conversion with a built-in SVG fallback; not shipped, recorded as a residual/risky note.
