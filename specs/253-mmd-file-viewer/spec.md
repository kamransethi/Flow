# Feature Specification: mmd-file-viewer

**Spec**: `253-mmd-file-viewer`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: `package.json` customEditors (`flow.cliDiagram`), `src/shared/diagramFormats.json`, `src/editor/diagramCliFileEditor.ts`, `src/webview/cli-diagram-panel/index.ts`
**Default state**: On by default — no feature flag; `.mmd` files open in the preview-first diagram editor at default priority, exactly like `.d2`.
**Visual evidence**: `specs/253-mmd-file-viewer/evidence/mmd-mac-vscode.png`, `specs/253-mmd-file-viewer/evidence/mmd-mac-vscode-edit-source.png`, `specs/253-mmd-file-viewer/evidence/mmd-appserv-vscode.png`
**Distinct from**: a plain text editor by opening on the rendered Mermaid preview with zoom controls and an Edit source toggle; distinct from the D2/DOT path by rendering in the webview from the bundled Mermaid runtime (no `mmdc` CLI needed) and mounting inline SVG so foreignObject labels show.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Decisions
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: a `.mmd` file opened from Explorer shows the Mermaid viewer (rendered preview first, Edit source toggle), the same journey a `.d2` file already has. Found in Kamran Mac hand-test 2026-12-29: `.mmd` opened as plain text.
- **Scope**: diagram format registry, generated custom-editor selectors, the preview-first file editor host and panel, tests, changelog, escaped-defect log.
- **Assumptions / exclusions**: launch held, no publish; `.mermaid` extension not added (only `.mmd` exists in the product today); neutral examples only.

## Approaches considered

- **Option 1 (chosen)**: reuse the preview-first `flow.cliDiagram` editor for `.mmd`; Mermaid renders in the webview via the bundled `mermaid.min.js` (same runtime/config as fences and the diagram viewer), D2/DOT keep rendering through their CLIs on the host.
- **Option 2**: new `flow.mermaid` custom editor. Rejected: duplicates the panel shell, zoom, source pane and document sync for one format.
- **Option 3**: render `.mmd` through the `mmdc` CLI like D2. Rejected: Mermaid fences are zero-install; requiring a CLI install to view a `.mmd` file would be a worse journey than the fence.

## Problem

`diagramFormats.json` declared Mermaid with `extensions: []` and kind `webview`, and the registry generator only wrote custom-editor selectors for kind `cli` formats (`.d2`, `.dot`, `.gv`). No custom editor claimed `.mmd`, so VS Code opened it as text even though linked `.mmd` files already render inside notes.

## User scenarios

- As a user, clicking `website-redesign.mmd` in Explorer opens the rendered Mermaid diagram, not source text.
- As a user, Edit source reveals the editable source beside the preview; typing updates the preview and the document (dirty/save/undo stay VS Code-native); Show preview only hides the pane.
- As a user with broken Mermaid source, I see a readable error card and fixing the source recovers the preview without reopening the file.
- As a user opening a `.d2` file, nothing changes (host CLI render, no Mermaid runtime loaded).

## Requirements

- **FR-001**: `package.json` `flow.cliDiagram` selector includes `*.mmd` at default priority, generated from the registry (generator check stays green); the Open With display name names Mermaid, D2 and Graphviz DOT.
- **FR-002**: Mermaid registry row declares `.mmd`; `diagramFileEditorFormatForFilePath` resolves `.mmd` (case-insensitive) to Mermaid while CLI-format lookups still do not claim Mermaid.
- **FR-003**: The file editor host loads `mermaid.min.js` only for Mermaid documents; D2/DOT documents do not load it.
- **FR-004**: The panel renders Mermaid in the webview (bundled runtime, shared config/theme, strict security level), mounts inline SVG with active content stripped so foreignObject labels show, and posts no host CLI render request.
- **FR-005**: Edit source toggle, zoom, document sync and error-card behaviour match the D2 journey; broken source shows the error card and recovery works in place.
- **FR-006**: The hand-test escape is logged in `harness/state/escaped-defects.json` with regression tests.

## Clarifications

- None (unattended; decisions below).

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002): Registry test proves `*.mmd` selector, `.mmd`/`.MMD` resolution to Mermaid, and CLI lookups not claiming Mermaid; generator `--check` green.
- **AC-002** (Journey, FR-003): Editor test proves a `.mmd` document resolves `formatId mermaid` with `mermaid.min.js` in the HTML and a `.d2` document does not load it.
- **AC-003** (Journey, FR-004, FR-005): Playwright panel test opens the `.mmd` harness preview-first with visible inline-SVG label, no host render message, Edit source reveals source, edits post document changes and re-render, broken source shows the error card and fixing it recovers.
- **AC-004** (Journey, FR-004, FR-005): Visual Electron proof on Mac (and APPSERV where available): real VS Code, clean profile, sample workspace, `.mmd` opens on rendered preview; screenshot viewed; Edit source screenshot viewed.
- **AC-005** (FR-006): Escaped-defect entry exists with classification and existing regression test paths; full gate green; merged/pushed to `develop` through the serial finish queue; nothing published.

## Decisions

- Reuse `flow.cliDiagram` view type and panel; the name is historical (Mermaid is not CLI-rendered) but renaming the view type would break saved editor associations for D2/DOT.
- Inline SVG mount for Mermaid only; CLI diagrams keep the secure `<img>` data-URL mount. Mermaid config stays `securityLevel: strict` and `parseSvgMarkup` strips active content.
- `.mermaid` not claimed: no product surface produces it today; add later if users ask.

## Out of scope

- `.mermaid` extension, Mermaid language contribution/syntax highlighting in the source pane, publish/release.

## Testing

- Jest: `diagramRegistry.test.ts`, `diagramCliFileEditor.test.ts`.
- Playwright: `cli-diagram-panel.spec.ts` (5 tests incl. new `.mmd` journey).
- Visual: Electron screenshots under `evidence/`, viewed before finish.
- Full `npm run gate` before serial finish.

## Files

- `src/shared/diagramFormats.json`, `src/shared/diagramRegistry.generated.ts`, `src/shared/diagramFormats.ts`
- `scripts/generate-diagram-registry.js`, `package.json`, `package.nls.json`
- `src/editor/diagramCliFileEditor.ts`, `src/webview/cli-diagram-panel/index.ts`, `src/webview/cli-diagram-panel/cli-diagram-panel.css`, `src/webview/shared/mermaidRender.ts`, `scripts/lib/bundleBudgets.js`
- Tests and harness above; `CHANGELOG.md`; `harness/state/escaped-defects.json`
