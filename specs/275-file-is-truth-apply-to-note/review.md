# Review — file-is-truth Apply to note

- **Base SHA**: `cd6f38c5` (`origin/develop` at branch start).
- **Reviewed implementation**: working tree diff vs `cd6f38c5` (implementation, handler wiring, shared contracts, panel conflict UI, unit/E2E tests, spec artifacts).
- **Reviewer**: one bounded fresh report-only subagent (session `ses_d32031687ffeR3jf3ULiZsA4pN`), no edits and no subagents; same session performed the bounded re-review of the fixes.
- **Scope**: source diff and connected callers against `specs/275-file-is-truth-apply-to-note/spec.md` and `plan.md`; correctness, data loss, security, conflict handling, undo, panel routing and test sufficiency.
- **Files inspected**: `src/editor/blockSourceApply.ts`, `src/editor/handlers/linkedContentHandler.ts`, `src/editor/handlers/excalidrawHandler.ts`, `src/editor/handlers/spreadsheetHandler.ts`, `src/editor/modelerPanel.ts`, `src/editor/handlers/modelerHandler.ts`, `src/editor/linkedFilePath.ts`, `src/core/graph/writeToolFs.ts`, `src/shared/messageTypes.ts`, `src/shared/payloads/{modelerPayloads,excalidrawPayloads,panelPayloads}.ts`, `src/webview/core/extensionEventBus.ts`, `src/webview/extensions/LinkedContentNode.ts`, content renderers, `ModelerPanel.tsx`, `ExcalidrawApp.tsx`, `SpreadsheetApp.tsx`, `blockSourceApply.test.ts`, handler tests, E2E spec. <!-- lint-docs-ignore -->

## Findings

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| High | `src/editor/blockSourceApply.ts:236-239` | External `filePath` resolved with a bare path join; crafted `../` or a symlink could write outside the workspace, bypassing `resolveLinkedUri`. | Now resolves via `resolveLinkedUri` (workspace/doc-folder containment and symlink resolution); an unresolved path leaves `absoluteFilePath` null and `applyExternalBlockWrite` refuses before writing. Added refusal test. | <!-- lint-docs-ignore -->
| Medium | `src/editor/blockSourceApply.ts` | Missing/unreadable external revision left `expectedRevision` undefined, allowing a file that appeared later to be overwritten without conflict. | Strict `currentRevision !== snapshot.openRevision` comparison now stops both missing-now-present and changed/deleted files. Added external undo coverage. | <!-- lint-docs-ignore -->
| Medium | `src/editor/blockSourceApply.ts` | Failed inline save left the edit applied with no undo and a later conflict; undo ignored a failed save. | Failed save now best-effort reverts the exact WorkspaceEdit before returning the error; undo checks `saveDocument` and reports failure instead of claiming success. | <!-- lint-docs-ignore -->
| Low | `src/editor/blockSourceApply.ts:288-289` | Applying content ending in a newline doubled the EOL and drifted the fenced block whitespace. | Trailing CR/LF trimmed before writing the replacement; test added. | <!-- lint-docs-ignore -->
| Low | `src/editor/blockSourceApply.ts:507` and handlers | External success toast said "Applied to note" though the note was untouched. | `finishBlockApply` accepts a success message; handlers pass "Applied to file" for external blocks. | <!-- lint-docs-ignore -->
| Low | tests | Gaps for containment refusal, external undo and trailing-newline trim. | All three covered in `blockSourceApply.test.ts`; external conflict UI covered by E2E. | <!-- lint-docs-ignore -->

## Re-review verdict

The same reviewer re-checked the fixes: High and both Medium findings resolved, no new critical/high/medium issues. Two low residuals were accepted:

- `writeLinkedFileDirect`'s internal `detectWriteConflict` still treats an undefined expected revision as no conflict; the host pre-check closes the normal path, with a narrow create-between-check-and-write race remaining.
- The failed-save revert ignores the `applyEdit` boolean and does not save; the note may remain dirty if the revert itself fails, and the original error is still reported.

## Tests and evidence

- Focused Jest: `blockSourceApply.test.ts`, handler suites for excalidraw/spreadsheet/modeler — 44 tests passed; `documentSyncHandlerApplyEdit` included in broader run (74 passed). <!-- lint-docs-ignore -->
- Real VS Code E2E: `src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` — 3 journeys passed (inline CRLF/frontmatter full-screen, external self-write, external conflict UI) with the four evidence screenshots viewed. <!-- lint-docs-ignore -->
- Acceptance reverified for `specs/188-bpmn-editor-features`, `specs/201-dmn-form-panels`, `specs/215-usability-fixes`.
- `lint:all`, focused Jest/E2E and acceptance reverify passed; the full gate run had two unrelated Jest timeout flakes (CLI/ofk) that passed in isolation. Code from this worktree was not landed; this spec folder is pushed for cross-machine comparison.

## Residual risk

- External self-write has a narrow TOCTOU window between the host revision pre-check and the direct writer's own check.
- Inline failed-save revert is best-effort and does not itself save; a failed revert can leave the document edited until the user saves/reloads.
- E2E exercises the Form block; drawing/spreadsheet/BPMN/DMN share the same host apply core and are covered by unit/handler tests and the acceptance regressions rather than separate full-screen journeys.
