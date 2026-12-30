# 2026-12-30 — page-card-shadow-meta-fix (spec 261)

Branch `page-card-shadow-meta-fix` integrated fresh `origin/develop` (`d9ba75c`) and finished serially on the MacBook canonical clone. No publish, release, Post, claim, email or CREDENTIALS.env read; launch held.

## What changed

- Page view page cards restored one elevation shadow per page, meta/pills/date/read-time inside the top of page 1 aligned with the Properties panel, bottom-center `Page N` only when a note has a `\newpage` token, flat break gaps, and one unnumbered shadowed card with no pagination signs for token-free notes. Details: `specs/261-page-card-shadow-meta-fix/spec.md`.
- Integrated fresh `origin/develop`; resolved `CHANGELOG.md` and `docs/site/02.writing/01.writing.md` conflicts by keeping both sides and the new GitHub alerts documentation note.
- Renumbered the spec from `259-page-card-shadow-meta-fix` to `261-page-card-shadow-meta-fix` because `origin/develop` already contains `259-page-alert-fill-fix` and `260-surface-consistency`; updated all tracked paths/comments and the feedback fragment.
- Refreshed the affected tracked macOS (`*-chromium-darwin.png`) visual baselines for the merged surface-consistency/alert changes and this Page view card update (19 snapshots); skipped/unbaselined graph snapshots written by `--update-snapshots` were removed.

## Checks

- Full `TMPDIR=/private/tmp npm run gate` run on the merged/deduplicated tree in the feature worktree (`/private/tmp` avoids the pre-existing macOS `/var` vs `/private/var` `sheetWrite`/`sheetHandler` mtime failures). Because no OpenFlowKit source checkout exists on this Mac, the worktree reused the main canonical checkout's stamped pinned `dist/ofk-canvas` bundle for the `openflow-canvas` smoke tests; results are recorded in the HEAD gate stamp.
- Serial finish merged into `develop`, recorded the cost row in `specs/261-page-card-shadow-meta-fix/cost.md`, removed the worktree/branch, and pushed `develop` to `origin`.

## Residuals

- Dark-theme evidence screenshot not captured (light minimum met).
- OFK canvas bundle was not rebuilt from source on this Mac during gate; it reused the main checkout's existing pinned stamped bundle (`dist/ofk-canvas`, OpenFlowKit 2.2.0 / `1e87d40c`). Gate also requires `TMPDIR=/private/tmp` on macOS to avoid the pre-existing `sheetWrite`/`sheetHandler` `/var` vs `/private/var` mtime failures.
- No launch, publish, release, version bump, Post, claim or email; CREDENTIALS.env was never read or committed.
