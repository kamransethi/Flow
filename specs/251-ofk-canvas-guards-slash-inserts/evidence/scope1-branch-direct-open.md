# Scope 1 follow-up — clean-profile direct-open activation check (branch VSIX)

Date: 2026-12-29 (SHITBOX, VS Code 1.151.1). Fix: `package.json` `activationEvents` now lists `onCustomEditor:<viewType>` for every `contributes.customEditors` view type (`flow.editor`, `flow.bpmn`, `flow.dmn`, `flow.form`, `flow.ofk`, `flow.spreadsheet`, `flow.pdf`, `flow.office`, `flow.htmlOutline`, `flow.drawing`, `flow.cliDiagram`, `flow.openflowCanvas`) beside `onLanguage:markdown`; `src/__tests__/architecture/paletteManifest.test.ts` asserts every custom-editor view type has a matching event and no orphan `onCustomEditor` event exists.

## Method

1. Built a VSIX from this branch (`node scripts/package.js` with `FLOW_REQUIRE_OFK_CANVAS=1`, `OPENFLOWKIT_SRC` pinned SHITBOX checkout, `GIT_CONFIG_NOSYSTEM=1`; build-only version `2026.12.2901`, `releases/gpt-ai-markdown-editor-2026.12.2901.vsix`, package.json restored).
2. Fresh temp profile `C:\Users\DK\AppData\Local\Temp\flow-ofk-branch-direct3\{user-data,extensions,workspace}`; workspace contained **only** `04_openflowkit_platform.openflow.json` (no Markdown note at all).
3. Installed the branch VSIX into the temp extensions dir (`code.cmd --install-extension ... --force --extensions-dir ... --user-data-dir ...`; installed `kamransethi.gpt-ai-markdown-editor@2026.12.2901`; installed `package.json` contains all 12 `onCustomEditor` events).
4. Launched real VS Code via Playwright Electron on the workspace folder (no file opened, no Markdown note), waited for startup, then opened **only** `04_openflowkit_platform.openflow.json` via Quick Open (Ctrl+P).
5. Polled frames for `ofk-canvas`, `[data-testid="v2-editor"]`, `[data-testid="v2-canvas"] canvas`, and any "not available in this build" notification.

## Result

```json
{
  "tabVisible": true,
  "frameBase": "https://file+.vscode-resource.vscode-cdn.net/C%3A/Users/DK/AppData/Local/Temp/flow-ofk-branch-direct3/extensions/kamransethi.gpt-ai-markdown-editor-2026.12.2901/dist/ofk-canvas/",
  "hasEditor": true,
  "hasCanvas": true,
  "rendered": true,
  "fallbackWarning": false
}
```

Extension-host log proves explicit activation fired:

`ExtensionService#_doActivateExtension kamransethi.gpt-ai-markdown-editor, startup: false, activationEvent: 'onCustomEditor:flow.openflowCanvas'`

Screenshot: `branch-direct-open-canvas.png` (191,606 B) in this folder.

## Note

A cold Playwright Electron launch that passes the `.openflow.json` as a command-line file argument (`Code.exe <file>` / `--goto <file>`) still opened it as JSON text in this harness because the workbench opens the CLI file before the extension-host scan; the same cold-argument behavior occurred for a `.md` custom-editor file. Launching normally and opening the file in the workspace (Explorer/Quick Open, as above) activates Flow via `onCustomEditor:flow.openflowCanvas` and renders the canvas.
