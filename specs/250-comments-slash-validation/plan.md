# Implementation Plan: comments-slash-validation

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Store `slashRange: "self"` on command metadata for the three commands that validate/anchor before consuming (`reviewComment.insert`, `file.link`, `image.workspaceSearch`); the dispatcher deletes the range for every other slash command and never forwards it. Remove `IGNORES_RANGE` and make `startCommandChain` focus-only.
- Add first-run author write-back in the composer: update the local author immediately, post `UPDATE_SETTING`, and listen for `SETTINGS_UPDATE_RESULT` for failure notices. Update setting copy through the registry and regenerate `package.json`.
- Rebuild the Obsidian comment NodeView DOM and CSS in the warm highlight family (dashed card, comment icon, initials avatar, inline pill), keep review-tab cards separate, and capture real browser evidence screenshots beside NOTE/WARNING alerts.
- Extend `lint-specs.js` with `Created`-dated rules (after 2026-12-29), `Surfaces` exemption, Journey AC, visual-evidence path check, distinct-from, default-state/default-off requirements, and escaped-defect log validation. Document the loop and finish-report order.
- Tests: registry-enumerated slash dispatcher test + static guard; review-comment Jest tests; Playwright `/comme` + visual distinctness + evidence capture; harness lint fixture tests both sides of the date.

## Architecture and contracts

- Editor command metadata (`EditorCommandMeta.slashRange`) and dispatcher contract in `runBlockMenuCommand`; no new message type. Uses existing `UPDATE_SETTING` / `SETTINGS_UPDATE_RESULT` messages and settings bridge (`writeSettingAndAck` already writes Global).
- `lint:specs` reads `**Created**` from spec.md (already emitted by `spec:new`) as the grandfathered-date mechanism; no git-history dependency so integrating other lanes cannot break.
- Escaped-defect log is a tracked JSON data file under `harness/state/` validated by `lint:specs`.

## Files and layers

- Commands/slash: `src/webview/core/{blockMenu,editorCommands,builtinCommands}.ts`, `src/webview/extensions/CommandRegistry.ts`, `src/shared/{editorCommandMeta,reviewCommentCommandMeta}.ts` — Jest real TipTap editor + static guard, Playwright real bundle.
- Visual: `src/webview/extensions/obsidianComment.{ts,css}` — Playwright computed-style assertions and accepted evidence screenshots.
- Harness: `harness/checks/lint-specs.js`, `harness/lib/specs.js`, `harness/state/escaped-defects.json` — harness Jest fixture tests and whole-tree lint.
- Docs/spec: `harness/docs/*`, `AGENTS.md`, ADR 0013, site docs, CHANGELOG, `specs/250-comments-slash-validation/*`.

## Risks and out of scope

- Merge order: OFK may add slash commands before this lands; the behavioural test enumerates from the live registry at runtime, so new commands fail only if they break the contract. Revert/undo is two steps (insert, then slash restore) and is documented rather than hidden.
- Other lanes' evidence hashes for shared settings files are refreshed with `acceptance:verify`; no merge/push/publish/version bump here. The monitor evidence copy is untracked scratch only.
