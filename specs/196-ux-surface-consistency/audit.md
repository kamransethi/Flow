# UX surface consistency audit (spec 196)

Produced 2026-12-21 by four read-only audit passes over `develop` @ `2c4a29a`
(Markdown editor + embeds; PDF/Office/Spreadsheet/HTML-outline viewers; BPMN/
Excalidraw/CLI/viewer/OFK diagram surfaces; Settings/Skills/Home/Graph chrome
plus host lifecycle). This is the evidence base for [spec.md](spec.md),
[plan.md](plan.md) and [tasks.md](tasks.md).

**Every `file:line` below is audit-time. Re-verify with `rg` before editing.**
Tags: `parity` (user-visible inconsistency), `dupe` (duplicated code a shared
seeam should own), `token` (raw design value), `a11y`, `copy` (wording).

## 1. Host panel-open duplication matrix

The same five elements are hand-written per surface: panel options
(`enableScripts`, `localResourceRoots`, `retainContextWhenHidden`),
`registerFlowPanel`, `handleFlowChromeMessage`, the dist-asset `asWebviewUri`
loop, and nonce + escaped-JSON init. Only `diagramCustomEditors.ts` (line 53)
extracts an options helper.

| Host site                                           | Repeated elements                                                                                               |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/editor/handlers/bpmnHandler.ts:104-155` <!-- lint-docs-ignore -->        | opts :109-111, registerFlowPanel :115, chrome+link if-chain :132-142, asUri :52, nonce+init :54/:74             |
| `src/editor/handlers/excalidrawHandler.ts:84-182`   | same five (:89-91, :95, :112, :154-182)                                                                         |
| `src/editor/handlers/spreadsheetHandler.ts:83-121`  | same five (:88-90, :94, :105, :121)                                                                             |
| `src/editor/diagramViewerPanel.ts:118-130`          | opts :123-124, registerFlowPanel :128, chrome :130, asUri :59, nonce+init :61/:85                               |
| `src/editor/diagramCustomEditors.ts`                | internal opts helper :53, but chrome+OPEN-link if-chain twice (:107-111, ~:187)                                 |
| `src/features/flow/graphPanel.ts`                   | opts :211-213, registerFlowPanel :218, chrome :278, webviewHtml :480                                            |
| `src/features/skillsLibraryPanel.ts:514-531`        | opts :519-521, registerFlowPanel :531; own `SKILLS_OPEN_URL` https-gate :484-487 parallels `OPEN_EXTERNAL_LINK` |
| `src/features/home/flowHomeHtml.ts:36-63`           | asUri :36, nonce :38, init-escape :46, webviewHtml :48                                                          |
| `src/editor/SettingsPanel.ts:89-173`                | opts :94-96, registerFlowPanel :102, asUri ×2 :157/:162, nonce+webviewHtml :170/:173                            |
| `src/editor/office/officeCustomEditor.ts:60-76`     | opts :60-61, registerFlowPanel :65, chrome :76                                                                  |
| `src/editor/pdf/pdfCustomEditor.ts`                 | opts :168-169, registerFlowPanel :176, chrome :187, own openExternal :139                                       |
| `src/editor/xlsx/xlsxCustomEditor.ts:58-101`        | opts :58-59, registerFlowPanel :78, chrome :101                                                                 |
| `src/editor/htmlOutlineEditor.ts`                   | webview.options :312-315, registerFlowPanel :322, nonce :324, own openExternal :384                             |
| `src/editor/ofkFileEditor.ts:123-149`               | opts :123-124, registerFlowPanel :126, chrome :149, asUri :44, nonce+init :46/:67                               |
| `src/editor/diagramCliFileEditor.ts:99-136`         | opts :99-100, registerFlowPanel :102, chrome :136, asUri :49, nonce+init-escape :51/:53                         |
| `src/editor/handlers/diagramViewerHandler.ts:22-53` | clean; typed router, no scaffolding                                                                             |

Cross-cutting counts: hand-written panel options 12×; `registerFlowPanel` +
`handleFlowChromeMessage` pair 13×; dist-asset asWebviewUri loop 10×; JSON-init
`<`→`\u003c` escape 8× (`skillsLibraryHtml.ts:33`, `flowHomeHtml.ts:46`,
`diagramCliFileEditor.ts:53`, `pdfPanelHtml.ts:76`, `spreadsheetPanelHtml.ts:51`,
`excalidrawHandler.ts` ~:180, `ofkFileEditor.ts` ~:66, `diagramViewerPanel.ts`
~:85); OPEN-link if-chain 3× (`fileHandlers.ts:56-58` router vs
`bpmnHandler.ts:134-141`, `diagramCustomEditors.ts:107-112`). <!-- lint-docs-ignore -->

Diagram group extras: identical `replaceDocumentText` ×3
(`diagramCustomEditors.ts:37`, `diagramCliFileEditor.ts:74`, `ofkFileEditor.ts:72`)
and identical `lastApplied` echo-skip watcher ×3 (`diagramCustomEditors.ts:85-97`,
`diagramCliFileEditor.ts:120-132`, `ofkFileEditor.ts:136-146`).

`src/editor/webviewShell.ts` already centralizes nonce, CSP builder, document
skeleton (:46, :66, :121); all 15 builders call `webviewHtml()`. What each
builder still hand-rolls: the asset loop, init escape/injection, and per-surface
CSP capability lists (the CSP deltas themselves are legitimate).

## 2. Host HTML-builder defects (real bugs, not just duplication)

- `src/editor/xlsx/spreadsheetPanelHtml.ts` — init JSON (lines 51 and 73,
  contains raw CSV text) is **not** `<`-escaped, unlike pdf :76, office :72,
  htmlOutline :57; a `</script>` sequence inside a CSV breaks out of the init
  script (`parity`).
- `src/editor/xlsx/spreadsheetPanelHtml.ts:59-66` — omits `formAction: "'none'"`
  that pdf :70, office :66, htmlOutline :51 set (`parity`).
- Identical `asUri` helper copy-pasted 4×: `pdfPanelHtml.ts:38`,
  `officePanelHtml.ts:36`, `spreadsheetPanelHtml.ts:39`, `htmlOutlinePanelHtml.ts:31`;
  identical head/body/`window.FLOW_*_INIT` blocks at `pdfPanelHtml.ts:72-78`,
  `officePanelHtml.ts:68-74`, `spreadsheetPanelHtml.ts:67-75`, `htmlOutlinePanelHtml.ts:53-59` (`dupe`).

## 3. Panel chrome idioms

- `src/webview/office-panel/officeChrome.ts` — hand-built
  titlebar/ribbon/shell (lines 205-206, 233-242, 260-261) instead of
  `createPanelShell`; third chrome idiom in the viewer group (`dupe`).
- Zoom/fit live in PanelShell slots on the viewer (`diagramViewerApp.ts:74-91`)
  but in a second toolbar row on BPMN (`BpmnToolbar.tsx:299-352`), nowhere on the
  CLI preview (`cli-diagram-panel/index.ts:70-77`) and nowhere on the
  spreadsheet panel (`parity`).
- `officeChrome.ts:20-23` — `formatZoom` byte-identical to
  `src/webview/pdf-panel/zoomModel.ts:15-18`; `officeViewerApp.ts:417-450` builds <!-- lint-docs-ignore -->
  its own zoom `MenuEntry[]` instead of `zoomModel.ts:31-60` `zoomMenuEntries` (`dupe`). <!-- lint-docs-ignore -->
- `officeChrome.ts:79-115` find popup duplicates `pdfFindPopover.ts:107-126` <!-- lint-docs-ignore -->
  anatomy (same labels "Previous match"/"Next match"/"Close find") (`dupe`).
- `officeChrome.ts:244-255` puts page/zoom/find status in the shared Flow status
  bar; pdf puts page nav in the header (`pdfViewerApp.ts:470-484`) — same
  information, different place (`parity`).
- `BpmnApp.tsx:336` — PanelShell has no `mark`; Drawing/cli/OFK set one
  (`ExcalidrawApp.tsx:481`, `cli-diagram-panel/index.ts:73`, `ofkFileEditor.ts:45`) (`parity`).
- Titles: `diagramViewerPanel.ts:47` uses "·" separator vs "—" (`bpmnHandler.ts:21`, <!-- lint-docs-ignore -->
  `excalidrawHandler.ts:132`); header title differs from tab title (:98);
  `xlsxCustomEditor.ts:93` tab title is a bare relative path vs
  `Spreadsheet — …` (`spreadsheetHandler.ts:105`); `SpreadsheetApp.tsx:140`
  header title is the raw path (`splitPanelTitle` finds no separator) vs derived
  title + muted file name (`pdfViewerApp.ts:466-467`, `officeChrome.ts:317-320`);
  `HtmlOutlineApp.tsx:354-355` is a fourth convention (`copy`/`parity`).
- `graphPanel.ts:482` — HTML `<title>` "Foam-style Graph View" leaks internal
  jargon; panel title "Knowledge Graph" (:208) is right (`copy`).

## 4. Feedback and state parity

- `src/webview/spreadsheet-panel/useIronCalcModel.ts:67-69` — engine/model failure
  logged via `console.error` only; UI shows "Loading spreadsheet engine…"
  forever (`SpreadsheetApp.tsx:174-178`); no `InlineError` + Retry (`parity`).
- `SpreadsheetApp.tsx:169` — Save disabled without `disabledReason`; no unsaved
  indication; contrast `HtmlOutlineApp.tsx:380-389` (`parity`).
- `src/editor/xlsx/xlsxCustomEditor.ts:100-119` — standalone file mode never
  fires `onDidChangeCustomDocument`; closing the tab silently discards unsaved
  edits (block mode has Cancel/Apply, `SpreadsheetApp.tsx:157-171`) (`parity`).
- `xlsxCustomEditor.ts:123-128` — `buildErrorHtml` hand-rolls a full HTML page
  (no `webviewShell`, CSP, theme attrs) with no Retry (`parity`);
  :118 hand-rolled `setStatusBarMessage("$(check) Spreadsheet saved", 3000)`
  instead of `flashSuccess` (`copy`).
- `pdfViewerApp.ts:386-390` — fatal open error is a `PanelStatus` with no Retry;
  siblings wire retry (`BpmnApp.tsx:375`, `spreadsheetRenderer.ts:303`) (`parity`).
- `officeViewerApp.ts:214` — error `PanelStatus` without Retry (`parity`).
- `HtmlOutlineApp.tsx` — status slot covers loading/empty only (lines 291-303);
  no error state with Retry (at most a warning `InlineStatus`, :522-527) (`parity`).
- `ExcalidrawApp.tsx:489-491` — Apply has no loading/disabled/`disabledReason`;
  BPMN's does (`BpmnApp.tsx:345-353`); double-click can double-send PANEL_SAVE (`parity`).
- `ExcalidrawApp.tsx:95-99` — ErrorBoundary error is a dead-end `PanelStatus`,
  no Retry/reload (`parity`).
- `ofkFileEditor.ts:58` — render failure renders the raw `unavailable` string;
  :89-93 no loading state during async render; :59-69 hand-rolled problems `ul`.
  The CLI panel shows the target pattern (`cli-diagram-panel/index.ts:94-119`
  spinner + `createInlineError` with Retry/Check again) (`parity`/`dupe`).
- `cli-diagram-panel/index.ts:136` — "Unknown diagram format" as a bare status
  span, not `InlineError` (`copy`).
- `pdfCustomEditor.ts:132-139` — hand-rolled modal confirm via raw
  `showWarningMessage` instead of `confirmModal` (office does it right
  `officeCustomEditor.ts:106-109`) (`parity`).
- `officeCustomEditor.ts:74-81` — routes only `OFFICE_PANEL_READY`; no
  `OPEN_EXTERNAL/FILE_LINK` handling unlike pdf (:193-197) and htmlOutline
  (:384) (`parity`).

## 5. Embed-card parity (inside the Markdown editor)

- `src/webview/extensions/customImage.ts:440-468` — drawio is a plain image
  node: no embed card, no Copy/Export/Open-editor actions, no save badge; open
  only via double-click (`parity`).
- `src/webview/extensions/contentRenderers/ofkRenderer.ts:31-41` — linked `.ofk`
  card is the only diagram embed without `exportActions` (no Copy/Save as SVG);
  its fence twin exports (`parity`).
- `bpmnRenderer.ts:88-94` — unreadable/failed BPMN shows the "No preview yet"
  empty state; no error path unlike excalidraw/spreadsheet/ofk (`parity`).
- `bpmnRenderer.ts:23` — label "BPMN Process" (title case) vs card label
  "BPMN process" :61 (`copy`).
- Open-editor tooltip drift: "Open in BPMN editor" `bpmnRenderer.ts:62`,
  "Open in drawing editor" `excalidrawRenderer.ts:172`, "Open in spreadsheet
  editor" `spreadsheetRenderer.ts:250`, "Open in text editor" `ofkRenderer.ts:34`,
  "Open diagram" `textDiagramCard.ts:147` (`copy`).
- `excalidrawRenderer.ts:191-192`, `spreadsheetRenderer.ts:303-304`,
  `ofkRenderer.ts:63` — InlineError Retry relabeled/repurposed as "Open editor" (`copy`).
- `src/webview/chrome/editorStatusbar.ts:79-81` — diagram count selects only
  `.mermaid-render-block, .drawing-block-wrapper`; ofk/d2/dot/bpmn/spreadsheet/
  linked-note cards (roots `.ui-embed-card`) are never counted (`parity`).
- `editorStatusbar.ts:49-53` — the diagrams item click posts "Diagram count
  updates in this note"; neither what happened nor what to do (`copy`).
- Consistent across the rest: header action order, empty-state "Open editor"
  action, loading labels, `disabledReason`s ✓.

## 6. Messaging hygiene (raw sends, dead code)

- Webview: `src/webview/editor.ts` — raw `vscode.postMessage(` at 15+ sites
  (including lines 257, 497, 919, 1278) instead of `postTypedMessage`;
  `mountBpmnPanel.tsx:30`, `previewLoader.ts:78`, and `ExcalidrawApp.tsx`
  (lines 342, 444, 453) (`dupe`).
- Host: `diagramCustomEditors.ts` (lines 93 and 196), `bpmnHandler.ts` <!-- lint-docs-ignore -->
  (lines 145, 170, 188), `excalidrawHandler.ts` (lines 55, 65, 114) raw
  `webview.postMessage` while `ofkHandler.ts:81` uses `postToWebview` (`parity`).
- `src/webview/core/editorViewApi.ts:23-25` — syncs the removed zoom-level readout
  class, which exists nowhere in `src/webview`: dead code from removed zoom UI (`dupe`).
- `aiExplainPanel.ts:47-54` — uses markdown-it for read-only prose;
  `harness/docs/DESIGN.md § 7. Components` documents `marked()` + `.md-prose`
  for this surface (class correct :260) (`dupe`).
- `aiExplainPanel.ts:77-79` — `flashDone` re-implements the swap-icon-to-check
  feedback that `uiDomEmbedCard.ts` owns (lines 183-190, 353-359) (`dupe`).
- `ofkHandler.ts:170-171` — no-op router registrations just to satisfy the
  contract; `ofkFileEditor.ts:5-7` bypasses the MessageRouter and re-implements
  OFK render (:97-114) vs `ofkHandler.ts:60-85` (`dupe`).

## 7. Modeler seam preparation (BPMN today, DMN/Forms later)

Message-type census: BPMN 10 types (`src/shared/messageTypes.ts`, lines
264-271 and 416-422), Drawing 8 (:255-261, :422-424), CLI 5
(`payloads/cliDiagramPayloads.ts:6-7` plus DOC_CHANGED/UPDATE/OPEN), OFK 11
(`ofkMessages.ts:12-13` plus handler set); the
SAVE/CANCEL/DOC_CHANGED/DOC_UPDATE/PREVIEW_GENERATED shapes repeat per
format with only the payload differing.

Engine-generic BPMN code (a DMN/Form panel would copy verbatim today):
`bpmn-panel/index.tsx` + `mountBpmnPanel.tsx` (mount/init-theme);
`BpmnApp.tsx` (lines 211-275 and 332-376: file-mode sync, Apply/Cancel,
PanelShell/InlineError chrome); `bpmnDocumentSync.ts:98-161` (change reporter +
echo-skip); `previewLoader.ts:19-75` + `offscreenPreview.ts:14-53` (offscreen
render+relay); `BpmnToolbar.tsx:275-295` (`disabledReason` idiom).
Engine-specific (stays per format): `bpmnEditorControls.ts` (lines 29-137 and
535-621: service types + actions); `bpmnContextMenu.ts:216-333`;
`bpmnLinks.ts:9-55` (moddle namespace); `bpmnResize.ts`; `bpmn-dark.css`
djs-* selectors.

## 8. Minor token/a11y findings

- `src/webview/pdf-panel/pdf-panel.css` — raw px spacing (lines 146, 152, 191,
  205-206), frozen at 5 literals in `design-tokens-baseline.json:14`
  (shrink-only) (`token`).
- `src/webview/office-panel/office-panel.css` — :287 (`z-index: 1`), :194 and
  :320 (px widths) — same patterns pass unfrozen while pdf's are frozen (`token`).
- `src/webview/html-outline-panel/html-outline-panel.css:38` — `width: 200px` raw (`token`).
- `graph-panel/foam/components/graph-canvas.ts:201`, `graph-canvas-3d.ts:151` —
  hand-rolled `<div id="tooltip" role="tooltip">` vs `attachTooltip`, duplicate
  hardcoded id across 2d/3d (`dupe`, minor a11y).
- `graph-panel/graphSearchBox.ts:68-147` — hand-rolled typeahead duplicating
  `createCombobox` async mode (`dupe`).
- `BpmnToolbar.tsx` — hardcoded "(Ctrl/Cmd+Z)" / "hold Ctrl or Cmd" labels
  (lines 284, 292, 340); `bpmnContextMenu.ts:110` correctly uses `formatShortcut` (`copy`).

## 9. Verified consistent — do not churn

- Theme init + shared Flow status bar on all 11 COVERED surfaces
  (`webviewSurfaceChrome.test.ts` markers verified); the 3 EXCLUDED surfaces
  (settings, skills, home) genuinely use shared chrome — exclusion reasons hold.
- Toolbar, block menu, link dialog, inspector tabs, quick prompts: registry-
  driven, shared builders, correct ARIA.
- BPMN context menu via shared `openContextMenu`, danger items last with
  `disabledReason`; `bpmn-dark.css` `!important` all commented with the why;
  tokens only.
- Graph panel: uses `createPanelShell`, shared controls, correct notification
  helpers; its dark/own-tokens exception is documented
  (`harness/docs/DESIGN.md § 7. Components`).
- Icons via `Icon`/`createIcon`/`renderIcon` everywhere; no emoji/glyph escapes.
- Host feedback helpers (`showError`, `showSuccessWithActions`) conform in
  graph/home/skills.

## 10. Not checked (honest limits)

Runtime behaviour (static audit only); `pdf-panel/preRender.ts`, `pdfWorker.ts`,
`officePresentation.ts` internals, `csvModelBridge.ts`/`workbookModelBridge.ts`
internals, office zoom level list accuracy, settings-side Quick prompts UI
(`chrome/settings/pages/QuickPromptCard.tsx`), split-editor footer order,
`MarkdownFileLinkNode.ts` routing, generated `.tw.css` sheets.
