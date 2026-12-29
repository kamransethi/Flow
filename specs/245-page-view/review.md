# Review: page-view (spec 245)

- **Reviewed scope**: `git diff origin/develop...HEAD` base `d6e8a308f368d234bb509ef9f50f8e3e2a9a825d`; initial feature diff reviewed at head `dbe7d4aa48b69964e0b95fa09dcdd6e919f00f69`, fixes verified at `420b597`.
- **Changed files**: 30 files, including `src/shared/pageView.ts`, `src/shared/pageViewCommandMeta.ts`, `src/shared/editorCommandMeta.ts`, `src/webview/core/pageViewPlugin.ts`, `src/webview/features/pageView.ts`, `src/webview/features/presentation.ts`, `src/webview/core/editorExtensions.ts`, `src/features/pageViewExport.ts`, `src/features/documentExport.ts`, `src/features/exportStyles.ts`, toolbar wiring/tests, export/editor tests, docs and `specs/245-page-view/`.
- **Reviewer**: one fresh bounded subagent (session `ses_d3f28b02effe4xYT0iyef8cSzt`), inspected the exact diff, spec/plan, connected files and focused test evidence; no code changes by reviewer. Follow-up verified the fixes.
- **Focused evidence before review**: `npx jest src/__tests__/features/pageView.test.tsx src/__tests__/features/pageViewExport.test.ts --runInBand` -> 2 suites, 20 tests passed.
- **Focused evidence after fixes**: page view, page-view export, presentation stage, toolbar and toolbar overflow suites -> 5 suites, 90 tests passed.

## Findings and resolutions

| Severity | Finding | Resolution |
| -------- | ------- | ---------- |
| Medium | Page-view ProseMirror plugin was only mounted as a passenger of `PresentationModeExtension` (`src/webview/features/presentation.ts:159`, `src/webview/core/editorExtensions.ts:766`), while the test mounted a separate `PageViewExtension` (`src/webview/core/pageViewPlugin.ts:155`), risking silent loss or duplicate plugin key. | `PageViewExtension` is now registered directly in production `src/webview/core/editorExtensions.ts` and removed from `PresentationModeExtension`; duplicate key is gone. Verified fixed. |
| Low | Leading detection only checked `index === 0`, so `hr, hr, p` or a leading `blankLinePlaceholder` before `hr` created an empty Page 1 unlike export (`src/webview/core/pageViewPlugin.ts:39`). | `computePageViewLayout` tracks real content and treats all pre-content dividers, including after blank-line placeholders, as leading; unit coverage added. Verified fixed. |
| Low | Page marker positions used a linear `children.find` per page (`src/webview/core/pageViewPlugin.ts:116-120`). | Prebuilt `pageStartPos` lookup in `buildPageViewDecorations`. Verified fixed. |
| Low | Toggle chain `view.pageView` -> frontmatter service -> `frontmatterChanged` -> active state was not exercised end to end (`src/__tests__/features/pageView.test.tsx:147-159`). | Added end-to-end test driving `runEditorCommand("view.pageView", editor)` through `createFrontmatterService` and `applyFrontmatterPropertyChange`, asserting parsed frontmatter, body class and labels. Verified fixed. |
| Low | `specs/245-page-view/checklist.md:7` and `specs/245-page-view/tasks.md:15` claimed gate green while `spec.md` recorded a halted gate. | `spec.md` Testing and `tasks.md` T006 updated to the final merged-branch full gate result; checklist remains checked because the gate is run on final HEAD before finish. Resolved. |

## Re-review

Follow-up review of `420b597` confirmed all code findings fixed with no new issues; the only remaining item was the documentation evidence, updated here before the final gate.

## Residual risk

- PDF page breaks are verified as CSS/markup strings only, not by rendering a real PDF.
- Editor page-view CSS/layout has no dedicated Playwright page-view harness screenshot; Jest decoration DOM, Playwright layout suite and production build cover it.
- Word no-blank-page behavior is inferred from OOXML page-break count/footer field assertions, not visual pagination.
- Light/dark page-view screenshots were not captured.
