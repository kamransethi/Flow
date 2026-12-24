# Tasks: review-comments

**Input**: [spec.md](spec.md), [plan.md](plan.md)

> Read [assessment.md](assessment.md) first: the grammar, placement rules,
> tool output shape, prompt text, edge-case matrix and surfaces inventory
> live there. Work in a feature worktree; finish with the gate.

## Phase 1: Parser and masking (pure shared)

- [x] T001 Implement `src/shared/reviewComments.ts`: comment scanner per the grammar (inline same-line pairs, explicit block form, frontmatter and code excluded, CRLF-safe), review classification, same-length masker, canonical formatter with dialog-safe validation errors, and the handoff prompt builder (FR-001, FR-010) <!-- lint-docs-ignore -->
- [x] T002 Parser unit suite covering every numbered case in the edge-case matrix, including the OFK `%% ofk 1` fence, inline code, unclosed forms and three-percent runs (FR-001, AC-001)
- [x] T003 Add the `obsidianComments` mask option to `src/shared/markdownCode.ts`, blanking comment ranges after code blanking with line breaks preserved (FR-001, FR-003)
- [x] T004 Masking unit tests: links, tags and heading-like text inside comments vanish from masked output; code fences and inline code stay untouched (FR-003, AC-003)

## Phase 2: Editor nodes and round-trip

- [x] T005 Implement `src/webview/extensions/obsidianComment.ts`: inline and block nodes, marked tokenizers outside code, raw-exact serialization; wire the plugin into the editor extension segments (FR-002) <!-- lint-docs-ignore -->
- [x] T006 Add `src/webview/extensions/obsidianComment.css` with design tokens and cascade layers, and the presentation-mode hide rule in `src/webview/features/presentation.css` (FR-007) <!-- lint-docs-ignore -->
- [x] T007 Round-trip suite: fixture documents with comments in paragraphs, headings, list items, table cells and block positions reload and re-save byte-identical while untouched; editing a neighboring block preserves comments; a comment-only document is not wiped by blank-editor recovery (FR-002, AC-002)
- [x] T008 Parity test: the ProseMirror document and the shared raw-text parser report the same comment set for the fixtures (FR-001, FR-002, AC-002)

## Phase 3: Content surfaces

- [x] T009 Pass the new mask option at the three masked-scan call sites in `src/core/graph/indexer.ts`; heading text in `src/shared/headingUtils.ts` and `src/core/graph/graphHeadings.ts` excludes comments; indexer tests with comment-borne links and tags (FR-003, AC-003)
- [x] T010 Blank comment ranges in the markdown linter scan; tests prove comment content produces no findings (FR-003, AC-003)
- [x] T011 Mask comments in full-text search bodies and chunks and in semantic chunks; tests prove exclusion (FR-003, AC-003)
- [x] T012 Exclude comment text from webview outline and TOC heading labels and from word count; prove exports (HTML, PDF, DOCX) contain no comment text; update visual baselines (FR-003, AC-003)

## Phase 4: Author setting

- [x] T013 Add `review.commentAuthor` to `extensionConfig.ts` and `settingsRegistry.ts`, regenerate the settings schema, and add the Editor page rows: the author text row and the Use Git name action row (FR-004)
- [x] T014 Add the `SETTINGS_USE_GIT_NAME` message type and the settings-registry handler that reads `git config user.name` through `captureProcess` (exit 1 is unset, not an error) and writes non-empty results through the existing update path; add `reviewCommentAuthor` to the settings payload and sync (FR-004)
- [x] T015 Settings tests: injected-process success, unset and git-missing cases leave the setting unchanged with a notice; the settings payload carries the author to the webview (FR-004, AC-004)

## Phase 5: Commands, markers, Review tab

- [x] T016 Register `reviewComment.insert`, `reviewComment.edit`, `reviewComment.resolve`, `reviewComment.next`, `reviewComment.previous` and `reviewComment.copyPrompt` in the command registry and implementations, with the dialog composer, the placement and refusal matrix, and no default keybindings (FR-005, FR-010)
- [x] T017 Command tests: inline insertion after a selection, block insertion after the target block, visible refusals in code and frontmatter and for multi-block selections, `|` rejection in table cells, edit-in-place, resolve deleting exactly one node in one undoable transaction (FR-005, AC-005)
- [x] T018 Marker rendering and accessibility: inline chip with author label and full-text accessible name, block card with author and text, keyboard activation opening the edit form (FR-007, AC-006)
- [x] T019 Implement the Review tab in `src/webview/features/reviewTab.ts`: tab id `review`, ordered cards with author, text and context excerpt, Jump, Edit, danger-styled Resolve, count badge, Copy agent prompt, empty state, refresh wiring like the Issues tab (FR-006) <!-- lint-docs-ignore -->
- [x] T020 Review tab unit tests: list order and context from the live document, resolve and edit from a card, empty state (FR-006, AC-006)

## Phase 6: Agent surfaces

- [x] T021 Implement `src/core/graph/queries/reviewComments.ts`: `resolveDoc` semantics, fresh file read, shared parser, per-call ids, truncated context; unit tests including missing and ambiguous docs (FR-008, FR-009) <!-- lint-docs-ignore -->
- [x] T022 Add `flow_list_review_comments` to the tool catalog, regenerate the contributions, wire the LM handler, and cover it over the shared tool fixture (FR-008, AC-007)
- [x] T023 Add the CLI `comments` command to `COMMAND_FLAGS`, `HELP`, `COMMAND_HELP` and `program.ts`, calling the same query; extend the CLI suite for shape, paging and `found: false` (FR-009, AC-008)
- [x] T024 Unit-test the handoff prompt builder against the verbatim text in assessment.md and wire the copy command to the clipboard helper (FR-010, AC-009)

## Phase 7: Agent-facing docs

- [x] T025 Add the `review-comments` entry to `SYNTAX_FEATURES` in `src/services/markdownSyntax/syntaxRegistry.ts` and regenerate the bundled skill; confirm the tool description carries the action contract (FR-011, AC-010)

## Phase 8: Verification

- [x] T026 Playwright: add a comment from a selection and from the block menu, drive the Review tab (list, jump, edit, resolve, count, copy prompt) and keyboard-operate a marker (FR-005, FR-006, FR-007, AC-005, AC-006)
- [x] T027 Matched e2e run for the editor surface and refreshed visual baselines (FR-002, FR-007)
- [x] T028 Run the mandatory `flow-review` (the change touches `src/shared/` and message contracts), fix findings, and re-run focused checks (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011)
- [x] T029 `npm run gate` green on the committed HEAD; check every task above, set the spec status, and finish with `npm run feature:finish` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, AC-001 through AC-010)
