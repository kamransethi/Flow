# Publish readiness — spec 227 listing update (v2026.12.2701)

**Status:** **PUBLISHED AND LIVE-VERIFIED (2026-12-27).** Kamran approved
publishing v2026.12.2701 at 14:14 EST; the tag, both registry uploads, GitHub
Release and docs deploy completed, and both listings now report
`2026.12.2701`. See Live publish record below. No secret value was printed or
logged.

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

## Approval record and exact decision

Kamran approved publishing **v2026.12.2701** of
`kamransethi.gpt-ai-markdown-editor` to **both** the VS Code Marketplace and
Open VSX, including tag/GitHub Release `v2026.12.2701` and the docs-site
deploy, on **2026-12-27 at 14:14 EST**. The commands in the Publish commands
section below were then executed in order with the verified artifact; no
republish was needed. Any future release needs its own explicit approval.

## Pre-publish blockers (resolution record)

1. Explicit publish approval from Kamran — **resolved** 2026-12-27 14:14 EST.
2. Registry credentials — present and resolved programmatically at publish time
   from `CREDENTIALS.env` fallback keys (`VSCODE_MARKETPLACE_PAT`,
   `OPEN_VSX_PAT`); no value printed or passed on a command line.
3. Display-name conflict — both registries accepted and published the verbatim
   display name; no conflict encountered (2026-12-26 collision verdict was not a
   trademark clearance).
4. `npm run release` is intentionally not the command for this tree: it expects
   an uncut `## [Unreleased]` section and recomputes/bumps the version. This
   release was already versioned, changelog-cut, gated and packaged, so the
   verified prebuilt VSIX was published with the commands recorded below.
5. Canonical copyright/entity owner is unchanged as instructed
   (`LICENSE.md`: `Copyright (C) 2026 Flux Software`; `package.json` author:
   `Flow contributors`; upstream MIT notice added to `THIRD_PARTY_LICENSES.md`).
6. Deferred/not approved, not blocking this listing publish: `graph.gif`
   (3.4 MB) compression was not approved; comparison table and Obsidian guide
   were not approved (guide stays draft); GitHub social preview upload awaits
   approval; GoatCounter API token/email verification is separate.

## Publish commands used (2026-12-27; recorded for reproducibility/fix-forward)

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

## Live publish record (2026-12-27)

- **Tag:** `v2026.12.2701` at `853fdfa88ccfa3f18015105fc4d2202ca27d7397`,
  pushed to `origin`; `develop` synced 0/0.
- **Marketplace:** published with `vsce publish --packagePath ... --skip-duplicate`
  (credential loaded from `CREDENTIALS.env` fallback key `VSCODE_MARKETPLACE_PAT`
  into `VSCE_PAT` without printing it). Uploaded at
  `2026-12-27T19:24:25Z`; pending validation until `19:42:47Z` (`flags:
  validated`). Live page/API verified: version `2026.12.2701`, verbatim display
  name, new description, Free, banner `#161617`, Icon C from the `2026.12.2701`
  path (SHA-256 `FF5773…83EB`), 11 README images HTTP 200, website
  `?ref=readme` first with install links, support/issue/Discussions links,
  `Try Flow in 2 minutes`, `flow --version` and `flow mcp`.
- **Open VSX:** published with `ovsx publish --packagePath ... --skip-duplicate`
  (credential loaded from `CREDENTIALS.env` fallback key `OPEN_VSX_PAT` into
  `OVSX_PAT` without printing it). Live API timestamp
  `2026-12-27T19:24:33.410844Z`; version/latest `2026.12.2701`; display name,
  description, homepage, qna, bugs, repository, categories, gallery colour
  `#161617`/dark, 31 tags (30 keywords + `__ext_ofk`), Icon C byte-identical,
  download size `37917425`, SHA-256 file matches
  `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68`;
  README checks and 11 image URLs all HTTP 200.
- **GitHub Release:** https://github.com/kamransethi/Flow/releases/tag/v2026.12.2701
  published `2026-12-27T19:24:56Z`; asset
  `gpt-ai-markdown-editor-2026.12.2701.vsix`, 37917425 bytes, digest
  `sha256:fd9cc010…bf68`.
- **Docs deploy:** workflow run
  https://github.com/kamransethi/Flow/actions/runs/52159382470 succeeded at
  `2026-12-27T19:26:16Z`; `gh-pages` commit `702e562`; live
  `https://kamransethi.github.io/Flow/downloads/latest.vsix` downloaded and
  hashed to `fd9cc010…bf68` (verified VSIX); homepage HTTP 200.
- **No republish, no unpublish, no token in output.**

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
