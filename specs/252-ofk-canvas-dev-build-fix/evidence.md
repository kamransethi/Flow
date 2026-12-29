# Spec 252 evidence (2026-12-29)

## Root cause (MacBook, verified)
- Real VS Code profile has no installed Flow extension (`~/.vscode/extensions/` + extensions.json: 12 extensions, none `kamransethi.gpt-ai-markdown-editor`). Hand-test ran the dev-host build from `~/Documents/GitHub/Flow` at develop `7d87300`, not RC 2026.12.2902 (VSIX at `~/flow-rc-evidence/`, 38,405,381 B, 445 ofk-canvas entries — never installed in the real profile).
- `~/Documents/GitHub/Flow/dist/ofk-canvas/` was absent; no OFK source on the Mac. Exact log: `window7/.../1-Flow.log` 15:26:31/15:26:35 `Canvas bundle missing: ENOENT ... /Users/kamran/Documents/GitHub/Flow/dist/ofk-canvas/index.html`. Slash created 0-byte `diagram.openflow.json` in the speckit-examples workspace, which fell back to the JSON editor.

## Fix verification
- Focused Jest: guards + provider + create handler green (47 tests across 3 suites at first run; provider/handler 21/21 after realm fix).
- APPSERV worktree `build:ofk-canvas` with no `OPENFLOWKIT_SRC`: built from sibling checkout, 444 files + stamp = 445 entries, lock/sourceHead `1e87d40c`.
- Mac: `npm run fetch:ofk-canvas` cloned pinned `1e87d40c` into the canonical clone and ran npm ci; `npm run build:debug` built `dist/ofk-canvas` (445 entries) in the canonical clone, unblocking F5 immediately. A Mac branch worktree then built the canvas via main-checkout source resolution with no env vars (FR-002 proof).
- Clean-profile Electron, dev-host build (Kamran's hand-test surface), slash `/canvas` → name `launch-plan` → canvas editor opens and renders; created file 583 bytes, valid `openflowkit.scene` v1 JSON; no "not available" warning; direct open of the sample launch-canvas file`diagrams/launch-canvas.openflow.json` renders the canvas editor. Mac screenshots viewed (real WebGL canvas, toolbar/shapes); APPSERV Xvfb screenshots viewed (canvas editor opens, graceful WebGL-off message — Xvfb limit, same as RC report). Screenshot sets: Mac `~/flow-spec252-evidence/screenshots/`, APPSERV `/srv/dev/workspaces/flow-spec252-evidence/screenshots/`, copies in Pepper workspace `flow-spec252-evidence/screenshots/`.
- Note embed: note tab shows dirty dot after slash (embed inserted, unsaved in the harness run; file-on-disk check therefore unchanged — same residual class as RC B2).
- Pre-existing gate blocker fixed en route: spec 221 acceptance evidence was stale after Kamran's Refresh rename (`2e20813`); re-verified (15 Playwright tests passed, 1 skipped) and committed separately. The graph-refresh-label lane also carries label-following changes; expect a small evidence/docs overlap when it integrates.
- Spec-number collision: slash-insert-focus lane also created a spec 252 (uncommitted at time of writing). This lane finishes first and keeps 252; that lane renumbers on integration.
- SHITBOX: no SSH/shell (GUI-only, in active use) — scripted Windows screenshot not possible; Windows rows remain owed. No publish; launch held.
