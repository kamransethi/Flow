# Scope 1 — 2902 RC VSIX canvas check (evidence)

Date: 2026-12-29 (SHITBOX, Windows, VS Code 1.151.1 `5333c1dd678257d8b3d71cbd683e0923ad2d3d0d`)

## 1. VSIX entry audit

- Path: `C:\Users\DK\OneDrive\Desktop\Flow-Spec247-RC-Fix-2026-12-29\gpt-ai-markdown-editor-2026.12.2902.vsix`
- Size: **38,271,757 bytes**
- SHA-256: **a0763deaf70843b667bd2ab2cca964c9dc3289861e4b4d4fb62e95543e5448a5**
- Method: `System.IO.Compression.ZipFile.OpenRead` over the retained VSIX, filtered to `extension/dist/ofk-canvas/*`.
- Result: **444 canvas entries**, **16,719,293 bytes** uncompressed.
- `extension/dist/ofk-canvas/index.html`: 5,666 bytes.
- Local references in `index.html` all resolve in the VSIX:
  - `./assets/index-IoY48m-V.css` -> present (4,165 B)
  - `./assets/index-nWkAWNM5.js` -> present (2,499,370 B)
  - `./Logo_openflowkit.svg` -> present (2,075 B)

## 2. Clean-profile canvas open check

Method (scripted Playwright Electron on real VS Code, clean temp profile):

1. Fresh dirs `C:\Users\DK\AppData\Local\Temp\flow-ofk-2902-profile2\{user-data,extensions,workspace}`.
2. Copied `flow-feature-tour/02_diagrams/media/04_openflowkit_platform.openflow.json` (135,048 B) and a neutral `README.md` note into `workspace`. <!-- lint-docs-ignore -->
3. Installed the retained VSIX into the temp extensions dir:
   `code.cmd --install-extension <2902.vsix> --force --extensions-dir <temp>\extensions --user-data-dir <temp>\user-data` -> exit 0 (`Extension 'gpt-ai-markdown-editor-2026.12.2902.vsix' was successfully installed.`); `--list-extensions --show-versions` returned `kamransethi.gpt-ai-markdown-editor@2026.12.2902`.
4. Launched `Code.exe` via Playwright `_electron.launch` with `--user-data-dir <temp>` `--extensions-dir <temp>` `--disable-workspace-trust --skip-welcome --skip-release-notes --disable-telemetry --disable-updates <workspace> --goto <workspace>\Team Handbook.md`.
5. Confirmed the Markdown note opened and activated Flow (`flowActivated: true`), then opened `04_openflowkit_platform.openflow.json` from Quick Open (Ctrl+P, as a user in an open workspace).
6. Polled frames for `document.baseURI` containing `ofk-canvas`, `[data-testid="v2-editor"]`, `[data-testid="v2-canvas"] canvas`, and checked for any notification containing `not available in this build`.

Result:

```json
{
  "flowActivated": true,
  "tabVisible": true,
  "frameBase": "https://file+.vscode-resource.vscode-cdn.net/C%3A/Users/DK/AppData/Local/Temp/flow-ofk-2902-profile2/extensions/kamransethi.gpt-ai-markdown-editor-2026.12.2902/dist/ofk-canvas/",
  "hasEditor": true,
  "hasCanvas": true,
  "rendered": true,
  "fallbackWarning": false
}
```

Screenshot: `2902-clean-profile-canvas.png` (197,806 B, retained beside this file) shows the OpenFlowKit canvas editor with the Meridian Commerce Platform scene rendered in the installed 2902 extension, no "not available in this build" fallback.

### Observation (fixed on this branch)

An earlier fresh-profile attempt that opened only `04_openflowkit_platform.openflow.json` (no Markdown note open) showed the raw JSON text editor and the extension host never activated Flow; `package.json` `activationEvents` was only `["onLanguage:markdown"]`. Fixed on this branch by explicit `onCustomEditor:<viewType>` activation events for all 12 custom editors; see `scope1-branch-direct-open.md` and `branch-direct-open-canvas.png` for the branch-VSIX clean-profile proof (activation event `onCustomEditor:flow.openflowCanvas` fired and the canvas rendered with no Markdown note).

## 3. Note on the brief's drawio premise

`src/shared/diagramFormats.json` defines a `drawio` entry (`kind: "external"`, fence `drawio`), but there is no webview fence node/renderer for it; the webview renders `.drawio.svg` as a plain image and `.drawio` as text. D2/DOT have the registry-driven `cliDiagram` fence node. Recorded in spec Decision D3.
