# Changelog and VSIX audit — spec 239

**Status**: Implemented (2026-12-28)
**Date**: 2026-12-28
**Scope**: published v2026.12.2701 and the candidate VSIX built from current `develop` (build-only version `2026.12.2801`; repo `package.json` stays `2026.12.2701`). No publish or release-asset replacement was performed.

## 1. Published copy hashes and sizes

The Marketplace endpoint returns the VSIX with HTTP gzip content encoding; after decoding, it is byte-identical to the other copies.

| Surface | Version | Bytes | SHA-256 | Notes |
| --- | --- | --- | --- | --- |
| Local retained `releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix` | 2026.12.2701 | 37,917,425 | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | Reference copy |
| GitHub Release asset `v2026.12.2701` | 2026.12.2701 | 37,917,425 | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | API digest `sha256:fd9cc010…bf68` matches |
| gh-pages `downloads/latest.vsix` | 2026.12.2701 | 37,917,425 | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | git blob `121cc6ed…`; commit `702e562` |
| gh-pages `downloads/gpt-ai-markdown-editor-2026.12.2701.vsix` | 2026.12.2701 | 37,917,425 | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | Same blob as latest |
| Open VSX `kamransethi.gpt-ai-markdown-editor` 2026.12.2701 | 2026.12.2701 | 37,917,425 | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | Registry timestamp `2026-12-27T19:24:33.410844Z` |
| VS Code Marketplace `kamransethi.gpt-ai-markdown-editor` 2026.12.2701 | 2026.12.2701 | 37,917,425 (decoded; 37,712,962 gzip body) | `fd9cc010595ddd822a280212031a2dc525d79b06382ee89dd84c5e16641cbf68` | gzip transport only; decoded zip byte-identical |

All six copies are the same binary. None was modified.

## 2. Changelog surface audit

Guard patterns: the split billing-term and employer-name patterns in `src/__tests__/architecture/copyGuards.test.ts` (terms not repeated here).

| Surface | Current state | Guard result | Action |
| --- | --- | --- | --- |
| Repo `CHANGELOG.md` at `develop` (before this change) | Clean 2026.12.2701 section; Unreleased had Flow Sheets + 235 P0 only | 0 hits | Completed Unreleased (Flow Home v0, 235 P0 plain-English, walkthrough) |
| Packaged `extension/changelog.md` in published v2026.12.2701 | Old 2026.12.2701 wording still names the removed billing example | **1 banned billing term** | Fixed by candidate; published binary unchanged without approval <!-- lint-docs-ignore --> |
| Open VSX changelog endpoint (`/file/changelog.md`, v2026.12.2701) | Same 9,143-byte stale text | **1 banned billing term** | Stale until a new version is published |
| GitHub Release `v2026.12.2701` asset | Same binary as row above | **1 banned billing term** | Stale until replaced by approved version or asset option |
| gh-pages `downloads/latest.vsix` + versioned copy | Same binary as row above | **1 banned billing term** | Stale until docs deploy of approved release |
| GitHub Release notes body `v2026.12.2701` | Edited after spec 236; 2026.12.2701 body starts with added CLI/MCP items | 0 hits | Already clean; no change |
| Candidate VSIX `extension/changelog.md` (`2026.12.2801`) | Fixed: Flow Sheets, Flow Home v0, 235 P0 plain-English, walkthrough; old 2026.12.2701 wording replaced | 0 hits | Candidate verified; ships only after approval <!-- lint-docs-ignore --> |

Also noticed: local ignored `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` in the main checkout (built 2026-12-28T13:29:40Z, SHA-256 `377831cbe6a5a5ef0333e88aa3715de9f83e6a9f3ca5e1b6b829f9654c7c8935`, 38,254,354 bytes) is a pre-cleanup stale candidate: it still contains the old 2026.12.2701 wording and lacks the 235 P0 changelog entry. It is not published; it is reported, not deleted.

## 3. Published v2026.12.2701 contents

- Total entries: **1,004**; uncompressed **119,524,717 bytes**; compressed entries **37,692,679 bytes**; VSIX file 37,917,425 bytes.
- Categories (entries / uncompressed bytes):
  - `dist/` (excluding node_modules): 787 / 113,949,956
  - `dist/node_modules/`: 201 / 5,217,752
  - `media/` (3 icons): 3 / 820
  - `media/walkthrough/` (4 markdown): 4 / 1,783
  - root/other (`package.json`, `package.nls.json`, icon, manifests, readme/changelog/licence): 9 / 354,406
- Largest 20 entries (uncompressed bytes):
  1. `dist/vendor/ort/ort-wasm-simd-threaded.wasm` — 14,848,852
  2. `dist/drawing-panel.js` — 9,456,484
  3. `dist/mermaid.min.js` — 5,494,801
  4. `dist/side-bundles/mermaid-parse.js` — 5,273,749
  5. `dist/webview.js` — 4,609,612
  6. `dist/icons/ph.json` — 4,467,498
  7. `dist/office-panel.js` — 3,727,418
  8. `dist/extension.js` — 3,045,816
  9. `dist/side-bundles/ofk-data/icon-art/aws.json` — 2,624,841
  10. `dist/side-bundles/ofk-engine.js` — 2,552,651
  11. `dist/ironcalc_xlsx_bg.wasm` — 2,546,925
  12. `dist/ofk-canvas/assets/index-nWkAWNM5.js` — 2,499,370
  13. `dist/resvg.wasm` — 2,478,606
  14. `dist/ooxml/docx_parser_bg.wasm` — 2,398,720
  15. `dist/side-bundles/ofk-data/icon-art/cncf.json` — 2,388,514
  16. `dist/ironcalc_bg.wasm` — 2,090,515
  17. `dist/ooxml/pptx_parser_bg.wasm` — 2,060,648
  18. `dist/node_modules/@excalidraw/excalidraw/dist/prod/chunk-EIO257PC.js` — 1,824,966
  19. `dist/form-panel.js` — 1,778,638
  20. `dist/ofk-canvas/assets/aws-Bl5BqAYK.js` — 1,778,282

## 4. Manifest and runtime references (published and candidate)

- `extension.vsixmanifest`: Identity `kamransethi.gpt-ai-markdown-editor`; assets `extension/package.json`, `extension/readme.md`, `extension/changelog.md`, `extension/LICENSE.md`, `extension/icon.png` — all exist (vsce lowercases the root docs; manifest references the lowercase names). <!-- lint-docs-ignore -->
- `package.json`: `main` `dist/extension.js`, `icon` `icon.png`, `package.nls.json`, view container icon `media/flow-activity.svg`, four `contributes.walkthroughs[].media.markdown` files — all exist. All path-like contributions are `filenamePattern` globs, not file paths.
- Webview/panel asset references checked in `dist/extension.js`/panel HTML: `webview.js`, `webview.css`, `mermaid.min.js`, `emoji-data.json`, `icons/`, `ironcalc_bg.wasm`, `sheet-panel.js`/`sheet-panel.css` (candidate), `spreadsheet-panel.*`, `graph.*`, `home-panel.*`, `settings.*`, `skills-panel.*`, `office-panel.*`, `pdf-panel.*`, `ooxml/*.wasm`, `side-bundles/*`, `skills/*`, `plugins/*`, `cli/flow.cjs` + `cli/sql-wasm.wasm` — all exist in the VSIX. <!-- lint-docs-ignore -->
- `.vscodeignore` excluded-but-referenced checks:
  - `media/emoji-data.json` excluded, but build copies it to `dist/emoji-data.json` (439,662 bytes) and `MarkdownEditorProvider` points the webview at `dist/emoji-data.json` → present.
  - `flow-assets/**` excluded: semantic search model is downloaded on demand from Hugging Face and SHA-256 verified into the Flow home cache (`src/services/semanticModel.ts`); a dev checkout uses the local copy. Not missing; requires network on first semantic search use.
  - `assets/**` excluded: build copies `assets/fonts/Inter-Regular.ttf`, `Inter-SemiBold.ttf`, `OFL.txt` to `dist/fonts/` → present.
  - `skills/**`, `plugins/**`, `samples/**` excluded: skills and plugins are copied to `dist/skills/` and `dist/plugins/`; the feature tour is downloaded from `kamransethi/flow-feature-tour` at runtime; no bundled sample is read from the extension root.
  - `media/readme/**` excluded: README relative images are rewritten to absolute `raw.githubusercontent.com/kamransethi/Flow/develop` URLs at package time; not runtime assets.
  - `**/*.map`, `**/*.ts`, `**/*.tsx`, `**/*.test.*`, `**/*.spec.*` excluded: release build ships no maps (verified absent from 2701 list).

## 5. Runtime dependencies and platform support

- Root `node_modules/` is excluded; `dist/node_modules/` ships `@excalidraw/excalidraw`, `@excalidraw/laser-pointer`, `@excalidraw/markdown-to-text`, `@excalidraw/random-username` (201 files, 5,217,752 bytes) for host-side Excalidraw SVG export.
- `dist/extension.js`, `dist/semantic-worker.js`, `dist/cli/flow.cjs` external requires are Node built-ins plus `vscode` (host-provided) and `sharp` (see residual below). No other external package is required from disk; the remaining dependencies are bundled into `dist/` chunks.
- Native/platform pieces: no `.node` binaries ship (`extensions: []` in analyzer). IronCalc `@ironcalc/wasm-xlsx` was replaced by the platform-independent `dist/ironcalc_xlsx_bg.wasm`; no `@ironcalc` native addon ships. **Platform support statement**: the single VSIX is platform-independent for VS Code on Windows, macOS and Linux (x64/arm64 and other VS Code targets) because it contains no native `.node` or OS-specific binaries; all native-equivalent work uses WASM (IronCalc, resvg, sql.js, onnxruntime-web, ooxml, pdfjs decoders).
- WASM/worker assets:
  - IronCalc: `dist/ironcalc_bg.wasm` (2,090,515) for spreadsheet/Sheets webviews; `dist/ironcalc_xlsx_bg.wasm` (2,546,925) for host xlsx.
  - resvg: `dist/resvg.wasm` (2,478,606) next to `extension.js`; Inter fonts in `dist/fonts/`.
  - sql.js: `dist/sql-wasm.wasm` (685,235) and `dist/cli/sql-wasm.wasm` (685,235) for the extension host and bundled CLI.
  - onnxruntime-web: `dist/semantic-worker.js` (58,782) + `dist/vendor/ort/ort-wasm-simd-threaded.{wasm,mjs}` (14,848,852 wasm).
  - pdfjs: `dist/pdfjs/pdf.worker.min.mjs` (1,271,915), `cmaps/`, `standard_fonts/`, `wasm/` (jbig2/openjpeg + licences).
  - ooxml: `dist/ooxml/docx_parser_bg.wasm` (2,398,720), `pptx_parser_bg.wasm` (2,060,648) + LICENSE/NOTICES.
- Fonts/dictionary/emoji:
  - Spell dictionary `dist/index.aff` (3,086) + `dist/index.dic` (551,260).
  - `dist/emoji-data.json` (439,662) present; excluded `media/emoji-data.json` is its duplicate.
  - Fonts: `dist/fonts/*`, `dist/excalidraw-assets/fonts/**`, `dist/pdfjs/standard_fonts/**`, `dist/ofk-canvas/fonts/**`, hashed UI/bpmn/dmn woff2/svg glyphs — present.
- Diagram engines: Mermaid UMD `dist/mermaid.min.js` (5,494,801; candidate loads it on demand for notes with Mermaid fences per 235 P0), parser side-bundle `dist/side-bundles/mermaid-parse.js` (5,273,749), OFK engine `ofk-engine.js` (2,552,651) + `ofk-data/grammar.md` (62,537) + `icons.json` (729,549) + `icon-art/*`, OFK canvas `dist/ofk-canvas/**`, Excalidraw webview/export assets, BPMN/DMN/form modelers (`bpmn-panel.*`, `dmn-panel.*`, `form-panel.*`, fonts), D2/Graphviz CLI panels (`cli-diagram-panel.*`; external CLIs remain user-installed). <!-- lint-docs-ignore -->

## 6. Markdown files in the VSIX — exact inventory and verdict

Both v2026.12.2701 and the candidate ship the same 15 `.md` entries (walkthrough text differs):

| Entry | Needed? | Why / what breaks if missing |
| --- | --- | --- |
| `readme.md` | Yes (distribution) | vsce-lowercased `README.md`; Marketplace/Open VSX details and VS Code extension page; missing breaks listing details |
| `changelog.md` | Yes (distribution) | vsce-lowercased `CHANGELOG.md`, manifest `Content.Changelog`; changelog tab/listing |
| `LICENSE.md` | Yes (legal) | AGPL licence, manifest `License` |
| `THIRD_PARTY_LICENSES.md` | Yes (legal) | Third-party attributions for bundled packages/upstream MIT notice |
| `media/walkthrough/openFile.md`, `toolbar.md`, `graph.md`, `ai.md` | Yes (runtime) | Referenced by `contributes.walkthroughs[].media.markdown`; Get Started steps show blank media without them. v2026.12.2701 carries the old terse text; candidate carries the rewritten spec 238 text |
| `dist/skills/flow-markdown/SKILL.md` | Yes (runtime) | Read by `services/bundledSkills` for "Add agent skill to repository"; bundled skill feature breaks |
| `dist/skills/flow-presentation/SKILL.md` + `references/design-system.md`, `patterns.md`, `storylines.md` | Yes (runtime) | The second bundled skill and its extra files copied into a repository; missing breaks presentation-skill install |
| `dist/side-bundles/ofk-data/grammar.md` | Yes (runtime) | OFK grammar served through the engine data reader (`loadGrammar`, LM/MCP `get_syntax`); missing degrades OFK syntax/conversion tools |
| `dist/ooxml/THIRD_PARTY_NOTICES.md` | Yes (legal) | Attribution shipped with `@silurus/ooxml` WASM parsers; not read at runtime, but required attribution |

Answer to "which .md are needed / can be dropped": all 15 ship for a reason. None is safe to drop: the 4 walkthrough docs, 5 bundled-skill docs and OFK grammar are runtime-read; README/CHANGELOG are distribution metadata read by vsce/registries; LICENSE/THIRD_PARTY_LICENSES/ooxml notices are legal attribution. There are no hidden template/sample/help `.md` reads from the extension directory (feature tour downloads from GitHub; templates are user-supplied; docs/specs/harness are excluded).

## 7. Candidate VSIX (2026.12.2801)

Built with `npm run package` from this worktree (base `develop` `309b683` plus this change's `CHANGELOG.md` and build-script fix) in a clean worktree; repo `package.json` stayed `2026.12.2701` and was restored after packaging. The package is retained in the main checkout at `releases/v2026.12.2801/gpt-ai-markdown-editor-2026.12.2801.vsix` (ignored scratch, not published).

- Version `2026.12.2801`; size **38,226,328 bytes**; SHA-256 **`8f0e841bf3ac8716203228c33cdf3845a29ba08b87075a669ae7f48e0ec69d15`**.
- Entries: **1,005**; uncompressed **120,208,806 bytes**; compressed entries **38,001,452 bytes**.
- Categories (entries / uncompressed bytes): root/other 9 / 356,381; `dist/` 788 / 114,630,886; `dist/node_modules/` 201 / 5,217,752; `media/` 3 / 820; `media/walkthrough/` 4 / 2,967.
- Delta vs v2026.12.2701: adds `dist/sheet-panel.js` (1,111,828) and `dist/sheet-panel.css` (114,418) for Flow Sheets; drops the 40-byte `dist/side-bundles/.build-stamp`; shrinks `extension.js` to 3,031,014 (-56,802) and `webview.js` to 4,612,373 (+2,761), with `home-panel.*` changed by v0; rewrites the four walkthrough `.md` files (1,783 → 2,967 bytes); packaged `changelog.md` fixed with 0 guard hits.
- Largest 20: `dist/vendor/ort/ort-wasm-simd-threaded.wasm` 14,848,852; `dist/drawing-panel.js` 8,924,413; `dist/mermaid.min.js` 5,494,801; `dist/side-bundles/mermaid-parse.js` 5,273,749; `dist/webview.js` 4,612,373; `dist/icons/ph.json` 4,467,498; `dist/office-panel.js` 3,698,994; `dist/extension.js` 3,031,014; `icon-art/aws.json` 2,624,841; `ofk-engine.js` 2,552,651; `ironcalc_xlsx_bg.wasm` 2,546,925; `ofk-canvas/assets/index-nWkAWNM5.js` 2,499,370; `resvg.wasm` 2,478,606; `docx_parser_bg.wasm` 2,398,720; `icon-art/cncf.json` 2,388,514; `ironcalc_bg.wasm` 2,090,515; `pptx_parser_bg.wasm` 2,060,648; Excalidraw `chunk-EIO257PC.js` 1,824,966; `form-panel.js` 1,778,606; `ofk-canvas/assets/aws-Bl5BqAYK.js` 1,778,282. <!-- lint-docs-ignore -->
- Manifest/reference audit identical to v2026.12.2701: all real paths exist (only filename globs `*.md` and `*.openflow.json` are not file paths), all special runtime assets present, external requires are built-ins + `vscode` + optional `sharp`, no `.node` binaries.
- **Release-build gap found and fixed**: the first candidate build failed `verify-build.js`: eager JS (`extension.js` + `webview.js`) was **7,704,792 bytes > 7,700,000** (+4,792) because Flow Home v0 added 11,915 bytes after spec 235 P0. Rather than raise the owner-approved P0 budget, `scripts/build-extension.js` and `scripts/build-webview.js` now set esbuild `charset: 'utf8'` (emit UTF-8 directly instead of ASCII `\uXXXX` escapes; `extension.js` -56,787 B, `webview.js` -4,618 B). Guard test in `src/__tests__/architecture/packaging.test.ts`. The rebuilt candidate passed release `verify-build.js`: **eager JS 7,643,387 bytes <= 7,700,000** (headroom 56,613), every bundle within budget, all critical features/assets present. `package.json` version remains `2026.12.2701`.

## 8. Clean-profile install smoke

Method: opt-in real-VS Code smoke test installed each VSIX through the VS Code CLI into fresh `--extensions-dir` and `--user-data-dir` folders, launched the installed extension (no `extensionDevelopmentPath`), checked the extension-host log for activation failures, opened `sample.md`, rendered its Mermaid fence, opened `report.docx`/`report.pdf` from the Explorer, and ran the installed `dist/cli/flow.cjs --version --json` and `flow mcp` initialize + tools/list handshake. Temp profiles were removed after each run; evidence JSON is committed beside this audit (`smoke-2701.json`, `smoke-candidate-2801.json`).

| Check | v2026.12.2701 (`fd9cc010…bf68`) | Candidate `2026.12.2801` (`8f0e841b…69d15`) |
| --- | --- | --- |
| Fresh-profile install + clean activation log | pass | pass |
| Markdown note opens in Flow editor | pass | pass |
| Mermaid fence renders SVG | pass | pass |
| Office viewer opens `report.docx` (/ 2 pages) | pass | pass |
| PDF viewer opens `report.pdf` (/ 4 pages) | pass | pass |
| Flow Sheets opens | not in 2701 (landed after 2701) | pass |
| Flow Home v0 panel + Share card | not in 2701 | pass |
| `flow --version --json` | pass: `2026.12.2701`, build `381a977` | pass: `2026.12.2801`, build `309b683` |
| MCP `initialize` + `tools/list` | pass: 23 tools | pass: 23 tools |

## 9. Verdict and residuals

- **Changelog**: repo is clean; all four published surfaces carry the old binary with the stale wording until a new version is published or downloads are replaced (owner decision).
- **VSIX completeness**: proper and complete for the features of each build; every runtime-referenced asset exists; no missing manifest path; no native platform binaries, so the single VSIX supports Windows/macOS/Linux VS Code. Both smokes passed in clean profiles; only the candidate includes Flow Sheets, Flow Home v0 and the rewritten walkthrough.
- **Risky / residual notes**:
  - `sharp` is declared in `package.json` and left external by `scripts/build-extension.js` for `@turbodocx/html-to-docx` SVG→PNG conversion, but is not shipped (no native binaries). The library catches its absence and embeds SVG natively in DOCX (Word 2019+/M365); PNG/JPEG/data-URL images are unaffected. Not a missing runtime dependency for supported paths; noted for completeness.
  - `dist/side-bundles/.build-stamp` (40-byte test-helper stamp) shipped in v2026.12.2701; the candidate was packaged without it; harmless residue in the published zip.
  - Semantic search downloads its embedding model on first use (no model in VSIX by design).
  - Stale pre-cleanup local candidate `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` remains in the main checkout; delete before cutting the approved release so the date-version picker can select 2801 again.
  - Published v2026.12.2701 predates Flow Sheets, Flow Home v0, 235 P0 and the rewritten walkthrough; those exist only in the candidate and next approved publish.
