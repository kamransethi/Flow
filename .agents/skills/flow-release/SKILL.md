---
name: flow-release
description: Cut and publish a Flow release from develop to the VS Code Marketplace, Open VSX, GitHub Release and docs site. Use when the owner asks to release, cut a version or publish.
---

# flow-release

Release from the main checkout on `develop`. The release script owns preflight,
gate, version/changelog cut, VSIX packaging, tag/push, registry publication and
the GitHub Release; never publish manually except when recovering from the
script's printed partial-failure commands.

## 0. Preflight

1. Run `git -C <main-checkout> status --short --branch`; you must be on
   `develop`, clean and in sync with `origin/develop` (finish any feature
   worktree first). Do not release from a feature worktree.
2. Confirm `gh auth status` is signed in; the script also checks it.
3. Decide the product IDs for this release:
   - default (omit flags): `kamransethi.gpt-ai-markdown-editor`
   - include legacy listing:
     `--product-id kamransethi.gpt-ai-markdown-editor --product-id legacy-publisher.gpt-ai-markdown-editor`
   - repeat `--product-id <publisher>.<name>` for any other IDs; the supplied
     set is exactly what will be built and auto-published, and must include the
     package identity (`kamransethi.gpt-ai-markdown-editor`) as the primary product.
4. Credentials live in `CREDENTIALS.env` (never read them into a message or
   log): per publisher `VSCODE_MARKETPLACE_PAT_<PUBLISHER>` /
   `OPEN_VSX_PAT_<PUBLISHER>`, fallback `VSCODE_MARKETPLACE_PAT` /
   `OPEN_VSX_PAT`. Tell the owner the missing key name if the script reports
   one; never ask them to paste a token in chat.

## 1. Reconcile changelog and docs with commits

1. Run `npm run release -- --dry-run` with the chosen `--product-id` flags.
   It prints the computed version, commits since the last release tag,
   product IDs/VSIX paths and current notes without network calls, docs
   builds, credentials or writes; the full preflight runs on the real release.
   It reads local tags only; run `git fetch --tags` first if remote tags may
   be newer, then confirm the printed version matches the real release.
2. Read the commits since the last release tag printed by `--dry-run`.
   Compare them with `CHANGELOG.md` `## [Unreleased]`; some vibecoded changes
   may have skipped the Flow spec process, so add missing user-facing entries
   in plain end-user language (grouped Added / Changed / Fixed as appropriate).
3. Run `node harness/bin/docs-delta.js --since <last-tag>` when there is a
   previous tag, or review the changed commands/settings/features from the
   commit list, and update affected docs pages/screenshots before release. The
   script requires `npm run docs:build` to pass.
4. Re-run `npm run release -- --dry-run` so the notes and commit list reflect
   the edits.

## 2. Approve and cut

1. Show the owner: computed version, the full changelog notes, selected product
   IDs (and VSIX paths), and the commit list since the last tag. Wait for
   explicit confirmation. Remember registry publication is irreversible per
   version.
2. After approval, run `npm run release` with the same `--product-id` flags
   from the main checkout on `develop`. The script runs:
   preflight (`gh`, dependencies, `docs:build`, token verification) → full
   `gate:release` → version/changelog cut → release build and one VSIX per
   product ID → commit/tag/push `develop` + tag → publish each VSIX to the VS
   Code Marketplace and Open VSX → `gh release create` (primary VSIX + notes).
3. The GitHub Release publication triggers `release-docs.yml`; report the
   release URL and any remaining manual step from partial-failure output.

## Failure handling

- The script prints exact retry commands and CREDENTIALS.env key names without
  token values. Relay them; never print or pass a token on a command line.
- Never force-push, rewrite history, skip hooks or unpublish a version to
  "fix" a release. If the gate or docs build fails, fix forward on `develop`
  with a normal verified commit and release again.
