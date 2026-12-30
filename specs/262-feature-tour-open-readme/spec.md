# Feature Specification: feature-tour-open-readme

**Spec**: `262-feature-tour-open-readme`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: `src/features/featureTour.ts`, `src/features/activation/commands.ts`, `package.json`, `src/__tests__/e2e/44-feature-tour-open-readme.spec.ts`, `src/__tests__/e2e/helpers/launch.ts`
**Default state**: On by default — every `Flow: Open feature tour` invocation opens the tour's `README.md` in the Flow editor in the tour window; no setting or feature flag.
**Visual evidence**: `specs/262-feature-tour-open-readme/evidence/feature-tour-readme-active.png`, `specs/262-feature-tour-open-readme/evidence/feature-tour-manual-reopen.png`
**Distinct from**: opening the tour folder manually or reloading it by acting only once from a pending-open marker written per invocation, not from `workbench.startupEditor`, a workspace setting or every startup/reload.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: fix the feature tour landing on an empty window with no file open; every invocation of `flow.openFeatureTour` must land the user on the tour `README.md` open in the Flow editor in the tour window.
- **Scope**: popup command fresh-download and cached-fallback paths, a narrow `workspaceContains` activation event, an activation-time marker consumer, and a guarded marker watcher for an already-open tour window. No `workbench.startupEditor` workspace setting (VS Code ignores it in folder configuration).
- **Assumptions / exclusions**: no `onStartupFinished` or broad `workspaceContains` activation; opening the folder manually later must not force README open again; missing `README.md` fails soft with no error toast loop; no new setting, dependency, message type, publish or version bump; full gate and merge belong to the serial finish lane.
- **Confirmed paraphrase**: owner-directed quick fix 2026-12-30 — write `.flow-open-readme.json` after cache replacement and before `openFolder` (also cached fallback), activate via `workspaceContains:.flow-open-readme.json`, consume only in the tour cache workspace, open `README.md` with `vscode.openWith` `flow.editor`, and watch from a stable path for the already-open tour window case. Finish-lane review fix: the already-open window removes the handled marker immediately (real VS Code focuses the existing tour window on re-invocation; the old 1.5 s grace timer raced startup and could leak the marker), and a failed `openFolder` clears the marker.

## Approaches considered

- **Option 1 — `"workbench.startupEditor": "readme"` in the tour `.vscode/settings.json`.** Rejected with evidence: VS Code observes that setting globally and ignores workspace/folder configuration; Pepper reproduced an empty editor in real VS Code on APPSERV.
- **Option 2 — `onStartupFinished` or a broad `workspaceContains` Markdown wildcard activation.** Rejected: adds activation tax to unrelated workspaces.
- **Option 3 — pending-open marker + narrow activation + guarded consumption + parent-based watcher.** Chosen. In real VS Code the watcher must be based at the global-storage parent because `replaceFeatureTourCache` swaps the cache folder on every fresh invocation, which detaches a watcher based inside it; the watcher removes the handled marker immediately since VS Code reuses the existing tour window on re-invocation.

## Problem

`openFeatureTour` downloads fresh to `globalStorageUri/feature-tour`, replaces the cache and calls `vscode.openFolder(cacheDir, { forceNewWindow: true })`, but nothing opens `README.md`; users see an empty window and must guess which file to open. Because the extension has no activation event for the fresh tour folder, it may not be active when the new window opens.

## User scenarios

- As a user invoking `Flow: Open feature tour` for the first time, the new tour window opens with `README.md` active in the Flow editor.
- As a user invoking the command while offline with a cached tour, the tour window opens with `README.md` active in the Flow editor.
- As a user invoking the command while the tour window is already open, that window surfaces `README.md`.
- As a user opening the downloaded tour folder manually later, no marker remains and `README.md` is not forced open or focused.
- As a user with a tour archive missing `README.md`, the folder still opens without an error toast loop.

## Requirements

- **FR-001**: Every `flow.openFeatureTour` invocation — fresh download and cached fallback — shall write the pending-open marker in the cache after the cache is ready and before `openFolder`, and the tour window shall consume it to open `README.md` in the Flow editor (`vscode.openWith` + `flow.editor`); a missing `README.md` shall fail soft without an error toast loop.
- **FR-002**: Activation shall add only the narrow `workspaceContains:.flow-open-readme.json` event (no `onStartupFinished`, `*` or broad `workspaceContains`), and marker consumption shall be guarded to the current workspace being the feature-tour cache so manual folder reopen without a marker does not force `README.md`.
- **FR-003**: An already-open tour window shall watch for the marker from the stable global-storage parent (surviving cache directory replacement), open `README.md` when a new marker appears, and remove the marker content it handled so a later manual reopen does not force README.
- **FR-004**: Focused unit tests shall cover marker write on fresh/cached paths, consumption, workspace guard, missing README and watcher cleanup; a real VS Code Electron journey shall prove cold README-active tour window, already-open re-invocation, and no README on manual reopen with viewed screenshots; spec artifacts, CHANGELOG and handoff shall be committed.
- **FR-005**: The branch shall be pushed with a handoff commit so the serial finish lane runs the full gate and merges; no publish or version bump.

## Clarifications

- Owner facts verified by Pepper are accepted as-is; `workbench.startupEditor` in workspace settings is explicitly rejected.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `44-feature-tour-open-readme.spec.ts` invokes `Flow: Open feature tour` in real VS Code and asserts the new tour window has `README.md` as the active tab and its content rendered in the Flow editor; `specs/262-feature-tour-open-readme/evidence/feature-tour-readme-active.png` shows it and was viewed.
- **AC-002** (FR-001, FR-002): `featureTour.test.ts` proves the marker exists before `openFolder` on fresh and cached fallback, consumption deletes it and calls `vscode.openWith` with `flow.editor`, an unrelated workspace leaves it untouched, and a missing README deletes it with no `showErrorMessage`; `paletteManifest.test.ts` proves only the narrow marker activation event exists; the E2E manual reopen has no README tab (`feature-tour-manual-reopen.png` viewed).
- **AC-003** (FR-003): `featureTour.test.ts` proves the watcher watches from the global-storage parent, opens README from a newly written marker and cleans it up; E2E re-invocation opens README in the already-open tour window after its tab was closed, consumes the marker, and checks any additional window for README.
- **AC-004** (FR-004): Focused Jest, typecheck, ESLint and lint checks for touched areas pass; spec/plan/tasks/checklist, CHANGELOG and handoff exist with the evidence screenshots tracked.
- **AC-005** (FR-005): Branch `feature-tour-open-readme` is pushed with a handoff commit; full gate and serial merge are performed by the finish lane.

## Out of scope

- Changes to the feature tour repository content, `workbench.startupEditor`, new settings, dependencies or message types.
- Publishing, release, version bump, browser/macOS/Windows execution (Linux/APPSERV Xvfb journey evidence here).
- Changing cache replacement semantics or archive extraction tests beyond the marker ordering.

## Testing

- Layer: Jest for host marker write/consume/guard/watcher and activation events; real VS Code Electron E2E (`src/__tests__/e2e/44-feature-tour-open-readme.spec.ts`) under Xvfb for the journey; full gate delegated to finish lane.
- Proof: `npm test -- src/__tests__/features/featureTour.test.ts src/__tests__/architecture/paletteManifest.test.ts`; `xvfb-run -a npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/44-feature-tour-open-readme.spec.ts`; `npm run typecheck`, ESLint on touched files, `npm run lint:specs`, `npm run lint:docs`, `npm run lint:arch`.
- `npm run gate` (finish lane).

## Files

| File | Role |
| --- | --- |
| `src/features/featureTour.ts` | Pending-open marker write on fresh/cached paths, guard, activation consumer and parent-based watcher |
| `src/features/activation/commands.ts` | Register marker consumer/watcher with feature tour activator |
| `package.json` | Narrow `workspaceContains:.flow-open-readme.json` activation event |
| `src/__tests__/features/featureTour.test.ts` | Marker write/consume/guard/fail-soft/watcher unit tests |
| `src/__tests__/architecture/paletteManifest.test.ts` | Activation-event narrowness test |
| `src/__tests__/e2e/44-feature-tour-open-readme.spec.ts` | Real VS Code journey: cold README-active, already-open re-invoke, manual reopen |
| `src/__tests__/e2e/helpers/launch.ts` | Optional reused `userDataDir` and folder-only launch for manual-reopen check |
| `specs/262-feature-tour-open-readme/evidence/*.png` | Viewed journey screenshots |
| `CHANGELOG.md` | Unreleased Fixed entry |
| `harness/state/handoffs/` (session fragment for this branch) | Branch handoff for finish lane |
