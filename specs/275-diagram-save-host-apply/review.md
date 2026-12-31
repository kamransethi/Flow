# Review — spec 275 diagram-save-host-apply

- **Scope**: `git diff f931a186..66d80892` (base `f931a186`, implementation `7374af57`, review fixes `66d80892`).
- **Reviewer**: one bounded fresh general subagent (`ses_d317ec584ffe8QtoOT27fnsw5d`), read-only, no nested agents; re-reviewed the fix commit and reported review clear.
- **Spec/plan**: `specs/275-diagram-save-host-apply/spec.md`, `plan.md`.

## Files inspected

`src/shared/markdownCodeRanges.ts`, `src/shared/fenceLocate.ts`, `src/shared/messageTypes.ts`, `src/shared/payloads/*`, `src/shared/{flowPreview,excalidrawSnapshot,diagramFenceOrigin}.ts`, `src/editor/diagramFenceApply.ts`, `src/editor/modelerPanel.ts`, `src/editor/handlers/{excalidrawHandler,modelerHandler,documentSyncHandler,linkedContentHandler}.ts`, `src/editor/utils/linkNavigation.ts`, `src/core/{postToWebview,documentEditQueue}.ts`, `src/core/graph/graphFileTypes.ts`, `src/webview/extensions/{LinkedContentNode,linkedContentOpen,textDiagramCard,linkedContentExternalParser}.ts`, content renderers, `src/webview/components/{ModelerPanel,InlineError,PanelStatus}.tsx`, `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/core/{extensionEventBus,extensionEventWiring}.ts`, `src/webview/features/mermaidToExcalidraw.ts`, and new/updated tests.

## Findings and resolutions

- **High — ordinal counted external cards** (`src/webview/extensions/linkedContentOpen.ts`): fixed by counting only `mode !== "external"` inline nodes; mixed external+inline test added. Re-review: resolved.
- **High — empty fence origin used the stub body** (`src/webview/extensions/LinkedContentNode.ts:569`, `linkedContentOpen.ts:43`): fixed by passing raw `currentContent` for `origin.body` while parsing the stub only for editor content; empty-fence test added. Re-review: resolved.
- **Medium — comment/blockquote fence mismatch** (`src/shared/markdownCodeRanges.ts:166-208`, new `src/shared/fenceLocate.ts`): HTML/Obsidian comment fences filtered (code masked first so fence preview comments are preserved), blockquote prefixes stripped for matching and re-applied on replacement; tests cover commented fences, flow-preview comments and blockquotes. Re-review: resolved (unclosed fence inside HTML comment may still refuse safely, no overwrite).
- **Low — unclosed opening fence at EOF** (`src/editor/diagramFenceApply.ts:66-69`): prepends EOL when the body start is not at a line start; test added. Re-review: resolved.
- **Low — post-dispose error post** (`src/editor/handlers/excalidrawHandler.ts:159-181`, `src/editor/modelerPanel.ts:195-219`): captured webview + disposed flag and caught/logged post failures. Re-review: resolved.
- **Deferred (non-blocking) — repeat clicks during host apply** (`ExcalidrawApp.tsx`): panel resets `applying` after `postMessage`, so repeat clicks while the host edit is in flight are ignored by the host guard; the first apply still completes or reports its error and no data is lost. Kept as a minor UX polish for later.

## Tests and residual risk

- Focused suites: `markdownCode`, `diagramFenceApply`, `linkedContentOpenEditor`, `excalidrawHandler`, `modelerHandler` (78 passing); full Jest previously 909 suites / 9976 tests green with `GIT_CONFIG_NOSYSTEM=1`; acceptance evidence re-verified for specs 188, 201, 215 after production-surface changes.
- Residual: a host edit while the note webview is visibly open beside the panel reaches the webview's external-update/review path; normal full-width flow disposes the note webview so it reloads cleanly from the TextDocument. `/canvas` creation and non-diagram panels keep existing flows.
