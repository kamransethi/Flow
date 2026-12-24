# Implementation Plan: tour-viewers

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-24

## Approach

- **Phase 1 — tour delivery.** Rework `src/features/featureTour.ts` into `downloadFeatureTour` (fetch `https://github.com/kamransethi/flow-feature-tour/archive/refs/heads/main.zip` with `codeload` fallback, trying unpatched Node fetch, VS Code fetch and OS `curl` in turn inside one hard 60 s in-process deadline), `extractFeatureTour` (existing `jszip`, strip the archive root, reject absolute/`..` entries), `replaceFeatureTourCache` (extract to a staging sibling, swap, keep the previous copy on failure), and `openFeatureTour` (long-running operation, last-download fallback, error with Retry + repo link). Add `app.featureTour` above `app.about` in the editor command metadata and register it in `appCommands` to post a typed `OPEN_FEATURE_TOUR` message handled by the editor UI handler. Delete the `samples/feature-tour` allow rule and README references; test helpers resolve the sibling repo with `FLOW_FEATURE_TOUR_ROOT` override. Update and push the public repo README/notes.
- **Phase 2 — link rules.** Gate `linkedContentExternalParser` so only standalone `![]()` reaches linked content; keep `[]()` as plain Markdown links. Allow table renderers through for image syntax, add linked renderers for `.docx`, `.pptx`, `.pdf`, `.html/.htm` and `.openflow.json`, and make unsupported standalone `![]()` render as a link while round-tripping as `![alt](path)`. Make in-sentence `![]()` degrade to a link.
- **Phase 3 — shared viewer UI.** Extend `PanelShell`/`createPanelShell` with standard viewer actions (Copy link, Reveal, Open on GitHub, Open in tab) backed by a shared host helper; reuse the same header for inline blocks. Extract mountable viewer cores from the panel apps into shared modules and load heavy engines on demand so `webview.js` stays within budget; mount Office/PDF/HTML/table previews view-only inline. Add one resizable source/preview split component for Mermaid, D2, Graphviz and OFK.
- **Phase 4 — presentation.** Extract one presentation stage controller/component (top bar, progress, hints, dock, keyboard, Esc, fullscreen fallback) used by Markdown presentation, PPTX Present mode and HTML outline/HTML inline slides.
- **Phase 5 — verification.** Focused Jest/Playwright/E2E, mockup + acceptance evidence, `flow-review`, `npm run gate`, handoff/feedback fragments.

## Architecture and contracts

- Host download lives behind injectable `fetch`/fs helpers for tests; errors go through `src/features/notifications.ts` or `startLongRunningOperation`.
- New message `MessageType.OPEN_FEATURE_TOUR` in `src/shared/messageTypes.ts` with a `Record<never, never>` payload; `src/editor/handlers/uiHandlers.ts` registers the handler.
- Viewer shell actions extend the existing `PanelShell` slot list (`leading | title | primary | zoom | fit | export | help | overflow | actions`) rather than adding a second header; GitHub URL resolution is a shared pure helper with host-side git remote lookup.
- No new dependency: `jszip` is already installed.

## Files and layers

- Host: `src/features/featureTour.ts`, `src/features/activation/commands.ts`, `src/editor/handlers/uiHandlers.ts`, new shared GitHub URL helper.
- Shared/webview: `src/shared/{editorCommandMeta,messageTypes}.ts`, `src/webview/core/appCommands.ts`, linked-content parser/node/renderers, `PanelShell`/`uiDomPanels`, panels and presentation modules.
- Docs/config: `.vscodeignore`, `README.md`, `scripts/lib/bundleBudgets.js`, `harness/state/**`, public repo README.
- Tests: `src/__tests__/features/featureTour.test.ts`, `src/__tests__/shared/editorCommandMeta.test.ts`, `src/__tests__/webview/core/appCommands.test.ts`, `src/__tests__/editor/handlers/uiHandlers.test.ts`, `src/__tests__/linkedContentExternalParser.test.ts`, `src/__tests__/integration/linkedContentRoundTrip.test.ts`, `src/__tests__/architecture/packaging.test.ts`, `src/__tests__/cli/cli.test.ts`, `src/__tests__/e2e/40-feature-tour.spec.ts`, Playwright viewer specs and test helper for the sibling tour repo.

## Risks and out of scope

- `webview.js` is close to its release budget; heavy viewer engines must stay in lazy side bundles or the build fails.
- Extracting viewer cores from panel apps risks regressing tab viewers; each extraction keeps the existing tab tests green.
- Windows checkout of the sibling repo is required for CLI/E2E tests; `FLOW_FEATURE_TOUR_ROOT` covers other layouts.
- Out of scope: tag pinning, bundled fallback, Draw.io viewer, editing inline document viewers, canvas editing inside `.openflow.json`.
