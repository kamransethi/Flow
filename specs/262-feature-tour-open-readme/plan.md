# Implementation Plan: feature-tour-open-readme

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Reuse the existing feature-tour command flow in `src/features/featureTour.ts`; add a small JSON pending-open marker (`.flow-open-readme.json`) written after `replaceFeatureTourCache` and before `openFolder` on fresh download and on the cached-fallback path.
- Add the narrow `workspaceContains:.flow-open-readme.json` activation event so the tour window activates only when that marker is present in its folder; the feature-tour activator registers the command plus marker consumer/watcher.
- Consume the marker only when the current workspace folder equals `featureTourCacheDir(context)`, delete it, and open `README.md` with `vscode.openWith` URI `flow.editor`; fail soft when README or the open command fails.
- Handle an already-open tour window with a marker watcher based at the global-storage parent (not the cache folder, which fresh invocations replace). Open README on create/change and remove the handled marker immediately; a failed openFolder clears the marker.
- Cover with focused Jest, a narrow activation-event test, and a real VS Code Electron journey (cold open, already-open re-invoke, manual reopen without marker).

## Architecture and contracts

- No new message types, settings, dependencies or storage schema; the marker is a temporary JSON file inside the existing cache folder, removed on consumption (including from an already-open tour window).
- `hasCachedFeatureTour`, archive extraction and cache replacement semantics are unchanged; marker is written after replacement and ignored by the README check.
- Activation remains narrow: no `onStartupFinished` or broad `workspaceContains`.

## Files and layers

- `src/features/featureTour.ts`: marker helpers, workspace guard, activation consumer, marker watcher — Jest (`featureTour.test.ts`) + E2E.
- `src/features/activation/commands.ts`: feature-tour activator wiring — E2E activation.
- `package.json`: activation event — architecture test (`paletteManifest.test.ts`).
- `src/__tests__/e2e/44-feature-tour-open-readme.spec.ts` and `helpers/launch.ts`: journey and optional reused profile/folder-only launch — real VS Code Electron.
- `specs/262-feature-tour-open-readme/*`, `CHANGELOG.md`, `harness/state/handoffs/...`: artifacts, docs, handoff.

## Risks and out of scope

- Re-invocation focuses the existing tour window in real VS Code (no new window opens); any additional window is checked for README by E2E. A failed `openFolder` clears the marker so manual reopen stays clean.
- Watcher is scoped to the marker path under the extension's global storage, not user workspaces.
- Full gate/merge is deliberately left to the serial finish lane; no publish or version bump.
