# Review: ux-copy-cleanup

**Spec**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md)
**Base**: `df68977` (develop) · **Reviewed commits**: `2325cdd`, `615cfd4` (plus one assertion on `HEAD`)

## Scope

Changed files: OpenFlowKit canvas bridge/provider, presentation overlay and
Office Present hint, Office chrome/viewer/CSS, PDF viewer/popover/CSS,
Spreadsheet and Excalidraw panel tags, editor titlebar, text-diagram split
editor, shared `panelTitle`/`platform`/`editorCommands`, `embed-card.css`,
`PanelShell.tsx`, tests, Word/PPT acceptance rows + evidence + screenshots,
themes evidence, frames manifest, and the architecture max-lines baseline.

## Reviewer

Independent `flow-review` subagent (fresh session, read-only, reviewed
`df68977..2325cdd` then the follow-up `2325cdd..615cfd4`). Inspected the spec,
plan, diff, connected acceptance lint/evidence, PDF find flow, Office chrome,
presentation overlay, text-diagram editor and panel primitives.

## Findings and resolutions

### Round 1 (`2325cdd`)

| Sev    | Finding                                                                                                                      | Resolution                                                                                                                                                                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High   | CSS fix for the hidden validity pill was uncommitted and the worktree was dirty; `office-panel.css` evidence hash was stale. | Committed the `.text-diagram-status[hidden] { display: none; }` rule (`src/webview/shared/ui/embed-card.css:296`), restored the two CSS files to their original formatting and minimal diffs, re-ran `acceptance:verify` so evidence hashes match HEAD (`615cfd4`). |
| Medium | The jsdom test only checked `.hidden`; CSS was not applied.                                                                  | Added a real-Chromium assertion in `src/__tests__/playwright/embed-card.spec.ts` that the hidden status pill computes to `display: none` in the compiled CSS.                                                                                                       |
| Medium | PDF find close left highlights/result active and `reset()` kept a stale query.                                               | `pdfFindPopover.ts` now calls `onOpen`/`onClose`; `pdfViewerApp.ts` re-runs a non-empty query on open and clears highlights/result on close; `reset()` clears the input value. `#search=` dispatches once through `open()`. <!-- lint-docs-ignore -->               |
| Low    | Narrow PDF header test never opened the popup at 300px.                                                                      | Test now opens Find at 300px and asserts the popup stays within the viewport.                                                                                                                                                                                       |
| Low    | Word/PPT frames manifest still listed removed chrome.                                                                        | `specs/181-visual-uplift/acceptance/visual-uplift.frames.json` word/ppt `required` arrays now match the updated checklist rows. This is a deliberate deviation from the phase-1 mockup HTML (the checklist rows were corrected to the fixed UI).                    |
| Low    | Dead presentation CSS and unused `tag` API.                                                                                  | Removed `.presentation-overview-badge` and `.presentation-presenter-notes-source` rules from `presentation.css`. Kept the `PanelShell` `tag` API with a `shortcut:` note tied to spec 182 rather than deleting a shared primitive mid-phase.                        |
| Low    | `isMac ? "⌘F" : "Ctrl F"` duplicated shortcut formatting.                                                                    | Moved `currentPlatform`/`formatShortcut` into `src/webview/utils/platform.ts` (re-exported from `editorCommands.ts`) and used it in Office and PDF, avoiding pulling `editorCommands` into panel bundles.                                                           |

Also fixed test callers still expecting the old `Done` label (`embed-card.spec.ts`,
`ofk-block.spec.ts`, `embedCardRoundTrip.test.ts`).

### Round 2 (`615cfd4`)

Reviewer confirmed all seven findings resolved, worktree clean, and all
acceptance evidence hashes/screenshots match HEAD. No new high or medium issues.
Non-blocking notes:

- Browser pill check toggles `hidden` on the valid pill instead of racing the
  first paint; the jsdom initial-state assertion plus this compiled-CSS check
  is adequate.
- Added `.pdf-find-result` stays empty after Escape (`pdf-panel.spec.ts`).
- `uiDomPanels.ts` / `panel.css` keep the original phase-1 `tag` comment and
  label selectors; kept as the spec-182 shortcut noted above to avoid churn in
  the graph-2d acceptance surface.
- Frames manifest entries are prose checklist items, not the old mockup
  element strings (see deviation note above).

## Tests run

- Jest: 8 suites / 83 tests passed (officeChrome, editorChrome, pdfPanelShell,
  mermaid-split-editor, textDiagramCardViewer, presentationStage,
  openflowCanvasBridge, embedCardRoundTrip).
- Playwright: office-panel, pdf-panel, embed-card, ofk-block, themes,
  editor-frame — 59 passed, 1 skipped (capture); plus PDF popup test after the
  final assertion.
- `npm run acceptance:verify -- specs/181-visual-uplift/acceptance/visual-uplift.md` (3 rows)
  and `-- specs/001-themes/acceptance/themes.md` (11 rows) after final surface changes.
- `npm run lint:all` passed (typecheck, eslint, CSS tokens, arch, cycles,
  contracts, docs, specs, acceptance, evals, untracked, ratchet, knip).
- `npm run gate` on final HEAD (see state/feature finish).

## Residual risk

Phase-2 (spec 182) still owns the unified viewer shell, real dirty/save state
model, shared Find popover component and editable speaker notes; static
`Saved`/`Local changes`/`Read-only` cues are removed here without replacement.
The phase-1 frames manifest now describes the corrected UI rather than the
historic mockup art. The full Playwright/E2E suites run in `gate:release`, not
in this focused gate.
