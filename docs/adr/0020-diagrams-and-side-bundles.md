---
id: "0020"
title: "Diagrams and side bundles"
status: active
date: "2026-11-14"
---

# ADR 0020 — Diagrams and side bundles

## Rule

Agent tools check Mermaid charts with Mermaid's own parser, and OpenFlowKit (OFK) text diagrams are laid out, checked, converted and rendered in Node through lazily loaded side bundles shared by the extension host and MCP server. The editor webview keeps its own Mermaid rendering; OFK text diagrams ask the host by message and receive SVG.

- **Mermaid parser bundle.** `scripts/build-mcp-server.js` builds `src/core/graph/mermaidParseEntry.ts` into `dist/mcp-server/mermaid-parse.js` (minified, own byte budget in `scripts/lib/bundleBudgets.js`). It exports `parse(source)` → `{ diagramType }` and rejects with Mermaid's error. <!-- lint-docs-ignore -->
- **No DOM for Mermaid.** The build aliases `dompurify` to `src/core/graph/mermaidPurifyStub.ts`; without a DOM DOMPurify exports an object without `addHook`, and Mermaid's text sanitising throws while parsing some diagrams. Parsing renders nothing, so an identity `sanitize` is safe here. The stub exists only inside this bundle.
- **Mermaid loading and scope.** `loadMermaidParser(bundleDir)` (`src/core/graph/diagrams.ts`) loads the file with Node's own `require` (`createRequire`) on the first chart check, so neither esbuild nor Jest pulls Mermaid into anything else. The MCP server passes its own folder; LM tools pass `<extension>/dist/mcp-server`. Without the file, Mermaid checks say "not available in this build" and everything else still answers. Checks are syntax only: a chart that parses can still fail while drawing (for example, a gantt task with an invalid duration), and tool descriptions say so.
- **OFK engine bundle.** `scripts/build-mcp-server.js` builds `src/core/graph/ofkEngineEntry.ts` into `dist/mcp-server/ofk-engine.js` (CJS, minified, own byte budget in `scripts/lib/bundleBudgets.js`). It re-exports exactly `check`, `checkForValidation`, `stableForPicture` (`dist/cliCommands.js`), `lintDsl`, `grammarSection` (`dist/lib/agent.js`), `exportSvg` (`dist/lib/svgBeside.js`), `setDataReader` and `loadGrammar` (`dist/lib/fileCapabilities.js`) from `@openflowkit/openflowkit-mcp`, and nothing deeper. The package is ESM; the build replaces `import.meta.url` with the bundle's own file URL. <!-- lint-docs-ignore -->
- **OFK data and loading.** The package's `data/` (grammar, icon manifest and icon art) is copied to `dist/mcp-server/ofk-data/`; `loadOfkEngine` calls `setDataReader` with a reader of that folder before the first call. `loadOfkEngine(bundleDir)` (`src/core/graph/ofkEngine.ts`) loads the bundle with `createRequire` on first use, as `loadMermaidParser` does. It types the engine (`OfkRenderResult`, `OfkProblem`, `OfkConversion`), caches renders in an LRU of 64 keyed by source, view and theme, and answers `unavailable` when the file is missing. The MCP server passes its own folder; the host passes `<extension>/dist/mcp-server`.
- **Pinned OFK package.** `@openflowkit/openflowkit-mcp` is an exact-version devDependency (0.3.0). Its in-process API is internal to the package, so `ofkPackage.d.ts` is the typed surface, `src/__tests__/core/graph/ofkEngine.test.ts` is the contract test, and `scripts/update-dependencies.js` caps it at the minor.
- **PNG text and offline rendering.** `@resvg/resvg-wasm` drops every label without fonts; Inter Regular and SemiBold (OFL-1.1, `assets/fonts/`) are copied to `dist/fonts/` and passed as `fontBuffers`. Rendering, checking and conversion make no network call.
- **OpenFlowKit canvas source.** `scripts/build-ofk-canvas.js` builds a pinned upstream checkout (`scripts/ofk-canvas/ofk-canvas.lock.json`, `OPENFLOWKIT_SRC`) into `dist/ofk-canvas/`. No upstream source is copied into the repo. A missing checkout skips the build with one line, and the feature reports "not available in this build".
- **Canvas airgap.** Egress modules are aliased or wrapped to no-ops at build time and their UI is hidden; the webview CSP is `default-src 'none'` with `connect-src` limited to the webview source and `data:`. A Playwright spec asserts zero outside requests and zero CSP violations. The canvas uses `pixi.js/unsafe-eval`, so `script-src` needs only `wasm-unsafe-eval`.
- **Canvas editor.** The upstream repository is replaced by a host-backed in-memory one; the `.openflow.json` file holds the full scene document. A custom editor tab for `*.openflow.json` uses a document model like `DrawingDocument`.
- **Canvas agents and fence.** A second MCP server, `openflowkit`, is bundled from the installed `@openflowkit/openflowkit-mcp` with hosted-app URLs patched out (each patch must match once or the build fails). The extension host relays the bridge's HTTP calls to the canvas over `postMessage` because the webview origin is refused and loopback breaks in Remote. `ofkToolSet` selects `core` or `all`. **Edit on canvas** opens a scratch scene document; **Apply to note** serialises it back with a confirm showing the diff and what text cannot hold.

## Enforcement

- `src/__tests__/mcp-server/mermaidParse.test.ts` builds the bundle and parses Mermaid's supported diagram types plus broken and unknown charts through `loadMermaidParser`; `src/__tests__/mcp-server/diagramTools.test.ts` drives the built server, including a large-corpus timing check. `scripts/verify-build.js` requires the file in release builds and checks its budget. <!-- lint-docs-ignore -->
- `src/__tests__/core/graph/ofkEngine.test.ts` builds the bundle and renders a flowchart, an AWS-icon architecture and a two-view C4, checks problems (line, code, hint), Mermaid conversion, the grammar and the missing-bundle result; it stubs `fetch`, `http` and `https` to throw. `scripts/verify-build.js` requires the bundle, `ofk-data/` and the fonts in release builds and checks both budgets.
- The editor webview keeps its own Mermaid (`dist/mermaid.min.js`); `src/__tests__/architecture/mermaidSingleInstance.test.ts` keeps a single instance, and this bundle never reaches the webview.
- A Playwright spec asserts zero outside requests and zero CSP violations for the OpenFlowKit canvas. The canvas build fails unless each hosted-app URL patch matches once.
- The OpenFlowKit canvas bundle stays under its own byte budget.

## Why

Mermaid for Node is large relative to the main bundles and most tool calls never touch a chart, so one lazily loaded side file serves both processes without slowing start-up; a runtime DOM is unnecessary because parsing renders nothing. The OFK engine reads icon art from disk and is Node ESM with `elkjs`, so one Node renderer serves cards, exports and agent tools instead of adding the engine and icon data to the webview; resvg needs real font buffers for PNG labels. Text `ofk` loses drags, new shapes and nodes outside the frame, so drawing needs the real OpenFlowKit canvas, but Flow must run airgapped and the upstream app assumes a browser with IndexedDB while shipping AI, sharing, usage beacons and GitHub import. Building the canvas from a pinned checkout, wrapping egress modules and enforcing a strict CSP keeps that canvas local and reproducible.

## Consequences

- Mermaid upgrades change the parser bundle too; its tests run the real library, so a breaking change shows up there. The `.vsix` adds the lazy side bundles and fonts.
- An OFK package upgrade can change the internal API; the contract test shows it. The `.vsix` also adds `ofk-data/` and fonts.
- Dependencies: `elkjs` 0.11 is EPL-2.0 (the repo already ships elkjs); `zod` and `@modelcontextprotocol/sdk` are MIT; `@openflowkit/openflowkit-mcp` is MIT; Inter is OFL-1.1 and `dist/fonts/OFL.txt` ships the licence text.
- A build needs the upstream checkout to include the canvas; the `.vsix` carries the canvas under its own budget.
- `map.worker` still contains GitHub fetch code that nothing reaches; the CSP is the final wall.
- Upgrading upstream means bumping the lock and re-running the Playwright airgap spec.

## Alternatives rejected

- jsdom as a Mermaid runtime dependency: a large new dependency for what a small identity stub does.
- `@mermaid-js/parser`: covers only the Langium diagrams, not flowchart or sequence.
- The `mmdc` CLI: needs Chromium on every machine.
- Running the vendored `dist/mermaid.min.js` in Node: its internal DOMPurify copy cannot be replaced from outside.
- Bundling Mermaid into both main bundles: breaks both budgets and slows the server's start.
- The OFK engine in the webview: duplicates it into `webview.js` and breaks its budget.
- The OFK engine bundled into `extension.js` or `index.js`: breaks both budgets and slows start-up.
- A subprocess per OFK render (the package's CLI): latency and `runProcess` overhead.
- Importing deeper OFK internals: no typed surface at all.
- Converting WOFF2 from `@fontsource/inter` at build time: a new dependency, and resvg cannot read WOFF.
