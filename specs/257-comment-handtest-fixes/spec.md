# Feature Specification: comment-handtest-fixes

**Spec**: `257-comment-handtest-fixes`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: `src/webview/extensions/obsidianComment.ts`, `src/webview/extensions/obsidianComment.css`, `src/webview/core/editorCommands.ts`, `src/webview/core/reviewCommentRanges.ts`, `src/webview/features/image/clipboardHandling.ts`, `src/__tests__/playwright/review-comments.spec.ts`, `src/__tests__/playwright/harness/review-comments-harness.ts`, `harness/state/escaped-defects.json`, `CHANGELOG.md`, `docs/site/02.writing/01.writing.md`
**Default state**: On by default — comments render as warm highlight cards/pills in Page view and continuous view, slash commands insert inline at the cursor within text, typed `%% ... %%` converts immediately, and the edit composer offers Delete; no setting or feature flag.
**Visual evidence**: `specs/257-comment-handtest-fixes/evidence/comments-pageview-block-light.png`, `specs/257-comment-handtest-fixes/evidence/comments-pageview-block-dark.png`, `specs/257-comment-handtest-fixes/evidence/comments-pageview-block-narrow-light.png`, `specs/257-comment-handtest-fixes/evidence/comments-pageview-block-wide-light.png`, `specs/257-comment-handtest-fixes/evidence/comments-pageview-off-light.png`, `specs/257-comment-handtest-fixes/evidence/inline-pill-light.png`, `specs/257-comment-handtest-fixes/evidence/inline-pill-dark.png`, `specs/257-comment-handtest-fixes/evidence/typed-comment-pill-light.png`, `specs/257-comment-handtest-fixes/evidence/typed-comment-pill-dark.png`, `specs/257-comment-handtest-fixes/evidence/edit-panel-delete-light.png`, `specs/257-comment-handtest-fixes/evidence/edit-panel-delete-dark.png`, `specs/257-comment-handtest-fixes/evidence/vscode-pageview-block-light.png`, `specs/257-comment-handtest-fixes/evidence/vscode-pageview-block-dark.png`, `specs/257-comment-handtest-fixes/evidence/vscode-pageview-off-light.png`, `specs/257-comment-handtest-fixes/evidence/vscode-edit-panel-delete-light.png`, `specs/257-comment-handtest-fixes/evidence/vscode-edit-panel-delete-dark.png`
**Distinct from**: NOTE/WARNING alerts by a dashed amber card with yellow highlight fill, comment icon and initials avatar chip contained inside the Page-view page lines (alerts stay plain page blocks until the separate residual is fixed), and an inline yellow highlight pill with icon + author + comment text; edit Delete is the red transparent danger action far-left of the footer, not the solid-red confirmation style.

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

- **Goal**: fix the four review-comment hand-test defects from the 2026-12-29 21:56 EST screenshot and follow-up checks: the block comment card in Page view, slash comments inside text blocks, typed `%% comment %%` pills, and Delete in the edit composer.
- **Scope**: Page-view-safe block card DOM/CSS, slash insertion in text blocks, an InputRule for typed comments, the edit composer's far-left Delete, unit and browser tests, real VS Code + harness evidence screenshots, spec/harness/docs/CHANGELOG updates.
- **Assumptions / exclusions**: no merge/push to develop/publish/version bump; no `.env` reads; neutral fixture content; other card-like Page-view blocks (alerts/callouts, blockquotes, code blocks) are audited and reported as residuals, not fixed; malformed `%%%`/unclosed paste stays literal plain text.
- **Confirmed paraphrase**: brief for spec 257 followed exactly; reported blockers/residuals stand.

## Approaches considered

- **Block card in Page view — Option A: raise specificity on `.obsidian-comment-block`.** Rejected: brittle CSS war against the page-segment rule and leaves the node's own outer box owning both roles.
- **Block card — Option B: inner `.obsidian-comment-card` wrapper inside the outer node-view element.** Chosen: the outer element keeps the page-view sheet segment (page padding/borders/background); the inner card owns highlight fill, dashed amber border and balanced 12/20px padding, so Page view and continuous view both render the card inside the page content lines without breaking parsers/serializers/print hiding.
- **Slash in paragraph — always block form.** Rejected: the brief's natural cursor entry is inline at the trigger when the text block has other content; only a slash alone in an empty top-level paragraph replaces the paragraph with a block card.
- **Typed `%%` — convert on save only.** Rejected: a single TipTap InputRule converts immediately with one undo restoring the typed text; exclusions and table escaping are tested.
- **Chosen**: inner card wrapper, input-rule conversion, inline slash insertion for non-empty text blocks, and `DialogSystem.form` `destructive` option for edit Delete.

## Problem

Page view decorates every top-level block with `.page-view-node` and sets the page background, clamp padding and side borders at higher specificity than `.obsidian-comment-block`, so a block comment rendered white, full-width and clipped on the page. Slash `/comme` with empty selection always inserted a block after the paragraph even when the trigger sat inside text. Typing `%% ... %%` stayed literal until reload, and the edit composer had no Delete action.

## User scenarios

- As a reviewer, a block comment in Page view is a yellow dashed card inside the page lines at narrow and wide widths, light and dark, on or off; inline pills stay yellow too.
- As a reviewer, typing `/comme` inside a paragraph, heading, list item or table cell and choosing Add review comment inserts the inline pill at the cursor with surrounding text intact; a slash alone in an empty paragraph still becomes the block card, and cancel consumes the trigger.
- As a reviewer, typing `%% Dana: Check this %%` (or plain `%% check this %%`) inside a paragraph turns it into a pill immediately; Undo restores the typed text; code/inline code/frontmatter stay literal; saved Markdown is byte-identical.
- As a reviewer, editing a pill or block comment from its marker or the Review tab offers a red Delete far-left in the footer; Delete removes only that comment in one undoable step with surrounding text preserved; the insert composer has no Delete.

## Requirements

- **FR-001**: Block review comments render in all states (Page view on/off, narrow/wide, light/dark) as yellow highlight cards with dashed amber borders and balanced left/right padding (space-12 left, space-20 right), contained within the page content lines with no spill; inline pills stay yellow in Page view; serializer/export (.obsidian-comment-node), hidden raw content, selection/focus, print/presentation hiding and the Review tab keep working.
- **FR-002**: `reviewComment.insert` with a slash range inside a text block that has other content (or a heading/list item/table cell) inserts the inline pill at the trigger position, consumes the trigger, and preserves surrounding text; slash alone in an empty top-level paragraph keeps block form replacing it; selection inserts inline after selection; palette/block-menu with no range keeps block form; code/frontmatter rejection keeps typed text and notifies; cancel consumes the trigger.
- **FR-003**: Typing closing `%%` of `%% comment %%` (or `%% Author: text %%`) inside a paragraph converts it to a compact inline pill immediately; undo restores the typed text in one undo; `%%%` and unclosed `%%` stay literal; code blocks, inline code and frontmatter are excluded; authorless comments show body with no fake author; table cells escape a pipe without breaking the table; saved Markdown is byte-faithful with raw node content equal to the exact typed text; pasting text containing a complete `%% ... %%` comment converts only the comment span to a pill/card immediately while every other pasted character stays literal plain text (no Markdown parsing), and malformed `%%%`/unclosed paste stays literal.
- **FR-004**: The edit composer for inline pills and block comments offers a red transparent Delete button far-left in the footer via `DialogSystem.form` `destructive: { label, onClick }` with no confirmation dialog; it deletes exactly that comment node in one undoable transaction reusing resolve semantics, preserves surrounding text/blocks, and leaves focus/selection sensible; the insert composer has no Delete.
- **FR-005**: Playwright `review-comments.spec.ts` exercises the real Page-view computed card background/border/geometry and containment, slash-in-paragraph insertion, typed `%%` conversion, Delete from the edit panel, and an acceptance capture test producing the evidence screenshots in `specs/257-comment-handtest-fixes/evidence/`.
- **FR-006**: Evidence screenshots are captured from both the Playwright harness and real VS Code Electron under APPSERV Xvfb (light/dark; Page view on/off, narrow/wide, inline pill, typed pill, edit panel with Delete), use neutral content with comments beside NOTE/WARNING alerts and page lines visible, and are personally viewed before completion.
- **FR-007**: Other card-like top-level blocks in Page view (GitHub alerts/callouts, plain blockquotes, code blocks) are audited with computed-style evidence and reported as residuals without silently changing them.
- **FR-008**: Create spec 257 artifacts (spec, plan, tasks, checklist, review, cost, evidence), log escaped defects in `harness/state/escaped-defects.json` linked to regression tests, update user docs/CHANGELOG, run flow-review before the gate, run full `npm run gate` in the worktree, and write the handoff; do not merge/publish/bump/read `.env`.

## Clarifications

- **Block card visual**: Kamran asked for bigger right padding; space-12 left / space-20 right is used and judged from the evidence screenshots.
- **Palette/block-menu with no slash range**: keep spec 203 block form; only slash-range insertion inside a non-empty text block switches to inline at cursor.
- **Typed standalone comment line**: converts to an inline pill in its paragraph immediately; saved Markdown is the same standalone line and reloads as the block card. Block replacement at typing time is not added because the brief allows the inline minimum and the save stays byte-identical.
- **Inline atom in a typed comment body**: if another input rule already turned part of the body into an inline atom (for example `[[Roadmap]]`), the text stays literal (no unsafe flattening) and saves byte-identically; it reopens as a comment card. Tested in `obsidianComment.test.ts`.
- **Adjacent typed pills**: typing a comment directly before or after an existing pill inserts one separating space so the saved Markdown stays two comments instead of merging as `%%%%` on reload.
- **Paste**: Flow plain-text paste uses `plainTextWithCommentsToSlice`: only complete `%% ... %%` comment spans become pill/card nodes; other characters keep literal text nodes (no Markdown parsing, marks or code blocks), and malformed `%%%`/unclosed text stays literal. Single-line standalone pasted comments become a block card, inline comments stay inline, multi-line block comments keep raw lines.
- **Other card blocks**: alerts/callouts/blockquotes/code blocks lose their tint/border in Page view too (confirmed); left unchanged per brief and reported as residual.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-005, FR-006): Playwright asserts the block card in Page view has the yellow `--content-highlight-bg` fill (not the white editor/page background), dashed amber border, 12px left / 20px right padding, and lies inside the page content box in light/dark and narrow/wide; Page view off keeps the same card; inline pill fill is yellow; screenshots are viewed.
- **AC-002** (Journey, FR-002, FR-005): Playwright `/comme` mid-paragraph inserts an inline pill at the cursor with surrounding text preserved; Jest covers mid/start/end paragraph, heading, list item, table cell, slash-alone paragraph block form, cancel consumption, and code/frontmatter rejection keeping typed text; registry slash contract remains green.
- **AC-003** (Journey, FR-003, FR-005): Playwright typing `%% Dana Scully: ... %%` in a paragraph shows an inline pill immediately and saves the exact comment; Jest covers single undo, author/plain parsing, `%%%`/unclosed literals, code/inline-code/frontmatter exclusion, table cell pipe escaping, byte-faithful save/parse, and pasted comment conversion (with malformed paste staying literal).
- **AC-004** (Journey, FR-004, FR-005): Playwright edit composer shows red transparent Delete far-left before Cancel/Save, exits without confirmation, removes block and inline comments leaving surrounding text intact, and insert composer has no Delete; Jest proves one undoable transaction, node-only removal, neighbor preservation, focus call and selection.
- **AC-005** (FR-007): Audit records computed-style/geometry evidence and residuals for alerts/callouts, blockquotes and code blocks in Page view without changing them.
- **AC-006** (FR-008, FR-001, FR-002, FR-003, FR-004, FR-005, FR-006): Spec artifacts, escaped-defect entries, CHANGELOG/user docs, flow-review `review.md`, full gate stamp and handoff exist; `lint:specs`/`lint:acceptance`/`lint:docs` pass; branch is pushed without merging to develop, publishing, bumping the version or reading `.env`.

## Out of scope

- Merging to `develop`, releasing/publishing, version bumps, reading `.env`, editing other lanes' worktrees or spec 256.
- Fixing GitHub alerts/callouts, blockquotes or code blocks in Page view; changing Review tab cards; standalone typed comment block replacement.

## Testing

- Layer: Jest (real TipTap editors in jsdom) for input rules, slash insertion branches, delete transaction, paste classification, serializer round-trip; Playwright browser harness for Page-view computed style/containment, slash/typed/delete journeys and screenshots; real VS Code Electron under APPSERV Xvfb for evidence screenshots; full `npm run gate`.
- Proof: focused Jest 7 suites / 178 tests passed (`obsidianComment`, `pasteHandler`, `reviewComments`, `clipboardRichPaste`, `slashCommandContract`, `editorCommands`, `reviewTab`), Playwright `review-comments.spec.ts` 9 passed / 2 capture-skipped, full Jest 897 suites / 9,846 passed (36 skipped, 3 todo), harness and VS Code evidence screenshots in `specs/257-comment-handtest-fixes/evidence/`, whole-tree `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:docs`, and full `npm run gate` green on the final tree.

## Files

| File | Role |
| --- | --- |
| `src/webview/extensions/obsidianComment.ts`, `src/webview/extensions/obsidianComment.css` | inner card wrapper for Page-view containment; typed-comment InputRule; card styling |
| `src/webview/core/editorCommands.ts`, `src/webview/core/reviewCommentRanges.ts` | slash insertion in text blocks; edit composer Delete; extracted range/selection guards |
| `src/webview/features/image/clipboardHandling.ts`, `src/webview/utils/plainTextCommentSlice.ts` | plain-text paste slice: comment spans become nodes, everything else stays literal |
| `src/__tests__/editor/obsidianComment.test.ts`, `src/__tests__/editor/pasteHandler.test.ts`, `src/__tests__/webview/features/clipboardRichPaste.test.ts` | typed comment, undo, exclusions, authorless, pipe escaping, round-trip, paste conversion and malformed-paste literal tests |
| `src/__tests__/webview/features/reviewComments.test.ts` | slash-in-text-block branches and edit Delete transaction tests |
| `src/__tests__/playwright/review-comments.spec.ts`, `src/__tests__/playwright/harness/review-comments-harness.ts`, `src/__tests__/playwright/harness/review-comments.html` | Page-view/slash/typed/delete journeys, evidence capture, real combined webview CSS + page-view API |
| `specs/257-comment-handtest-fixes/*` | spec, plan, tasks, checklist, review, cost, evidence screenshots |
| `harness/state/escaped-defects.json`, `harness/state/handoffs/2026-12-29-comments-handtest-fixes.md` | escaped-defect log and handoff |
| `CHANGELOG.md`, `docs/site/02.writing/01.writing.md` | user-facing changelog and docs |
