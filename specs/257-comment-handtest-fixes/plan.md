# Implementation Plan: comment-handtest-fixes

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Reproduce the Page-view defect first in the browser harness with the real combined `webview.css` and Page-view feature loaded; measure computed background, padding, border and card rect vs a sibling paragraph's page content box.
- Split the block comment node view into an outer page-segment element (carries `.obsidian-comment-node` / `.obsidian-comment-block` / decorations) and an inner `.obsidian-comment-card` that owns highlight fill, dashed amber border, focus ring and padding (`space-12` left / `space-20` right).
- Add a TipTap InputRule on `ObsidianCommentInline` that matches an exact single-line `%%...%%` ending at the caret, creates the inline node with raw content equal to the typed text, lets TipTap's rule runner skip code/inline code, and rejects frontmatter/non-textblocks.
- Rework `reviewComment.insert`: validate range frontmatter/code first (keeping typed text on rejection), route slash ranges inside inline-content text blocks (except a slash alone in a top-level paragraph) to `insert-inline` at `range.from` after consuming the range, keep slash-alone block replacement, selection and no-range block behaviour, and avoid trailing spaces at paragraph end.
- Reuse a `deleteCommentAt` helper for both resolve and the edit composer's `DialogSystem.form` `destructive` action; only edit mode passes `destructive`; dispatch one transaction with a nearby TextSelection and editor focus.
- Build plain-text paste slices in `plainTextWithCommentsToSlice`: only complete `%% ... %%` comment spans become comment nodes (inline or standalone block), every other character stays literal text with no Markdown parsing, and malformed `%%%`/unclosed paste stays literal.
- Extend unit tests at the editor-command/input-rule layer, then Playwright journeys + evidence capture; capture real VS Code Electron screenshots on APPSERV Xvfb; audit other Page-view card blocks and document residuals.

## Architecture and contracts

- No new webview message type or host setting. The edit composer uses the existing `DialogSystem.form` `destructive` option (same as link dialog "Remove link").
- `reviewCommentRanges.ts` holds pure selection/range guard helpers to keep `editorCommands.ts` within its 800-line budget; no runtime layering change.
- Block node view DOM keeps the existing outer attributes/roles so docSerializer's `.obsidian-comment-node` removal, print/presentation hiding, Review tab node lookup and selection keep working; only the visual card moves inside.
- Harness page now loads the combined webview stylesheet copied into its local `_css` folder (the same bytes production uses) and registers `features/pageView` with a `setPageView` API, matching production page-view behaviour for tests and screenshots.

## Files and layers

- Input rule + card: `src/webview/extensions/obsidianComment.{ts,css}` — Jest jsdom TipTap editor + Playwright computed style.
- Commands: `src/webview/core/{editorCommands,reviewCommentRanges}.ts` — Jest real editor command tests + registry slash contract.
- Browser journeys/evidence: `src/__tests__/playwright/review-comments.spec.ts` and harness files — Playwright.
- Harness/docs: `harness/state/escaped-defects.json`, `specs/257-comment-handtest-fixes/*`, `CHANGELOG.md`, `docs/site/02.writing/01.writing.md`.

## Risks and out of scope

- Other Page-view card blocks (alerts/callouts, blockquotes, code blocks) share the same specificity bug; left as reported residuals per brief.
- Undo after a typed pill restores the typed text; text typed after conversion is grouped with the conversion step as TipTap input-rule history behaves, tested at the conversion point.
- No merge to develop, publish, version bump or `.env` access; finish waits behind spec 256.
