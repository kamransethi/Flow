# 2026-12-29 — Lane C restore/undo and no-terminal recovery (spec 244)

Completed the two approved gaps in `specs/244-wordlike-restore-recovery`: restore a past version from the Properties History list (last 10 commits) as a new working change with a safety snapshot and Undo toast, plus Undo last share on the Share card (safe one-tap reverting change; unsafe plain explanation + Restore a past version), and plain no-terminal recovery plans/actions for every Save & share / Get latest failure and blocked state. Lane C finished 2026-12-29 via the serial finish-token holder on APPSERV: merged fresh origin/develop (ec3cf36), renumbered the spec from provisional 242 to 244, passed flow-review (High/Medium fixes in 8afb55d, re-review CLEAR) and local finish; nothing published.

## Commits (branch `lane-c/restore-undo`)

- `f361b76` spec(242): wordlike restore/undo and no-terminal recovery (spec, plan, tasks, checklist; provisional 242, renumbered to 244 at finish)
- `2f696ab` feat(gitSync): restore versions, undo share and plain recovery plans (host services, pure recovery/copy, payloads/message, handler, host tests)
- `c148ce5` feat(home): restore button and undo/recovery share UI (inspector history restore, Share card recovery + undo, CSS, webview tests, re-verified acceptance evidence for 181/237/238)
- final docs/handoff commit on top of `c148ce5`.

## What changed

- Host: `src/features/gitSync/gitRecovery.ts` (pure classifier/plans/safety rule + plain copy via `src/shared/restoreCopy.ts`), `gitRestoreService.ts` (restore version, undo last share, blob safety snapshots under `refs/flow/safety/*`, undo restore), `gitRecoveryService.ts` (finish/abort update, retry/keep both/park saved changes, retry share, ask for help), wiring in `gitShareService.ts`/`gitSyncService.ts`/`gitShareState.ts` (detached state, recovery state, quoted-path fix in `getConflictedFiles`), `homeShareModel.ts`/`homeShareActions.ts`/`homeShareCommands.ts`/`flowHome.ts`, `gitHandlers.ts` (RESTORE_FILE_VERSION), shared payload/message types.
- Webview: `historyView.ts` "Restore this version" button wired through inspector callbacks and editor message; `ShareCard.tsx` recovery card (title, safe text, recommended/extra/escape buttons), safe Undo last share, unsafe reason + "Restore a past version"; `home-share.css` and `inspector.css` token-only styles.
- Acceptance evidence re-verified (production surfaces changed): `specs/237-flow-home-share-v0` (Playwright home-panel 7 pass), `specs/181-visual-uplift` (markdown-editor + office-panel Playwright pass), `specs/238-walkthrough-rewrite` (e2e walkthrough pass).

## Tests run and result

- Focused Jest (attempted after final host/UI code; 37 suites, 367 tests): **pass**. Includes `gitRecovery.test.ts`, `gitRecovery.realgit.test.ts`, `gitRestoreService.realgit.test.ts`, `gitShareState.test.ts`, `gitShareService.realgit.test.ts`, `gitSyncService*.test.ts`, `homeShareModel.test.ts`, all `features/home` suites, all `webview/home-panel` suites, `inspectorProperties`, `inspectorTabs`, `inspectorHistoryRestore`, `gitHandlers(.restore)`, `copyGuards`, `recoveryCopyGuard`.
- `npm run lint:all`: **green** (includes eslint, typecheck, arch, css tokens, docs, specs, acceptance 16 checklists/63 items, evals, untracked-imports, ratchet, dead-code).
- `npm run build:debug`: **green**.
- `npx tsc --noEmit -p tsconfig.typecheck.json`: **green**.
- Acceptance verify: 181, 237, 238 all **exit 0**; evidence committed.
- Not run: full `npm run gate` (Jest full + Playwright smoke + E2E smoke + visual) and `npm run gate:release`; machine not thrashing but lane brief says full gate only if time permits.

## Decisions / residuals

- Routine decisions recorded in `specs/244-wordlike-restore-recovery/spec.md § Decisions` (restore/undo create working changes only; blob snapshots; undo-safe rules; retry/keep both/park semantics; unchanged stash name; provisional 242 renumbered to 244 at finish).
- Safety snapshot for undo share is reachable via the Undo toast after Undo last share; snapshot refs are repo objects under `refs/flow/safety/`.
- Restore/undo do not rewrite history or force; no new Git menu, no drafts/branches UI, no PR/publish.
- Legacy editor "Save to Git" failure copy was made plain for the stale-update case; one existing realgit expectation updated accordingly.
- No full gate stamp; finish-token holder should run the gate before finish.

## Finish record

1. Spec 242 was taken by diagram-tools; renumbered to `specs/244-wordlike-restore-recovery` before finish.
2. Flow-review initial and re-review recorded in `specs/244-wordlike-restore-recovery/review.md`; High/Medium data-safety and hash-validation findings fixed in `8afb55d`, re-review CLEAR.
3. Full `npm run gate` run on the final merged HEAD; local `feature:finish` merged into local develop and recorded the cost row. Push unavailable (no credential on APPSERV), so origin/develop remains at `ec3cf36` until relayed. Do not force-push; do not publish.
