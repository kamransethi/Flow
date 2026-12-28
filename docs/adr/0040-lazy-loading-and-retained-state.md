---
id: "0040"
title: "Lazy loading, retained webview state and the eager-JS budget"
status: active
date: 2026-12-28
---

# ADR 0040 — Lazy loading, retained webview state and the eager-JS budget

## Rule

- **Mermaid loads on demand.** The Markdown editor never ships an unconditional `mermaid.min.js` script tag. The host includes it only when the note already has a Mermaid fence or linked `.mmd`; later insertions inject it through the page's CSP nonce (the modeler preview relay pattern). The Mermaid module initialises only after the runtime exists.
- **Webview assets use a build-versioned token.** `MarkdownEditorProvider` builds the `?v=` token from the extension version plus the host `__BUILD_DATE__`, not `Date.now()`, so tabs in the same build reuse cached JS/CSS and bytecode.
- **Hidden Markdown webviews are not retained.** `retainContextWhenHidden` is off for the Markdown editor after proving content/dirty through TextDocument, scroll/selection through `vscode.getState/setState`, and undo/redo through persisted ProseMirror history snapshots replayed into native history. Pending debounced edits flush on blur/visibility/pagehide. Read-mostly surfaces (HTML outline, Office viewer, Settings, Graph/Home/Skills) drop retain; editors with unsaved webview-owned state (PDF annotations, drawing, spreadsheet/Sheets, modelers, OFK canvas/OFK file) keep it.
- **Eager JS is gated.** `scripts/lib/bundleBudgets.js` sums eager `extension.js` + `webview.js` (and `mermaid.min.js` only if it ever becomes eager again): P0 ratchet 7,700,000 bytes, P1 hard gate 6,000,000 bytes, enforced by `scripts/verify-build.js` on release builds.

## Enforcement

`src/__tests__/editor/mermaidDetection.test.ts`, `markdownEditorLazyMermaid.test.ts`, `assetVersion.test.ts`, `src/__tests__/webview/utils/mermaidLoader.test.ts`, `src/__tests__/webview/core/editorViewState.test.ts`, `src/__tests__/e2e/41-performance-p0.spec.ts`, `src/__tests__/architecture/bundleBudgets.test.ts`, `src/__tests__/architecture/mermaidSingleInstance.test.ts`, and `scripts/verify-build.js`; `lint:arch` / `lint:cycles` keep the new webview modules in layer.

## Why

The 2026-12-28 performance assessment and spec 235 Phase 0 spike measured `10.11 MB` of eager JS on every plain Markdown tab (4.61 MB webview + 5.49 MB Mermaid), `13.18 MB` total eager JS (with a 3.07 MB host bundle), and retained hidden webviews costing roughly 50 MB renderer heap and 145-178 MB Tab working set at 10 tabs. Loading Mermaid on demand removes 54.4% of per-tab JS; a stable asset token preserves Chromium caching; retain-off only works safely when view state and undo/redo survive webview recreation, which the spike proved needs explicit persistence.

## Consequences

- Notes with Mermaid fences/`.mmd` links load Mermaid at open as before; notes without them never request it. First diagram inserted later may show the card's loading state while the script downloads.
- Webview state carries bounded undo/redo snapshots (50 events, 1.5 MB); very large documents or histories beyond the cap restore without the oldest snapshots rather than failing.
- Read-mostly hidden panels reload from their source of truth; transient viewport/filter state is not retained. Editors with unsaved in-memory state still retain hidden context until each gets its own proof.
- Changing asset files or the extension version invalidates the cache token; debug builds include the build timestamp.

## Alternatives rejected

- Bundling Mermaid into `webview.js`: keeps 5.49 MB eager on every tab.
- `?v=Date.now()` cache-bust: forces re-download/re-parse every open.
- Dropping `retainContextWhenHidden` without state/history persistence: loses scroll, selection and undo (spike proved the loss).
- One large host bundle with dynamic `import()`: esbuild CJS inlines the bytes; P1 needs side bundles for the host split.
