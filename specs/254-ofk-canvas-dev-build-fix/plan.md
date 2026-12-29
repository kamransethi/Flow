# Implementation Plan: ofk-canvas-dev-build-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Smallest complete change at the three seams that produced the escape: build decision (`scripts/lib/ofkCanvasGuards.js` + `scripts/build-ofk-canvas.js`), creation guard + file content (`src/editor/openflowCanvasProvider.ts`, reused by the slash handler and palette command), and the wrong canonical path in `AGENTS.md`. No new message types, no webview change, no bundle format change.
- Dev-build failure is conditional (no source AND no existing bundle AND no explicit skip) so offline/stale-bundle workflows keep working with a warning, while a fresh clone can no longer build green without a canvas.
- Source resolution gains main-checkout/sibling candidates so worktree gates and the canonical clones on all three machines find the pinned checkout without env vars.
- New canvas files carry the canonical `openflowkit.scene` v1 empty document the canvas adapter already parses (`parseAgentDocument`); blank legacy files still open as new.

## Architecture and contracts

- Layers: build scripts (pure guard logic, unit-tested) and extension host provider. Message contracts unchanged (`CREATE_OPENFLOW_CANVAS` reply only on success, as before). Persistence: new-file content changes from 0 bytes to valid JSON; existing files untouched.

## Files and layers

- `scripts/lib/ofkCanvasGuards.js`, `scripts/build-ofk-canvas.js` — Jest architecture tests + real build runs.
- `src/editor/openflowCanvasProvider.ts` — Jest provider + create-handler tests; Electron visual for the journey.
- `AGENTS.md`, `CHANGELOG.md`, `harness/state/escaped-defects.json` — docs/harness.

## Risks and out of scope

- Risk: a machine with neither source nor bundle now fails `build:debug`/gate until `npm run fetch:ofk-canvas` (network + npm ci) or `FLOW_SKIP_OFK_CANVAS=1`. Accepted: that is the point; message names both.
- Risk: empty-document shape drift if upstream bumps the scene format. Mitigated by the pinned lock commit; a lock bump must re-verify `emptyOpenflowCanvasText` against `createEmptyV2Document`.
- Out of scope: publish, version bump, real-profile VSIX install, SHITBOX GUI proof.
