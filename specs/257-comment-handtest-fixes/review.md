# Review — spec 257 comment hand-test fixes

## Reviewed scope

- Base SHA: `fee0b7d`; review rounds by one fresh bounded `flow-review` subagent session `ses_d3b0df4a5ffe1zhj2rCDcS2JAS` (read-only; no edits, no child agents, no full gate), on APPSERV with Linux bash.
- Round 1 reviewed `fee0b7d..d5177f0` (`33c692c`, `6f394c7`, `d5177f0`).
- Round 2 reviewed delta `d5177f0..cab3b71` (`7731968` paste conversion, `cab3b71` review fixes).
- Files inspected: `src/webview/extensions/obsidianComment.{ts,css}`, `src/webview/core/{editorCommands,reviewCommentRanges}.ts`, `src/webview/features/image/clipboardHandling.ts`, all touched Jest/Playwright/harness files, `src/webview/features/pageView.{ts,css}`, `src/webview/core/{dialogForm,dialogSystem}.ts`, `src/webview/utils/docSerializer.ts`, `src/shared/{reviewComments,pageView}.ts`, `src/webview/features/reviewTab.ts`, `docs/site/02.writing/01.writing.md`, `CHANGELOG.md`, `harness/state/escaped-defects.json`, `specs/257-comment-handtest-fixes/*`.

## Findings — round 1

- **Medium** — `src/webview/extensions/obsidianComment.ts:115-130, 281-305`: typed-comment conversion missed adjacent pills (`%%%%` run after an existing pill left the second comment literal and reloaded merged) and comment bodies holding an inline atom (e.g. wikilink converted before the closing `%%`). **Resolved:** adjacent pills now convert and insert one separating space before/after as needed, saving two comments that reload as two pills; an inline atom in a typed body intentionally stays literal (unsafe flattening rejected), saves byte-identically and reopens as a comment card, covered by tests in `src/__tests__/editor/obsidianComment.test.ts` and documented in spec Clarifications.
- **Low** — `src/__tests__/playwright/review-comments.spec.ts:506-609, 807-815`: Page-view geometry was only asserted at 960px while narrow/wide were capture-only. **Resolved:** the non-skipped Page-view test now asserts card fill, border, padding and containment at 700px, 960px and 1280px.
- **Low** — `src/__tests__/editor/obsidianComment.test.ts:363-382`: triple-delimiter rejection branches were not exercised. **Resolved:** tests cover `%%% note %%` typed and `%% note %%%` in one input event staying literal.
- **Low** — `src/webview/core/editorCommands.ts:431-433, 516-527`: delete guard only checked a comment sat at the captured position. **Resolved:** `deleteCommentAt` now also checks node type and raw text against the captured target; a regression test replaces the node while editing and asserts it is not deleted.
- **Low** — `harness/state/handoffs/2026-12-29-comments-handtest-fixes.md:12`: handoff claimed gate/review recorded before `review.md` existed and tasks stayed unchecked. **Resolved:** this file, checked tasks/checklist and final handoff are in the final docs commit; gate runs on that clean HEAD.

## Findings — round 2

- **Medium** — `src/webview/features/image/clipboardHandling.ts:505-512`: routing all plain text containing a comment through the Markdown parser would reinterpret other literal syntax in the same paste. **Resolved:** `src/webview/utils/plainTextCommentSlice.ts` builds the paste slice directly, converting only complete comment spans to comment nodes and keeping every other character as literal text nodes (no marks/code blocks); `clipboardRichPaste.test.ts` covers mixed literal `_italic_`/`~~strike~~`/indented/HTML text plus comments, standalone block paste, and malformed pastes.
- **Low** — `src/webview/core/editorCommands.ts:523-531`: edit Save only checked `isCommentNode(current)` unlike Delete. **Resolved:** shared `sameCommentNode` type + raw-text guard now applies to both Save and Delete; regression test replaces the node during save and asserts no overwrite.
- **Low** — handoff/tasks/review.md state at `cab3b71`. **Resolved:** final docs commit records review.md, checked tasks/checklist and gate status.

## Findings — round 3

- **No blocking findings** — reviewer confirmed the plain-text comment slice keeps non-comment text literal, standalone lines become block nodes, Save shares the type + raw-text guard, and mixed-syntax/standalone/stale-save tests cover round 2.
- **Low** — `src/webview/utils/plainTextCommentSlice.ts:88-91`: a whitespace-only line was treated as a paragraph separator and lost its spaces, unlike `plainTextToSlice`. **Resolved:** only a genuinely empty line flushes the paragraph; a whitespace-only line stays a hard break with its spaces. Regression test added in `clipboardRichPaste.test.ts`. No further findings; no blocking items remain.

## Tests and residual risk

- Round-1/2 focused evidence: Jest suites covering `obsidianComment`, `pasteHandler`, `reviewComments`, `clipboardRichPaste`, `slashCommandContract`, `editorCommands` (all passing; counts in final report); Playwright `review-comments.spec.ts` 9 passed / 2 capture-skipped; `npm run lint:all` passed; `lint:specs` (74 specs), `lint:acceptance`, `lint:docs` passed; 16 evidence screenshots viewed (11 Playwright harness + 5 real VS Code Electron).
- Residual risks (documented, non-blocking): other Page-view card blocks (alerts/callouts, blockquotes, code blocks) still lose tint/border in Page view and are reported residuals per brief; a typed comment body with an already-converted inline atom stays literal until reload (byte-identical save); standalone typed comments render inline immediately and reload as block cards; `%% note %%%` typed sequentially converts at the valid `%%` then keeps the extra `%` literal (malformed whole delimiter in one input stays literal); `%%` comments inside pasted plain text now route through the Markdown parser, while code-fence/frontmatter text stays handled by existing markdown rules.
