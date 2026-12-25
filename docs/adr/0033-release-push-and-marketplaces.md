---
id: "0033"
title: "Auto-push develop and publish releases to both marketplaces"
status: active
date: 2026-12-22
amends: ["0019"]
---

# ADR 0033 — Auto-push develop and publish releases to both marketplaces

## Rule

- **Push after verified finish.** `feature:finish` pushes `develop` to `origin` after its merge, cost/state commit, tests and worktree cleanup; `wave:finish` and `wave:next` push the manifest commits they write on `develop`; a wave agent pushes its own direct develop-side tail commits. Push failures keep the local commits and print `git push origin develop` as the recovery step. Never force-push or push `main`.
- **Release from `develop` through one script.** `npm run release` (`scripts/release.mjs`) preflights clean `develop` synced with `origin`, fetched tags/no existing target tag, `npm ls --depth=0`, local `@vscode/vsce` and `ovsx`, git push access (`--dry-run`), icon limits and README media (`scripts/lib/releaseChecks.js`), packaging link bases (`scripts/lib/packaging.js`), display-name conflicts on both registries, registry PAT verification for every selected product ID, `gh` authentication, a passing `npm run docs:build` and GitHub Pages serving the `gh-pages` branch; then runs `gate:release`, cuts the date version and changelog, builds the release bundles once, packages one VSIX per product ID, commits/tags/pushes, publishes each VSIX to the VS Code Marketplace and Open VSX (`--packagePath --skip-duplicate`), creates the GitHub Release with the primary VSIX attached (whose `release: published` event triggers `release-docs.yml` to deploy the docs site to `gh-pages`), verifies the registries report the version, and prints a `Release retrospective` (what went wrong, how to improve) whose row the release skill records under `harness/state/feedback/`. The GitHub Release and docs deploy are part of every release; there is no VSIX-only skip flag.
- **Product IDs are explicit and repeatable.** `--product-id <publisher>.<name>` defaults to the package identity (`kamransethi.gpt-ai-markdown-editor`); supplied values are the exact set built and auto-published and must include that package identity as the primary product (for example both `kamransethi.gpt-ai-markdown-editor` and the legacy `legacy-publisher.gpt-ai-markdown-editor`). Extra identities are packaged by temporarily swapping `publisher`/`name` in `package.json` with the original restored before the commit; all share one source, version and tag. Only the package identity's primary VSIX is attached to the GitHub Release.
- **Credentials stay inside the script.** Tokens come from `CREDENTIALS.env` (or environment overrides) via `VSCODE_MARKETPLACE_PAT_<PUBLISHER>` / `OPEN_VSX_PAT_<PUBLISHER>`, falling back to `VSCODE_MARKETPLACE_PAT` / `OPEN_VSX_PAT`. Values pass only through child-process env (`VSCE_PAT`, `OVSX_PAT`), never logs or command-line arguments; errors name keys only.
- **`ovsx` is a devDependency** alongside `@vscode/vsce`, so both publish CLIs are installed locally and locked by `package-lock.json`. The current extension identity is `kamransethi.gpt-ai-markdown-editor` (display name **Flow Markdown Editor**, publisher `kamransethi`), with current-tree repository/Pages URLs under `kamransethi`. README media links are rewritten to `https://raw.githubusercontent.com/kamransethi/Flow/develop` (and content links to `blob/develop`) because `develop` is the repository's release branch.

## Enforcement

`harness/tests/gitPush.test.ts`, `harness/tests/releaseCredentials.test.ts` and `harness/tests/releasePlan.test.ts` cover the push helper, token resolution/redaction and product-ID parsing/paths; packaging and URL tests cover the identity. `scripts/release.mjs` enforces the release preflights at runtime; `lint:docs`, `lint:specs` and `lint:adr-catalog` cover the guidance and ADR index. Review covers the docs and script flow.

## Why

The owner is a solo developer using the harness as a software factory: local-only commits and hand-run registry uploads add friction and drift. Auto-pushing `develop` keeps the remote current; one release command with preflight checks prevents empty changelogs, stale docs, missing dependencies, wrong tokens and race-prone docs deploys. Per-product token keys let the new `kamransethi` identity and the legacy listing publish the same release automatically without leaking secrets into command lines. Keeping the release artifact built once and packaged per identity avoids rebuilding or diverging code between listings.

## Consequences

- Registry publication is irreversible per version; partial failures (a registry, or `gh release create`) leave pushed commits/tags and print exact retry commands with key names only. Do not force-push or unpublish to recover.
- `CREDENTIALS.env` needs tokens for each publisher/namespace used (at least `VSCODE_MARKETPLACE_PAT_KAMRANSETHI` and `OPEN_VSX_PAT_KAMRANSETHI`; legacy keys for the old personal publisher when releasing the old listing). The owner creates the `kamransethi` publisher/namespace, moves the GitHub repo/Pages to `kamransethi/Flow`, and installs/authenticates `gh`.
- New commits use repo-local `Flux Software` author identity with the existing email; existing git history is not rewritten.

## Alternatives rejected

- Keeping the old the old personal publisher publisher ID while only changing the display name (preserved auto-updates but kept the personal ID in URLs/package metadata).
- Separate ad-hoc legacy packaging/publish scripts (duplicated gate, ordering, credentials and failure handling).
- Publishing to marketplaces before the tag/push or attaching legacy VSIXs to the GitHub Release (leaves untagged/ambiguous `latest.vsix` state and breaks legacy downloaders).
