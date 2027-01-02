# Code review — 281 diagram-save-treatment

## Initial review — feat(diagram): unify save treatment across modelers, drawing, canvas and workbench

- **Base**: c77aef754250f4710afa5cc5c11497590595d0d1
- **Head**: 08105ccb5daf6cd9fb8436084d91c218dc949705
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

Reviewed the full branch diff and connected files (`modelerPanel.ts`, `ExcalidrawApp.tsx`, `formModeler.ts`, `PanelShell`/`Button`, `flowChromeColors`, `panelPayloads`). Verified stale/wrong-format saves ignored, requestId correlation, concurrent-save guards, failure keeps dirty + Retry everywhere, payload spreads cover contracts, the extracted chrome module is `vscode`-free for Playwright, CSP building stays in `webviewShell.ts`, no injection path in the OFK script (escaped title, DOM-property error), `formModeler` exposes `commandStack` for block dirty tracking, shortcut/TextDocument dedup is complete, and no Flow-owned diagram surface was missed (`draw.io` remains external per spec).

Findings at Head `08105ccb`:

1. **Medium** — `openflowCanvasChrome.ts` SAVED handler treated ok as Unsaved when `revision !== saveRevision`, including native File > Save and pagehide flush during topbar Save. Fixed in delta review.
2. **Low** — `modelerPanel.ts` failed save cleared `lastApplied`, risking an echo clearing dirty; fixed in delta review.
3. **Low** — `ModelerPanel.tsx` save result accepted a missing `requestId`; fixed in delta review.
4. **Low** — BPMN acceptance item claimed a `Saving…` tag that was not rendered; fixed in delta review.
5. **Low** — AC-002 claimed direct `textDocumentSave.ts` tests that did not exist; added in delta review.
6. **Low/deferred** — modeler undo back to baseline left the tag Unsaved; fixed in delta review.

Residual at initial review: full gate pending; `saveCustomDocumentAs` posts no saved result in either custom-document provider (pre-existing, out of scope). No Critical/High open — pass.

## Delta review — fix(diagram): address save treatment review findings

- **Base**: c77aef754250f4710afa5cc5c11497590595d0d1
- **Head**: f00eac88826695c9533e2ab1f95142c4544e115f
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

All six findings verified fixed; no regressions found.

1. Medium-1 resolved — `openflowCanvasChrome.ts`: `saveRevision` is captured inside the setTimeout after the pagehide flush; an ok SAVED clears dirty when `!wasSaving` (native `saveCustomDocument`) or `revision === saveRevision`; `saveRevision` syncs on clear. Edits posted after the SAVE message stay Unsaved. Regression test added (`ofk-canvas-chrome.spec.ts`).
2. Low-2 resolved — `modelerPanel.ts`: failure no longer resets `lastApplied`, so the edit echo is swallowed.
3. Low-3 resolved — `ModelerPanel.tsx`: result requires a matching string `requestId`.
4. Low-4 resolved — `ModelerPanel.tsx`: file tag renders `panelSaveTag("saving")` while in flight; BPMN acceptance item is accurate.
5. Low-5 resolved — new `src/__tests__/editor/textDocumentSave.test.ts` (5 tests: apply+save, skip-apply, rejection throw, fs fallback, WorkspaceEdit).
6. Low-6 resolved — `ModelerPanel.tsx`: dirty is recomputed on every reporter event; save success compares `lastReported()` to saved content, so undo-to-baseline clears.

Tests reported green post-fix: focused Jest 46 (formPanel/textDocumentSave/diagramCustomEditors), Playwright OFK chrome 3 including native-save regression, `acceptance:verify` for 281/188/201, `lint:all`. Residual: full `npm run gate` pending T009; `Saving…` tag covered in jsdom but not Playwright; `saveCustomDocumentAs` posts no saved result in both providers (pre-existing, out of scope). No Critical/High open — pass.

## Delta review — test(diagram): update BpmnApp file-mode shell expectation for Save

- **Base**: c77aef754250f4710afa5cc5c11497590595d0d1
- **Head**: 032cfbf7254f561879b0945b15a79f34dce04841
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

Test-only delta consistent with the reviewed implementation: `reactPanelShell.test.tsx` now expects BpmnApp file mode `["Save"]` actions and a visible `Saved` tag, matching `ModelerPanel` file mode; the old "no primary actions" expectation was stale from pre-281 behavior. Spec 281 checklist/tasks status updates only (T009 checked). No production code changed since reviewed Head `f00eac88`. Focused Jest 18/18 green per implementer. Residual: re-run full gate after the two unrelated timeout flakes before finish.
