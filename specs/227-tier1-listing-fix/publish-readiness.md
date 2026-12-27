# Publish readiness — spec 227 listing update (v2026.12.2701)

**Status:** READY FOR APPROVAL — NOT PUBLISHED. No publish command, registry
upload, tag push or GitHub Release was run. `CREDENTIALS.env` was never read.

## Artifact

- Version: `2026.12.2701` (`package.json`, `package-lock.json`, dated
  `CHANGELOG.md` section) — next calendar version after `2026.12.2401`.
- VSIX: `releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix`
  - Size: `37,917,425` bytes (36.16 MB), `1004` files
  - SHA-256: `FD9CC010595DDD822A280212031A2DC525D79B06382EE89DD84C5E16641CBF68`
- Product ID: `kamransethi.gpt-ai-markdown-editor` (publisher and name unchanged)
- Display name: **Flow Studio - Visual Markdown, Diagrams and Knowledge Management**
  (64 chars, verbatim; in `package.nls.json` and `extension.vsixmanifest`)
- Package: Icon C (`icon.png`, 1024×1024, matches
  `specs/227-tier1-listing-fix/assets/flow-icon-c-1024.png`), 30 keywords,
  categories `Programming Languages` + `Visualization`, dark gallery banner
  `#161617`, `qna` → GitHub Discussions, `pricing: Free`, homepage
  `https://kamransethi.github.io/Flow/`, bugs
  `https://github.com/kamransethi/Flow/issues`, repository
  `https://github.com/kamransethi/Flow`.

## Exact decision Kamran must make

Approve or decline publishing **v2026.12.2701** of
`kamransethi.gpt-ai-markdown-editor` to **both** the VS Code Marketplace and
Open VSX, plus creating tag/GitHub Release `v2026.12.2701` (the GitHub Release
triggers the docs-site deploy). Until Kamran explicitly approves, do not run
any command in the Publish commands section.

## Blockers

1. Explicit publish approval from Kamran (the only required decision).
2. Registry credentials are assumed present under the repository's normal key
   names (`VSCODE_MARKETPLACE_PAT_KAMRANSETHI` / fallback
   `VSCODE_MARKETPLACE_PAT`; `OPEN_VSX_PAT_KAMRANSETHI` / fallback
   `OPEN_VSX_PAT`); availability was not checked without reading
   `CREDENTIALS.env`.
3. The release-time display-name conflict check still runs at publish time
   (the 2026-12-26 collision verdict found no exact match; not a trademark
   clearance).
4. `npm run release` is intentionally not the command for this tree: it expects
   an uncut `## [Unreleased]` section and recomputes/bumps the version. This
   release is already versioned, changelog-cut, gated and packaged, so publish
   the verified prebuilt VSIX with the commands below.
5. Canonical copyright/entity owner is unchanged as instructed
   (`LICENSE.md`: `Copyright (C) 2026 Flux Software`; `package.json` author:
   `Flow contributors`; upstream MIT notice added to `THIRD_PARTY_LICENSES.md`).
   If Kamran wants the canonical owner changed, that is a separate owner/legal
   decision before publishing.
6. Deferred/not approved, not blocking this listing publish: `graph.gif`
   (3.4 MB) compression was not approved; comparison table and Obsidian guide
   were not approved (guide stays draft); GitHub social preview upload awaits
   approval; GoatCounter API token/email verification is separate.

## Publish commands (only after Kamran's explicit approval)

Run from the repository root on `develop`, synced with `origin/develop` and
clean. Load token values from `CREDENTIALS.env` into the environment without
printing them; never pass a token on a command line or read/log the file into a
message.

### 1. Tag and push the approved release commit

```powershell
git status --short --branch
git push origin develop
git tag v2026.12.2701
git push origin v2026.12.2701
```

### 2. VS Code Marketplace

The VSIX was packaged with the shared repository flags (`--no-dependencies
--allow-missing-repository --baseContentUrl
https://github.com/kamransethi/Flow/blob/develop --baseImagesUrl
https://raw.githubusercontent.com/kamransethi/Flow/develop`, branch `develop`),
so its README relative links/images were rewritten to `develop` at package
time. Publishing the verified file by path does not re-run those flags:

```powershell
# Set $env:VSCE_PAT from CREDENTIALS.env key VSCODE_MARKETPLACE_PAT_KAMRANSETHI
# (fallback VSCODE_MARKETPLACE_PAT) without echoing it.
npx vsce publish `
  --packagePath "releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix" `
  --skip-duplicate
```

If republishing from source instead of the verified VSIX (not preferred; this
runs `vscode:prepublish` and re-packages), use the same branch/base-image
flags:

```powershell
npx vsce publish --skip-duplicate --no-dependencies --allow-missing-repository `
  --baseContentUrl "https://github.com/kamransethi/Flow/blob/develop" `
  --baseImagesUrl "https://raw.githubusercontent.com/kamransethi/Flow/develop"
```

### 3. Open VSX

Open VSX consumes the same prebuilt VSIX (it does not apply vsce's base-URL
rewrite, so always publish the file packaged above):

```powershell
# Set $env:OVSX_PAT from CREDENTIALS.env key OPEN_VSX_PAT_KAMRANSETHI
# (fallback OPEN_VSX_PAT) without echoing it.
npx ovsx publish `
  --packagePath "releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix" `
  --skip-duplicate
```

### 4. GitHub Release and docs deploy

Extract the dated `## [2026.12.2701]` body from `CHANGELOG.md` into a notes
file, then create the release with the primary VSIX attached; the
`release: published` event triggers `.github/workflows/release-docs.yml`
(VitePress build + `gh-pages` deploy of the docs site):

```powershell
node -e "const fs=require('fs');const c=fs.readFileSync('CHANGELOG.md','utf8');const m=/^## \[2026\.12\.2701\][^\n]*\n\n([\s\S]*?)\n\n---/m.exec(c);if(!m)process.exit(1);fs.writeFileSync('releases/v2026.12.2701/release-notes.md',m[1]+'\n');"
gh release create v2026.12.2701 `
  "releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix" `
  --title "v2026.12.2701" `
  --notes-file "releases/v2026.12.2701/release-notes.md"
```

### 5. Post-publish verification

- Marketplace: confirm `kamransethi.gpt-ai-markdown-editor` reports
  `v2026.12.2701` and renders the approved display name, description, <=30
  keywords, categories, banner, Q&A link, Free pricing, Icon C and README
  links/images.
- Open VSX: `https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor`
  shows the new version (moderation can lag a few minutes; never republish the
  same version), same fields, Icon C and README links.
- GitHub Release `v2026.12.2701` exists with the primary VSIX; docs site serves
  the new `latest.vsix`; run the clean-profile install smoke from the published
  registry or VSIX.

## Rollback plan

- **Previous release retained:** v2026.12.2401 remains published on both
  registries; its tag `v2026.12.2401` and VSIX
  `releases/v2026.12.2401/gpt-ai-markdown-editor-2026.12.2401.vsix` are kept
  locally; its GitHub Release remains available for reinstall.
- **Never** unpublish a version, delete/move a pushed tag, force-push or
  rewrite history. Registry uploads are immutable per version.
- If a listing field/README is wrong after publish, fix forward on `develop`
  with a normal verified commit and the next date version (for example
  `2026.12.27NN`), then publish the new VSIX the same way.
- If a registry upload fails partway (for example Marketplace succeeds and
  Open VSX fails), keep the tag/commit, retry only the failed registry command
  above (`--skip-duplicate` makes retries safe), and never upload a different
  artifact under the same version.
- If Marketplace shows "pending validation" or Open VSX shows "inactive /
  moderation", wait and re-check the listing; do not republish.
- Docs-site rollback: rebuild/redeploy `gh-pages` from a known release through
  the release docs workflow; never edit `gh-pages` by hand.

## Secret and package hygiene

- `CREDENTIALS.env` and `.env*` are gitignored, never committed, and excluded
  from the VSIX (`.vscodeignore` + `scripts/verify-build.js` forbidden-path
  checks); packaging inspection confirms 0 secret files, 0 `.map` files, no
  source/docs/harness/spec files and no `.vsix` files inside the package.
- No personal email contact was added; support/contact points to GitHub
  Discussions and the issue tracker.
