# Decision packet for Kamran — changelog and VSIX fix (2026-12-28)

**No publish, republish or release-asset replacement was performed.** Everything below is evidence for one owner decision.

## What is wrong today

All published v2026.12.2701 copies are the same binary (SHA-256 `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68`, 37,917,425 bytes): Marketplace, Open VSX, GitHub Release asset, gh-pages `downloads/latest.vsix` and versioned copy, local retained copy. Its packaged `extension/changelog.md` (and Open VSX's changelog endpoint) still contains the removed billing example in the 2026.12.2701 section — 1 guard-banned term. The repo `CHANGELOG.md` is clean, and the GitHub Release notes body is already clean; the binaries and Open VSX changelog tab are stale. <!-- lint-docs-ignore -->

Also found and fixed in the candidate build: current `develop` release builds failed `verify-build.js` because eager JS was 7,704,792 bytes against the 7,700,000 P0 budget after Flow Home v0. Fixed without raising the budget by emitting UTF-8 from the esbuild extension/webview builds (`scripts/build-extension.js`, `scripts/build-webview.js`) plus a guard test; candidate release build passes with eager JS **7,643,387 <= 7,700,000** (headroom 56,613) and every bundle within budget.

## Candidate VSIX (built, not published)

- Version: **2026.12.2801** (build-only calendar version; repo `package.json` remains `2026.12.2701`).
- File: `releases/v2026.12.2801/gpt-ai-markdown-editor-2026.12.2801.vsix` (local ignored artifact).
- Size: **38,226,328 bytes**; entries **1,005**; uncompressed 120,208,806; compressed entries 38,001,452.
- SHA-256: **`8f0e841bf3ac8716203228c33cdf3845a29ba08b87075a669ae7f48e0ec69d15`**.
- Packaged `changelog.md`: verified fixed — Flow Sheets, Flow Home (Beta) v0, 235 P0 plain-English performance summary, walkthrough rewrite; **0 guard-banned terms**. Packaged walkthrough `.md` files are the rewritten versions.
- Audit: `audit.md` (manifest refs all present, runtime assets/WASM/fonts/dictionary/emoji/diagram engines present, 15 `.md` entries all needed or legal, no native `.node` binaries → Windows/macOS/Linux VS Code).
- Smoke: clean-profile install of v2026.12.2701 passes activation, Markdown, Mermaid, Office/PDF, CLI `--version`, MCP handshake (23 tools); candidate passes all of those plus Flow Sheets and Flow Home v0 (`smoke-2701.json`, `smoke-candidate-2801.json`).
- Gate: full `npm run gate` passed through the FIFO queue on the final commit before finish (see final report).

**Housekeeping before any release:** the main checkout also has a stale ignored `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` (pre-cleanup, old changelog, SHA `377831cb…8935`). Delete it before cutting the release so the version picker can choose `2026.12.2801`; otherwise `release.mjs` will move to `2026.12.2802`.

## Options

### A. Publish a new version (recommended at the R1 gate, or now if immediate removal is wanted)

Publish **v2026.12.2801** — or the release-date calendar version if published on a later date — to VS Code Marketplace + Open VSX + GitHub Release + gh-pages downloads. Ships the fixed packaged changelog, fixed walkthrough, Flow Sheets, 235 P0, Flow Home v0 and the UTF-8 release-build fix together. Fixes every surface (Marketplace/Open VSX changelog tabs, both GitHub/gh-pages downloads), rotates the binary hash.
Roadmap note: R1 launch gate publishes by **2026-01-09** (LinkedIn Jan 12–14), so A can wait for R1 unless the stale changelog must be gone immediately; in that case A now.
Execute only after the exact version is approved: build/cut via the release flow on the approved commit, verify both listings and downloads.

### B. Replace downloads only with a rebuilt same-version binary

Replace only the GitHub Release asset and gh-pages VSIX copies (and optionally the local retained copy) with a rebuilt **2026.12.2701** binary from the tag plus the changelog fix. Fixes downloads; **Marketplace and Open VSX changelog tabs stay stale**; the same version gets a new hash; requires rewriting the tag-era artifact and is not recommended.

### C. Wait for R1 publish

Do nothing now; stale packaged changelog stays in Marketplace/Open VSX and both downloads until the R1 release. Candidate and audit stay ready for later use.

## Recommendation

**A at the R1 gate**, unless Kamran wants the stale changelog gone immediately, in which case **A now** with `2026.12.2801` (and delete the stale local 2801 candidate first). Reply with the chosen option and exact version; nothing will be published or replaced before then.
