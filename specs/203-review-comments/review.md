# Review — review-comments (spec 203)

- **Reviewed diff**: base `adcc75de79062e07e35060050f4b67d0f5144548` → working tree changes under `review-comments` (spec, parser, editor nodes, surfaces, settings, commands, Review tab, LM tool, CLI, generated skill/contributions, tests).
- **Reviewer**: independent fresh subagent session `ses_d5ff1a068ffeoxZGZnfMS7os7O` (general reviewer), two passes (initial findings + fix verification).
- **Files inspected**: `src/shared/reviewComments.ts`, `src/shared/markdownCode.ts`, `src/shared/markdownCodeRanges.ts`, `src/webview/extensions/obsidianComment.ts`, `src/webview/extensions/obsidianComment.css`, `src/webview/core/editorCommands.ts`, `src/webview/features/reviewTab.ts`, `src/editor/handlers/settings/coreSettingsHandler.ts`, `src/core/graph/queries/reviewComments.ts`, `src/core/graph/indexer.ts`, `src/shared/headingUtils.ts`, `src/shared/blockRefs.ts`, `src/core/graph/writeTools.ts`, `src/editor/handlers/imageHandlers.ts`, `src/features/documentSerializer/extensions/registry.ts`, `src/features/documentSerializer/extensions/obsidianComment/serialize.ts`, `src/shared/toolCatalog.ts`, `src/features/llm/languageModelTools.ts`, `src/cli/program.ts`, `src/cli/help.ts`, `src/services/markdownSyntax/syntaxRegistry.ts`, generated skill/contributions, and new/affected tests.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| Critical | Prettier formatted the generated `flow-markdown` skill blocks after `generate:skills`, breaking `--check`, `skillSections.test.ts` and corrupting examples. | Regenerated with `npm run generate:skills`; generated files are no longer formatted by hand. Re-ran generator `--check` via `lint:all`. |
| High | `reviewCommentsMask.test.ts` expected code to stay unblanked under `maskMarkdownCode`, failing Jest. | Corrected test expectations and added a separate `maskObsidianComments` test that proves code fences/inline code stay untouched. |
| High | Indented standalone inline comments (`  %% Dana: note %%`) consumed the wrong source length and corrupted the block on save; block `parseMarkdown` trimmed raw lines. | Tokenizer now returns the exact source line with indentation; block raw keeps exact text and only removes the trailing line break added by marked; new round-trip and CRLF tests added. |
| High | `extractHeadings` could index a `#` line inside a multi-line block comment. | `extractHeadings` masks comment content before scanning; added a block-comment heading test. |
| Medium | Comment content leaked into block ids, `addTag` duplicate checks, and image reference scans. | Added comment masking in `blockRefs.ts`, `writeTools.ts` and `imageHandlers.ts`; added a block-id exclusion test. |
| Medium | LM tool silently capped at 50 comments with no paging parameter. | LM handler passes `Number.MAX_SAFE_INTEGER` as the limit; CLI keeps its documented 50 default and paging. |
| Medium | `previous` stayed on the current comment when a text selection sat inside it. | `next`/`previous` anchor to the enclosing comment node position. |
| Medium | Missing tests for export exclusion, outline masking, indented standalone, composer author prefill. | Added `reviewCommentExport.test.ts` (docSerializer HTML, documentSerializer walker, outline), indented/CRLF round-trip tests, and composer prefill test. |
| Medium | Scratch `tmp*.log` files staged in repo root. | Removed from the index and working tree. |
| Low | Destructive resolve added to the changed-command danger list expectation; icon collisions with existing commands. | Fixed command icons to unique codicons; added `reviewComment.resolve` to the danger-list contract test and moved review commands to group `block`. |
| Low | Skill word-count cap raised from 1400 to 1500 for the added feature. | Accepted: the base skill was already ~1399 words and the new feature adds an unavoidable `### Review comments` section with example; entry text shortened. |

## Tests run

- Focused Jest suites covering parser, masking, nodes/round-trip, content surfaces, settings, commands, Review tab, query, LM tool, CLI, exports, parity, skill and meta metadata.
- Full Jest suite (initial run exposed only the findings above; affected suites re-run green).
- `npm run lint:all` green after fixes.
- Playwright browser suite `review-comments.spec.ts` (add selection/block-menu, Review tab actions, keyboard marker, empty state) green.
- Visual suite `npm run test:visual` green (44 tests).
- Acceptance verification rerun for spec 181's changed production surface (`presentation.css`).

## Residual risk

- CRLF round-trip test asserts comment preservation and line structure rather than full byte equality (the production save path normalizes newlines through ProseMirror for edited blocks; untouched blocks are covered by the spec 146 source map).
- Blank-editor recovery for a comment-only document is covered through the editor's non-empty comment node rendering rather than a dedicated recovery unit test.
