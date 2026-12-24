---
id: "0003"
title: "Knowledge graph and search"
status: active
date: "2026-06-23"
amendedBy: ["0023"]
---

# ADR 0003 — Knowledge graph and search

## Rule

Persist the knowledge graph as plain JSON and run its in-process working representation on sql.js; never add a native-addon database (`better-sqlite3`, LevelDB, LMDB) or a native SQLite addon.

- **Files and paths.** `graph.json` holds structure, links, tags, properties, pre-computed wikilinks, backlinks, broken links and orphans; `search.json` holds FlexSearch bodies. Both live under `<getGlobalStorageRoot()>/<workspace-name>/`, with default root `<flow home>/storage` (`getFlowHomeDir()`). A `.workspace` marker records the owning path; a second workspace with the same folder name gets `<workspace-name>-<hash>` instead. Resolve these files only through `resolveGraphJsonPath` / `resolveSearchJsonPath` in `src/core/graph/storagePaths.ts`.
- **Schema versioning.** Changing the persisted shape requires bumping `GRAPH_SCHEMA_VERSION` in `src/core/graph/graphJsonCodec.ts`, which forces a full re-index; changing link normalisation or ranking semantics also requires a bump. Queries go through `src/core/graph/index.ts`; `GraphDatabase` is not used directly outside `src/features/flow/`.
- **sql.js engine.** `GraphDatabase` (`src/core/graph/database.ts`) holds the graph in an in-memory sql.js database with relational tables `documents`, `links`, `tags`, `properties` and `chunks`, and real foreign keys. `links.source_id` references `documents(id)` with `ON DELETE CASCADE`; `links.resolved_id` references it with `ON DELETE SET NULL`. Delete a document with `DELETE FROM documents WHERE id = ?`; never hand-null other documents' resolved links. `resolveLinks()` retries every `resolved_id IS NULL` row.
- **Serialisation and JS state.** `computeGraphJson()` / `computeSearchJson()` rebuild the on-disk `graph.json` / `search.json` shape read by `src/core/graph/load.ts`, the editor and the CLI cache. FlexSearch bodies and the `assets` map stay as in-memory JS structures.
- **sql.js loading.** Load sql.js via `src/core/graph/sqlEngine.ts`, importing the Node build from the `sql.js/dist/sql-wasm.js` subpath; `scripts/build-extension.js` copies `sql-wasm.wasm` next to the bundle. The explicit subpath import avoids `jest-environment-jsdom`'s `"browser"` resolver condition selecting sql.js's browser build; `TextEncoder`/`TextDecoder` are polyfilled in `src/__tests__/setup.ts`. The `sql.js` and `@types/sql.js` dependencies and copied `.wasm` binary must stay in the build.
- **Query core boundary.** Everything that reads the persisted graph (`graph.json` and `search.json`) lives in `src/core/graph/` and imports no `vscode`, not even type-only. The MCP server, Language Model tools and host all consume it; a new graph query goes here, never in one consumer. `src/core/graph/` may import only itself, `src/shared/` and packages. The MCP server keeps only process concerns in `db-client.ts` (environment lookup, `ValidationError`, workspace inference, `fs.watch` and LRU cache). <!-- lint-docs-ignore -->
- **Query core modules.** `types.ts` defines `GraphSnapshot`, `GraphDocument`, `GraphOutgoingLink`, `SearchSnapshot` and `SearchBodies`; `storagePaths.ts` holds the storage root, JSON path resolvers and cache helpers; `resolveDoc.ts` defines `resolveDoc`, `normalizeDocParam` and `isAbsoluteOsPath`; `load.ts` defines `readGraphSnapshot`, `readSearchBodies` and the mtime-revalidated `createSnapshotCache` read by LM tools; `searchIndex.ts`, `tags.ts` and `queries/` cover search, tag folding and every MCP/LM query. A new query gets a test in `src/__tests__/core/graph/queries.test.ts` and is exposed by both the MCP server and LM tools. The host writer `GraphDatabase` produces the format, and its `GraphJson` aliases `GraphSnapshot`.
- **Shared semantics.** Implement each question once and call it from every consumer:
  - Doc/wikilink resolution: exact path or folder-qualified suffix, then filename, then title, case-insensitive. Several matches are `ambiguous`; with a linking file the nearest wins (same folder, fewest segments, alphabetical). Markdown links with an extension resolve to the exact file only. Wikilink targets keep their folder path when indexed so path-qualified links can disambiguate. Implementation: `src/shared/noteResolution.ts`.
  - Broken links: `missing-file`, `missing-heading`, `unresolved-wikilink`; ambiguous wikilinks are warnings. Linked non-Markdown files are watched. Implementation: `src/core/graph/linkHealth.ts` (graph.json `brokenLinks`, `ambiguousLinks`).
  - Search: FlexSearch ranked word-prefix, falling back to a substring match of every term in title or body. Implementation: `src/core/graph/searchIndex.ts` `search()`.
  - Tags: case-insensitive; counted in documents; shown in the most common spelling; source (inline/frontmatter) persisted in `GraphDocument.tagSources`. Implementation: `src/core/graph/tags.ts`.
  - Link Guardian ignore list: applied inside `computeLinkHealth` by source file so every consumer gets the same filtered report; also written into the snapshot as `linkGuardianIgnore` so MCP `flow_fix_broken_link` honours it.
- **Local semantic search.** Runs on the user's machine only, is off by default (`indexer.semantic.enabled`), and has one implementation shared by the extension host and MCP server.
  - Runtime: exact `onnxruntime-web` 1.31.1, its Node build `dist/ort.node.min.js` reached through an esbuild `alias` in every bundle that embeds it (worker, MCP server, embedder test). WASM only; no native addon, no transformers.js. `ort-wasm-simd-threaded.{wasm,mjs}` ship in the `.vsix` under `dist/vendor/ort/`, version-locked to the JS glue, with `wasmPaths` a `file://` URL.
  - Model: `Xenova/all-MiniLM-L6-v2` q8, 384 dimensions, 256 tokens. Not in the `.vsix`; downloaded once from Hugging Face through the shared HTTP client, checked against SHA-256 hashes pinned in `src/shared/semanticModel.ts` (a test keeps them equal to `flow-assets/models/manifest.json`), and stored under `<Flow home>/models/<id>/<revision>/`.
  - Tokenizer: `src/core/graph/semanticTokenizer.ts`, a BERT uncased WordPiece port checked against transformers.js ids in `src/__tests__/fixtures/semanticModelFixtures.json`.
  - Execution: indexing runs `dist/semantic-worker.js` in a `worker_threads` Worker with `min(4, max(1, floor(cores / 2)))` WASM threads, ended 60 s after the last job. Queries use the same worker for the LM tool and one thread inside the MCP server.
  - Storage: `<Flow home>/storage/<workspace>/semantic/` holds `manifest.json`, `chunks.jsonl` and `vectors.bin` (float32 LE). The host is the only writer: temp files, rename the data files, then write the manifest with `generation + 1`. Readers reload when `generation` changes and ignore an index built with another model, revision, dimension count or chunker version.
  - Freshness: re-embed only Markdown files whose sha256 differs from the graph's (`graph:reindexed`, debounced 5 s).
- **Full-text search and headings.** `flow.indexer.fullTextSearch` defaults to `false`. Off: no text is stored, `search.json` is neither loaded nor written, and an existing file is deleted on the next save as a regenerable cache. Turning it on starts a background reindex; turning it off drops the text and deletes the file.
  - Store only `.md`, `.markdown`, `.csv` and `.txt`, at most 1 MB per file, skipping any file with a NUL byte. `.html`, `.drawio.svg`, `.bpmn` and `.ofk` are read for links but never stored as text.
  - Never read binary types: `.xlsx` and any other binary type become a name-only node (title = file name, hash = size + mtime).
  - A `headings (doc_id, level, text, slug, line)` table is filled by the indexer and `graph.json` gains optional `documents[path].headings`. `[[note#section]]` suggestions, `#section` labels in `flow_get_doc` and link lists, and Link health anchor checks and fixes read it, so they work with full-text search off. An old `graph.json` without headings falls back to reading the file from disk until the next index.
  - `graph.json` stays compatible (new optional field). `search.json` is version 4, written without indentation; on load, bodies of non-searchable types are dropped. Readers (`src/core/graph/load.ts`, MCP `db-client.ts`) accept versions 3 and 4. <!-- lint-docs-ignore -->
  - Every feature that needs text returns or shows `FULL_TEXT_SEARCH_OFF_MESSAGE` from `src/shared/fullTextSearch.ts`: "Full-text search is off. Turn on Settings → Index → Full-text search to search inside files." The "Search across files" command adds an Open Settings action; `flow_search_docs` returns `total: 0` with a `note`; `flow_semantic_search` returns vector hits only, with snippets read from disk, and a `note`. Tool descriptions carry `FULL_TEXT_SEARCH_TOOL_NOTE`.
  - Agents load bodies lazily: the MCP server and LM tools load bodies only for `flow_search_docs`, `flow_semantic_search` and `flow_get_doc` when headings are missing. Other tools read `graph.json` only.
- **Background graph load.** Opening a document never waits for the knowledge graph or search index.
  - One load per folder: `flowState` holds `Map<workspacePath, Promise<GraphDatabase>>`; `initialize` and `openWikilinkFolder` both await the same promise, registered before the first `await`.
  - Graph first: `GraphDatabase.open()` reads `graph.json` with `fs.promises`, imports it and resolves; `graphReady(workspacePath)` and the `flow:graph-ready` event fire then. Search text, only when full-text search is on, loads afterwards and FlexSearch is built in batches of 50 documents with `setImmediate` between batches. `search()` before the text is ready returns `[]` with `indexing: true`.
  - The webview shows "Loading…" until the first content message arrives; never a blank page.
  - While the graph loads, wikilinks render neutral (not red). On `graph-ready`, open editors receive the note index and refresh titles and broken-link colours. A wikilink click waits up to 3 s for the graph, then resolves `**/<name>.md` with `vscode.workspace.findFiles`, and only then reports "Note not found".
  - Rename, move and delete guards await `graphReady` before running.
  - The wikilink-only scan makes one `checkPathsGitIgnored` call per batch, uses the same mtime pre-check as `fullIndex`, yields between files and never reads binary types.

## Enforcement

- `npm run lint:arch` rules `core-graph-boundary` (query-core import boundary) and `mcp-host-import` (MCP server must not import host feature modules; baseline is empty).
- Jest: `src/__tests__/features/flow/database.test.ts` and sibling `database.*.test.ts` files cover sql.js graph behaviour; graph query tests live in `src/__tests__/core/graph/queries.test.ts`.
- Semantic index Jest: tokenizer and embedder against the fixture (cosine ≥ 0.9999), store, chunker, queries, model download (injected HTTP), service (fake embedder), Settings section and handler, tool parity and the built MCP server. `scripts/lib/bundleBudgets.js` budgets `semantic-worker.js` and `mcp-server/index.js`; `scripts/verify-build.js` checks the worker and the wasm exist. <!-- lint-docs-ignore -->
- Full-text Jest: setting off writes no FTS rows and no `search.json` and deletes a stale one; on stores text for the four types only; `.xlsx` is never read; a v3 file with xlsx bodies is pruned on load; headings work with no `search.json`; each "off" surface returns the shared wording (`fullTextSearchOff.test.ts`); `flow_list_docs` does not load bodies.
- Background-load Jest: concurrent `initialize` and `initializeForWikilinks` call `GraphDatabase.open` once; `open()` resolves after `graph.json` with no `readFileSync`; `rebuild` yields; guards and the wikilink click wait for readiness. e2e `37-large-repo-open.spec.ts` checks that a generated large workspace renders within 8 s.

## Why

Plain JSON is readable by any agent or tool without a driver, keeps cold starts fast and stays local, while pre-computed links remove the need for a graph library; sql.js supplies real foreign keys without native ABI risk. One query core keeps the editor, status bar, Link Guardian and AI tools from disagreeing on link resolution, broken links, search and tags. Semantic search stays local and WASM-only so it runs unchanged in VS Code and plain Node without per-platform binaries; flat files are enough for typical folders and let the MCP server read them without a database. Loading the graph in slices lets notes open immediately while wikilinks wait for completion. Full-text search is opt-in because storing every body at startup is expensive, and headings belong in the graph so they work without it.

## Consequences

- Every save rewrites the full JSON, so very large workspaces are bounded by write cost; external readers (`src/core/graph/load.ts`, the CLI) depend on the JSON shape.
- Resolution and link health are recomputed on every index change and graph write; both are linear in the number of links. The MCP server builds a FlexSearch index lazily per cached workspace; memory scales with corpus size.
- The `.vsix` carries the sql.js WASM and the semantic runtime WASM even for users who never enable semantic search. q8 activations are quantised per batch, so the same text embedded alone and in a batch of 16 agrees to cosine 0.99, not 1; ranking is unaffected in practice.
- Brute-force semantic search is linear in chunks; past about 100,000 chunks per folder an approximate index would be needed. The Windows `file://` WASM path is the known risk.
- For a few seconds after startup, a wikilink's title and broken state can be stale; the refresh on `graph-ready` fixes it. The graph load still runs on the extension-host thread in short slices; a worker thread would remove the remaining stalls.
- Keyword search inside notes is unavailable until full-text search is turned on; words inside `.xlsx` cells are not searchable. The `[[` picker lists Markdown notes only; typed `[[file.ext]]` still resolves any indexed file.

## Alternatives rejected

- `better-sqlite3` or other native stores: ABI breakage on VS Code updates.
- Remote database: needs network, breaks offline use and data ownership.
- In-memory only: slow re-index on every restart.
- Manual invalidation at every call site: the stale-link bug class foreign keys remove.
- A reverse index of incoming links on the Maps: re-implements a foreign key and leaves tags, properties and chunks exposed to orphaning.
- Per-consumer graph queries or querying from the MCP folder: consumers disagreed on link resolution, broken links, search and tags.
- `onnxruntime-node`: native binaries per platform, not shippable with `--no-dependencies`.
- transformers.js for tokenizer and pipeline: bundle weight and the native-backend `require`.
- SQLite or a vector database for semantic vectors: a native addon or a second storage engine for what three files do.
- A worker for the whole database: sql.js and FlexSearch state would have to cross the thread boundary for every query.
- Blocking the editor behind a spinner until the graph is ready: the original bug, only prettier.
- Keep full-text search on and cap file sizes: still reads and stores every body at startup.
- Store full text in SQLite instead of JSON: a bigger migration; the problem was what was stored, not the container.
