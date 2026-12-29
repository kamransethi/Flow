# Flow review — spec 252 slash-insert-focus

## Scope

- Base: `7d87300` (origin/develop at branch start). Reviewed diff: `7d87300..ac9b521`.
- Changed: `src/webview/core/fenceInsert.ts` (new), `editorCommands.ts`, `builtinCommands.ts`, `extensionEventBus.ts`, `src/webview/extensions/textDiagramCard.ts`, `mermaid.ts`, `cliDiagram.ts`, `ofk.ts`, `src/__tests__/core/slashInsertFocus.test.ts`, spec 252 folder, `CHANGELOG.md`, `harness/state/escaped-defects.json`, spec 215 acceptance evidence (re-verified).
- Trigger: owner-requested review for a P1 focus fix; no `src/shared/`, harness code, or security boundary changes (escaped-defects.json is data with a checked schema).
- Reviewer: implementer self-review in the fix lane (no fresh subagent available at this delegation depth); findings below are from re-reading the full diff and tracing callers, not an independent agent. The gate and the RC visual retest remain the independent checks.

## Findings

1. **Selection inside card nodes (root cause)** — fixed once in the shared helper, not per command. Every fence insert (Mermaid, OpenFlowKit, D2, DOT, drawing, BPMN, DMN, form, Draw.io) routes through `insertFenceBlock`; editable inserts (code block, TOC, callout, table) verified unchanged by test.
2. **Undo granularity** — the landing paragraph is inserted in the same transaction as the fence, so one undo removes both. Covered by test. Slash-trigger deletion remains its own step (spec 250 residual, unchanged).
3. **Wrong-card risk** — `diagram:edit-inline` carries the editor instance and node position; a card opens only when both match its own `editInlineTarget`. Split editors cannot cross-open. Subscription is removed in `destroy`.
4. **Headless / unmounted card** — if no card listens, the ProseMirror selection still lands in the paragraph after the block and the editor is focused; typing goes to the note, never the document top.
5. **Nested inserts** — list/quote/table positions use the nearest text position after the card instead of inserting a top-level paragraph; list-item journey covered by test, quote verified in a probe.
6. **Data loss** — no path replaces the diagram on typing: text diagrams type into the source textarea (template selected, Escape keeps it), other fences type into the following paragraph. NodeSelection (type-to-replace) is never set by the helper.
7. **Complexity** — helper is one 70-line module because `editorCommands.ts` is at the 800-line cap; no new imports from core into extensions, event bus is the existing seam.

## Residual risk

- After Apply/Cancel in the split editor, focus returns to the card selection as before (existing behaviour); typing then does nothing until the user clicks back into the note. Not changed here.
- Visual proof is the rebuilt-RC retest of journey H plus slash neighbours; this lane's proof is Jest/jsdom on the production extension set plus Playwright embed-card/block-menu suites.

## Tests run

- `slashInsertFocus.test.ts` 16/16, `slashCommandContract.test.ts` 5/5, blockMenu/editorCommands/textDiagramCardViewer 57/57.
- Playwright `embed-card.spec.ts` + `block-menu.spec.ts` 12/12; spec 215 acceptance re-verified (4 rows).
- `lint:all`: all checks pass except `lint:acceptance` on spec 221 graphToolbar surface, stale from the rename commit on develop and fixed by the rename-test lane ahead in the finish queue.
