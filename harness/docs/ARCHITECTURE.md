# Architecture — Flow

> **How the system is structured and wired at runtime**: processes, data flows,
> and the module map (which file owns what). For the _contracts and patterns_
> you follow when adding code (messages, logging, activation, registries,
> persistence) see [ABSTRACTIONS.md](ABSTRACTIONS.md).
>
> **Read when:** you need to know where code lives, which process runs it, or
> how a flow (open, save, index, export, build) is wired.

**Sections:**
[Runtime topology](#runtime-topology) ·
[Activation](#activation) ·
[Document lifecycle](#document-lifecycle) ·
[Knowledge graph indexing](#knowledge-graph-indexing) ·
[Export pipeline](#export-pipeline) ·
[AI refinement](#ai-refinement) ·
[Build pipeline](#build-pipeline) ·
[Module map — extension host](#module-map--extension-host) ·
[Module map — webview](#module-map--webview) ·
[Key runtime dependencies](#key-runtime-dependencies) ·
[Security boundaries](#security-boundaries)

Flow is a VS Code **Custom Text Editor** extension. It opens Markdown in a live
TipTap rich-text editor and layers a knowledge graph, document export and
optional built-in AI on top. It always runs
inside VS Code, whose own agent is the primary AI; Flow gives
that agent tools (LM tools) rather than a chat of its own.

## Runtime topology

Two processes: extension host and webview. `npm run lint:arch` enforces
the boundaries between them.

```mermaid
flowchart TB
    subgraph host["Extension Host — Node.js"]
        direction TB
        ext["extension.ts<br/>ordered FeatureActivator list"]
        editor["editor/<br/>CustomTextEditorProvider<br/>+ messageRouter"]
        handlers["editor/handlers/<br/>one concern each"]
        feat["features/<br/>flow, home, llm, ai,<br/>gitSync, export"]
        core["core/<br/>logger, eventBus, graph/"]
        svc["services/<br/>stateful singletons"]
    end

    subgraph web["Webview — sandboxed Chromium"]
        direction TB
        tiptap["editor.ts<br/>TipTap init"]
        exts["extensions/<br/>nodes and marks"]
        wcore["core/<br/>editorState, sync, commands"]
        wfeat["features/<br/>AI, links, images"]
        panels["panels/<br/>graph, bpmn,<br/>excalidraw, spreadsheet"]
    end

    fs[("Filesystem<br/>.md files<br/>&lt;flow home&gt;/storage/&lt;ws&gt;/*.json")]
    llm{{"Copilot LM API<br/>Ollama HTTP"}}

    editor <-->|"postMessage<br/>structured JSON only"| wcore
    ext --> editor
    editor --> handlers
    handlers --> feat
    feat --> core
    feat --> svc
    feat --> fs
    feat --> llm
    tiptap --> exts
    wcore --> wfeat
    wcore --> panels

    classDef hostStyle fill:#e8f4fe,stroke:#155DFF
    classDef webStyle fill:#f7f6f3,stroke:#787774
    classDef extStyle fill:#fff4e6,stroke:#D16B0A
    class host hostStyle
    class web webStyle
    class llm extStyle
```

| From → To                      | Mechanism                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Extension host ↔ Webview       | `postMessage` only; contracts in `src/shared/messageTypes.ts`                                                            |
| Within extension host          | direct calls, plus `core/eventBus.ts` for decoupled cross-module events                                                  |
| Within webview                 | direct calls only                                                                                                        |

The webview has **no filesystem, Node, network or VS Code API**.
`eventBus` is extension-host-only.

## Activation

`extension.ts` exports `FEATURE_ACTIVATORS`, an ordered list run once by
`core/featureActivator.ts` (ADR 0011). Each activator is a thin file in
`features/activation/` that calls its feature's entry point and registers that
feature's commands. **The order is load-bearing** and pinned by
`extension.activatorOrder.test.ts`: logging first, update checker before the
update status bar, the editor provider after updates, link guardians and the
indexer after flow commands, status bars last. Contract:
[ABSTRACTIONS.md](ABSTRACTIONS.md) § Feature activation.

Each `MarkdownEditorProvider` registers every webview-message handler through
the `ALL_HANDLER_PLUGINS` barrel (`editor/handlers/index.ts`), one `HostPlugin`
per handler file.

## Document lifecycle

The webview is the source of truth for in-flight content; VS Code's
`TextDocument` is the source of truth for persisted content. The debounce sits
between them.

```mermaid
sequenceDiagram
    actor User
    participant VSC as VS Code
    participant Prov as MarkdownEditorProvider
    participant WV as Webview
    participant TT as TipTap

    User->>VSC: open foo.md
    VSC->>Prov: resolveCustomTextEditor()
    Prov->>Prov: build HTML shell (CSP nonce)
    Prov->>Prov: register handler plugins on messageRouter
    Prov->>WV: postMessage(UPDATE, rawMarkdown)
    WV->>TT: setContent(markdown)
    TT->>TT: parse markdown to ProseMirror doc
    TT-->>User: rendered document

    User->>TT: types
    TT->>WV: onChange
    WV->>WV: debounce 300ms
    WV->>Prov: postMessage(EDIT, serializedMarkdown)
    Prov->>VSC: TextDocument.apply(WorkspaceEdit)
    VSC-->>User: tab marked dirty

    User->>VSC: Cmd+S
    VSC->>Prov: onDidSaveTextDocument
    Prov->>WV: postMessage(SAVED)
```

Host-side dispatch is a flat `Map` lookup: `messageRouter.route()` finds
`handlers.get(message.type)` and calls it with a typed `HandlerContext`
(document, webview, `getConfig`). The router holds no business logic.
Webview-side, `core/hostMessageRouter.ts` (`onHostMessage`) is the mirror
image (ADR 0002).

## Knowledge graph indexing

Always-on watcher. In process, the graph is a sql.js (WASM SQLite) database;
on disk it is JSON that AI agents read with no driver. Data
contract and single-implementation rules: [ABSTRACTIONS.md](ABSTRACTIONS.md)
§ Knowledge graph.

```mermaid
flowchart LR
    change["md file saved, created,<br/>deleted or renamed"] --> watcher["flow/watcher.ts<br/>FileSystemWatcher on **/*.md"]
    watcher --> indexer["flow/indexer.ts<br/>parse links, tags, properties"]
    indexer --> db["flow/database.ts<br/>GraphDatabase (sql.js, in-memory)"]
    db --> persist["flow/graphFileWriter.ts<br/>debounced atomic write<br/>.tmp + rename"]
    persist --> gj[("graph.json<br/>structure, links, tags")]
    persist --> sj[("search.json<br/>bodies + chunks")]
    db --> bus["eventBus.emit('graph:changed')"]
    bus --> panel["graphPanel.ts<br/>refresh D3 viz if open"]
    bus --> status["flow/statusBar.ts<br/>publishes the graph slice<br/>of flowStatusState"]
    gj --> mcpr["LM tools<br/>core/graph/ queries"]

    classDef store fill:#e8f4fe,stroke:#155DFF
    class gj,sj store
```

Both files live in `<flow home>/storage/<workspace-name>/`, or
`<workspace-name>-<sha256(path)[0:16]>/` when another workspace path already owns the
name (`core/graph/storagePaths.ts`; `FLOW_STORAGE_ROOT_OVERRIDE` replaces the root in
tests).

## Export pipeline

The editor is the **single renderer**. Export captures the editor's rendered
state with `collectDocumentPayload()` instead of re-parsing markdown, so
Mermaid, BPMN, Excalidraw and spreadsheet nodes serialize correctly without
duplicate rendering logic.

```mermaid
flowchart TB
    trigger["User triggers export"] --> collect["Webview: collectDocumentPayload()<br/>ProseMirror JSON + diagram sources"]
    collect -->|postMessage| walk["documentSerializer/walker.ts<br/>walkPmNode to NodeVisitor"]
    walk --> htmlr["renderers/htmlRenderer.ts<br/>clean HTML"]
    htmlr --> diag1["features/diagramRenderer.ts<br/>Mermaid via mmdc, Draw.io via CLI,<br/>Excalidraw via resvg-wasm"]
    trigger --> docx["turbodocx html-to-docx<br/>produces .docx"]
    trigger --> pdf["documentExport.ts<br/>Chrome headless print"]
    pdf --> pdfout["produces .pdf"]

    classDef out fill:#e8f4fe,stroke:#155DFF
    class docx,pdfout out
```

**Design rule:** never re-implement diagram rendering or rich-node
serialization outside the webview. A new export target implements
`NodeVisitor`; it does not touch the walker. A node or mark missing from any
dispatch point is **silently dropped**, so read [ABSTRACTIONS.md](ABSTRACTIONS.md)
§ Export fidelity before adding one.

## AI refinement

```mermaid
sequenceDiagram
    actor User
    participant WV as Webview
    participant H as aiHandler
    participant PF as providerFactory
    participant P as Copilot or Ollama

    User->>WV: select text, pick AI action
    WV->>H: postMessage(AI_REFINE, mode + text)
    H->>PF: getProvider()
    PF-->>H: active provider
    H->>P: refine(mode, text)
    loop streaming
        P-->>H: chunk
        H-->>WV: postMessage(AI_REFINE_RESULT, chunk)
        WV-->>User: live result in overlay
    end
    User->>WV: accept or reject
```

All provider calls happen in the extension host. This is the optional
built-in AI: `llmProvider` is Disabled by default and every AI surface hides
until the user picks Copilot or Ollama (ADR 0016). New AI work hands off to the
host's agent instead ([ABSTRACTIONS.md](ABSTRACTIONS.md) § AI: hand off to the host agent).

## Build pipeline

```mermaid
flowchart LR
    subgraph entries["Entry points"]
        e1["src/extension.ts"]
        e2["src/webview/editor.ts"]
    end

    e1 -->|"scripts/build-extension.js"| o1["dist/extension.js"]
    e2 -->|"scripts/build-webview.js"| o2["dist/webview.js"]
    e2 -->|"tailwindcss"| o3["dist/webview.css"]
    e4["icon devDependencies<br/>@vscode/codicons, @iconify-json/*,<br/>@phosphor-icons/core"] -->|"scripts/lib/iconAssets.js<br/>(called by build-webview.js)"| o5["dist/icons/<br/>index.json, ph.json, fa6-*.json, NOTICE.txt"]

    o1 --> verify["scripts/verify-build.js<br/>critical-symbol check"]
    o2 --> verify
    o3 --> verify
    o5 --> verify
    verify --> vsix["npm run vsix<br/>produces releases/v-version/*.vsix"]

    classDef out fill:#e8f4fe,stroke:#155DFF
    class o1,o2,o3,o4,o5,vsix out
```

All bundles are esbuild. Release builds are minified, strip console logs and
ship no source maps; debug builds keep source maps and logging.
`verify-build` guards against critical symbols being tree-shaken and runs on
release builds only (it rejects the `.map` files a debug build emits).

`dist/icons/` (ADR 0007) is generated data, not a bundle:

| Step | Where                                                                                                                                                                  |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `editor/MarkdownEditorProvider.ts` injects `window.flowIconAssetsBaseUri` (webview URI of `dist/icons`)                                                               |
| 2    | `webview/core/iconSets.ts` fetches `index.json` when a picker opens and `<set>.json` the first time an icon of that set renders; cached per session, no CSP change     |
| 3    | `services/markdownSyntax/iconCatalog.ts` reads `index.json` for lint rule FM010 (host via `extensionPath/dist`); rule skipped if absent |
| 4    | `scripts/build-playwright-harness.js` generates the same files into a git-ignored icons folder beside the harness pages; harness pages set `window.flowIconAssetsBaseUri = "icons"`        |

Codicon CSS and font come from `@vscode/codicons/dist/codicon.css`, imported
(vendor layer) through `webview/shared/codicons.css`, which `webview/editor.ts`
and `graph-panel/graphWebview.ts` load.

## Module map — extension host

| Module                                             | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extension.ts`                                     | `FEATURE_ACTIVATORS` list + `activate()`; nothing else                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `editor/MarkdownEditorProvider.ts`                 | `CustomTextEditorProvider`: webview HTML shell with CSP nonce, document lifecycle, postMessage bridge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `editor/messageRouter.ts`                          | `register(type, handler)`, `route(message, ctx)`, `postToWebview()`. Pure dispatch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `editor/hostPlugin.ts`                             | `HostPlugin` / `HostPluginContext` — the shape every handler file exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `editor/SettingsPanel.ts`                          | Settings webview panel; composes the `editor/handlers/settings/*SettingsHandler.ts` modules (core read/write + path browsing, config write + ack, Doctor, environment setup, index, LLM, Quick prompts); shared state in `editor/settingsPanelState.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `editor/webviewSettingsSync.ts`                    | The `SETTINGS_UPDATE` payload for editor webviews and the configuration keys that re-push it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `editor/drawingDocument.ts`                        | Document model of the `.excalidraw` custom editor (dirty state, save, revert, backup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `editor/diagramCustomEditors.ts`                   | Custom editor providers for BPMN, Excalidraw and Spreadsheet file types                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `editor/htmlOutline*.ts`                           | Flow Outline for `.html`/`.htm` (opt-in custom text editor): outline model and minimal text splice, preview copy, host session (spec 158, ADR 0014)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `editor/panelDispatcher.ts`                        | Shared save/cancel dispatcher for diagram panels                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `editor/xlsx/`                                     | IronCalc editor for `.xlsx` / `.csv`; `xlsxHost.ts` native ⇄ webview transfer (ADR 0014)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `editor/pdf/`                                      | PDF custom editor for `.pdf` (default editor) with save/revert/backup; `pdfSavePolicy` routes protected files to a copy; `openPdfInTab` for markdown links (ADR 0014)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `config/settingsRegistry.ts`                       | Single source of setting metadata; generates `package.json`'s schema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `config/extensionConfig.ts`                        | The only reader of `flow.*` settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `config/`, other                                   | `themeSetting.ts` + `themeMigration.ts` (ADR 0004), `settingOverrides.ts` (Workspace/folder overrides the Settings panel shows), `aiConnectionSetting.ts` + `aiConnectionMigration.ts` (`aiConnection`, ADR 0016)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `core/`                                            | `logger.ts` (the shared "Flow" channel), `longRunningOperation.ts` + `statusBarProgress.ts` (shared long-running-operation feedback), `featureActivator.ts`, `eventBus.ts` + `eventTypes.ts`, `activeWebview.ts`, `webviewRegistry.ts`, `openFileAtLocation.ts`, `notifications.ts` (notification helpers; `features/notifications.ts` re-exports them), `postToWebview.ts` (re-exported by `editor/messageRouter.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `core/graph/`                                      | vscode-free headless vault engine shared by the editor adapter, LM tools and CLI (ADR 0003, ADR 0023): types, `load.ts`, `resolveDoc.ts`, `searchIndex.ts`, `tags.ts`, `storagePaths.ts`, `queries/*`, `writeTools.ts` (write operations, linkNote, dry-run), `database.ts` + `sqlEngine.ts` + `indexer.ts` + `vaultIndexer.ts` + `graphJsonCodec.ts` + `graphFileWriter.ts` + `searchBodyLoader.ts` + `graphHeadings.ts`, `linkHealth.ts` + `brokenLinkQuery.ts` + `linkHealthModel.ts`, `engineOptions.ts`, `vaultConfig.ts`, `editorContext.ts` (editor-context state file for `flow_get_editor_context`), semantic tokenizer/chunker/embedder/store (ADR 0003) |
| `cli/`                                             | Node CLI adapter over `core/graph/` (ADR 0023): argv parsing, `.vscode/settings.json` reading, workspace file discovery, separate CLI cache (`cli-storage/`), JSON/summary output and exit codes; bundled to `dist/cli/flow.cjs` by `scripts/build-cli.js` |
| `features/flow/`                                   | VS Code adapter around `core/graph/` (ADR 0023): settings→`VaultEngineConfig`, `findFiles`/git-ignore/watchers, editor commands and Link Guardian UI; calls the shared indexing loop and store via `engineOptions.ts` |
| `services/`                                        | Stateful singletons: `flowStatusState` (state behind the status items rendered in the shared Flow status bar, ADR 0017), `flowHomeState` (recent notes and last tab per workspace; Get started state, ADR 0017), `flowThemeBroadcaster` (theme and status broadcasts to every live webview), `updateChecker` + `updateTypes`, `autoInstaller`, `uvRuntime` (`runProcess`), `toolProbe`, `doctorChecks`, `diagramCli` (Mermaid/draw.io CLI descriptors, discovery and `runProcess` rendering), `iconPickerState`, `hostAgent` (`detectHostAgent`, `askHostAgent`: hand a prompt to the host's agent, spec 129), `editorContextState` (writes the editor-context file, ADR 0016), `agentReviewSnapshots` (last external change per document, ADR 0016), `skillCatalog` + `bestSkillsCatalog` + `skillMetadata` + `githubCli` + `skillInstaller` (skills catalog, install and provenance), `semanticIndex` + `semanticModel` + `semanticIndexWorker` (semantic index service, model download, worker entry bundled as `dist/semantic-worker.js`, ADR 0003) |
| `services/markdownSyntax/`                         | Pure, vscode-free syntax registry, linter, skill generator and `iconCatalog`, shared with the LM tools (ADR 0005)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `shared/`                                          | Message contracts, types and pure helpers. Imports nothing from `editor/`, `features/`, `webview/`, `core/` or `services/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `globals.d.ts`, `types/global.d.ts`, `vendor.d.ts` | Ambient declarations: the webview `Window` globals (`window-global-allowlist`), host globals, untyped vendor modules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### `editor/handlers/`

One concern per `*Handler.ts` file (`lint:arch`; five are `*Handlers.ts`), each
exporting `plugin: HostPlugin` and listed in `index.ts`. Exception:
`documentSyncHandler.ts` exports the `DocumentSync` class, not a plugin.

| File                                                                | Owns                                                                                                            |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `documentSyncHandler.ts`, `editSaveHandler.ts`                      | Document open/change/save lifecycle; manual save and edit-conflict resolution                                   |
| `fileHandlers.ts`, `fileUrlHandler.ts`                              | File I/O (open/save/browse); file URL resolution                                                                |
| `imageHandlers.ts`                                                  | Image drag-drop, save, rename, resize, metadata                                                                 |
| `editorContextHandler.ts`                                           | The editor-context state file for `flow_get_editor_context` (ADR 0016)                                          |
| `gitHandlers.ts`, `gitSyncHandler.ts`                               | Git history/diff; git sync                                                                                      |
| `aiHandler.ts`, `tableNamingHandler.ts`                             | AI refine/explain/image-ask dispatch; LLM-generated names for nested tables                                     |
| `modelerHandler.ts`, `excalidrawHandler.ts`, `spreadsheetHandler.ts` | Diagram/panel open/save/sync                                                                                    |
| `linkedContentHandler.ts`, `wikilinkHandler.ts`                     | Linked/embedded content resolution; wikilink resolution, rename, backlinks                                      |
| `linkGuardianHandler.ts`                                            | Link Guardian delete-impact dialog actions                                                                      |
| `navigationViewHandler.ts`                                          | Document navigation tree view                                                                                   |
| `spellCheckHandlers.ts`                                             | Spell check requests and suggestions                                                                            |
| `loggingHandler.ts`                                                 | Webview → host `SHOW_ERROR` / `SHOW_INFO` / `SHOW_STATUS` / `WEBVIEW_LOG` relay                                 |
| `settingsBridgeHandler.ts`                                          | Settings messages sent from the editor webview's settings overlay                                               |
| `updateThemeHandler.ts`                                             | Theme change propagation                                                                                        |
| `uiHandlers.ts`                                                     | Settings panel, attachments folder, CSV export                                                                  |
| `iconPickerStateHandler.ts`                                         | Icon picker recents + remembered views                                                                          |
| `hostCommandHandler.ts`                                             | `RUN_HOST_COMMAND`: runs allow-listed VS Code commands for the webview (ADR 0017)                               |
| `embedExportHandler.ts`                                             | `EXPORT_EMBED_FILE`: save dialog + write for an embed card's "Save as SVG/CSV"                                  |
| `agentReviewHandler.ts`                                             | Agent edit review: external-change snapshots, Open diff, review source name (spec 142, ADR 0016)                |
| `auditHandler.ts`                                                   | Inspector Issues audit: file-existence checks and file pickers for broken-reference fixes                       |
| `clipboardHandler.ts`                                               | `CLIPBOARD_READ`: host reads the OS clipboard for the context-menu Paste                                        |
| `localGraphHandler.ts`                                              | Inspector local graph: the open document's link graph, same projection as the graph panel (spec 143)            |
| `settings/*SettingsHandler.ts`                                      | Settings panel message handlers, composed by `editor/SettingsPanel.ts`                                          |

### `features/flow/` — knowledge graph (host side)

| File                                                    | Role                                                                                                                                                      |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                              | Public API: `resolveWikilinkPath`, `getWikilinkBacklinks` (from `flowWikilinkQueries.ts`)                                                                 |
| `database.ts`                                           | `GraphDatabase` facade: the sql.js store (documents, links, tags, properties, chunks, assets) and every live query                                        |
| `sqlEngine.ts`                                          | sql.js WASM loader and query helpers                                                                                                                      |
| `graphJsonCodec.ts`                                     | sql.js store ↔ `graph.json` / `search.json`; `GRAPH_SCHEMA_VERSION`                                                                                       |
| `graphFileWriter.ts`                                    | Debounced, generation-ordered atomic writes (a stale async flush never wins)                                                                              |
| `indexer.ts`, `hashtags.ts`, `graphFileTypes.ts`        | Parse `.md` (links, tags, properties); inline `#tag` extraction; attachment/image types, target normalisation                                             |
| `flowIndexer.ts`, `flowIndexService.ts`, `gitIgnore.ts` | Full/incremental indexing; lifecycle (start/stop/rebuild); `.gitignore` exclusion                                                                         |
| `flowInit.ts`, `flowState.ts`, `flowCallbacks.ts`       | Activation entry point, singleton state, progress/error callbacks                                                                                         |
| `watcher.ts`                                            | `FileSystemWatcher` on `**/*.md`, always on                                                                                                               |
| `wikilinkRename.ts`, `markdownLinkRename.ts`            | Pure link rewriting on rename                                                                                                                             |
| `linkGuardian/`                                         | `LinkHealthStore` (one store for the Link health view, Problems diagnostics, quick fixes and Properties → Issues), delete/rename impact guards (ADR 0017) |
| `foamIntegration.ts`                                    | Note list and wikilink resolution for the editor                                                                                                          |
| `graphPanel.ts`, `graphProjection.ts`, `statusBar.ts`   | Graph `WebviewPanel`, scope filtering, graph slice of `flowStatusState` (indexing, counts, link problems)                                                 |
| `commands.ts`, `config.ts`, `types.ts`                  | Command registration, config reader, shared types                                                                                                         |

### `features/` — everything else

| Module                                                                                                             | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activation/`                                                                                                      | One `FeatureActivator` per file; see § Activation                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `home/` | Flow Home sidebar webview (ADR 0017): `flowHomeView.ts` (provider and controller; runs only action ids from its last snapshot), `homeSources.ts` (live state), pure builders `homeRows.ts`, `homeNoteModel.ts`, `homeWorkspaceModel.ts`, `homeSetupModel.ts`, `homeShareModel.ts`, `homeLeftPanelModel.ts`, `homeSnapshot.ts`, and `flowHomeHtml.ts` |
| `flowStatusBar.ts`, `flowStatusModel.ts`                                                                           | The three status items `flow.status.graph/writing/updates`: snapshot broadcaster to the shared webview Flow status bar (no native items) and pure state → text/tooltip/command/background model                                                                                                                                                                                                                                                                                                                                |
| `writingRows.ts`, `updateStatusBar.ts`                                                                             | Writing rows (word count, spell check, syntax, skill) used by the editor/status models; update-checker and installer state on the Updates item                                                                                                                                                                                                                                                                                                                                                                                   |
| `skillsLibraryPanel.ts`, `skillsLibraryHtml.ts` | Skills Library panel (spec 157): `flow.skills.openLibrary`, one webview panel (`src/webview/skills-panel/`), message dispatch to `skillCatalog` and `skillInstaller` |
| `presentationCommand.ts`, `openWithSystem.ts`, `editorPaletteCommands.ts`                                          | "Start presentation"; open a file in the OS default app (`vscode.env.openExternal`); one host command per `palette` editor command (`flow.editor.<id>`)                                                                                                                                                                                                                                                                                                                                  |
| `llm/`                                                                                                             | `providerRegistry.ts` (which backends exist), `providerFactory.ts`, `ideAgentLmProvider.ts` + `ideAgentModels.ts` (host `vscode.lm` models), `hostAgentHandoff.ts` (unused host hand-off stub), `ollamaProvider.ts`, `providerAvailability.ts`, `providerErrorMessages.ts`, `oneShotLlm.ts`, `commands.ts`, `chatParticipant.ts`, `languageModelTools.ts` (the 20 `flow_*` LM tools, ADR 0016) |
| `ai/`                                                                                                              | Built-in AI, off by default (ADR 0016: `aiConnection`): `refineHandler.ts`, `explainHandler.ts` (streaming), `imageAskHandler.ts` (vision), `prompts.ts`                                                                                                                                                                                                                                                                                                                                         |
| `agentMarkdown/`                                                                                                   | `flow-markdown` Problems-panel diagnostics + skill status bar over `services/markdownSyntax/`                                                                                                                                                                                                                                                                                                                                                                                                           |
| `documentSerializer/`                                                                                              | `walker.ts`, `types.ts` (`NodeVisitor`), `renderers/` (HTML, `markUtils.ts`), `extensions/registry.ts`                                                                                                                                                                                                                                                                                                             |
| `gitSync/gitSyncService.ts`                                                                                        | `runGitSync()`: stage/commit/push/pull. UI in `webview/features/gitSync/`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `plugins/`                                                                                                         | Plugin install, run and reporting; the "Flow: Plugins" log (`pluginOutput.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `spellcheck/`                                                                                                      | `spellChecker.ts` engine, `spellCheckStatusBar.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `notifications.ts`                                                                                                 | Re-exports the core notification helpers; shared long-running feedback lives in `core/longRunningOperation.ts` ([DESIGN.md](DESIGN.md) § 8)                                                                                                                                                                                                                                                                                                                                                              |
| `loggingStatusBar.ts`                                                                                              | Worst unacknowledged log severity, shown on the Updates status item; its click opens the "Flow" channel (ADR 0010)                                                                                                                                                                                                                                                                                                                                                                                      |
| `editorCommands.ts`                                                                                                | VS Code commands that open, navigate and query the active editor                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `agentReviewCommands.ts`                                                                                           | Agent edit review: `flow-agent-snapshot:` diff documents, "Revert agent change" (spec 142, ADR 0016)                                                                                                                                                                                                                                                                                                                                                                                                   |
| `unwrapParagraphsCommand.ts`                                                                                       | "Remove hard line breaks" over `shared/unwrapParagraphs.ts` (spec 150)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `documentExport.ts`                                                                                                | PDF via Chrome headless                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `chromeDetection.ts`, `exportPathUtils.ts`, `exportStyles.ts`, `docxPostProcess.ts`, `wordCount.ts`, `gitUtils.ts` | Single-purpose helpers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Module map — webview

| Module                                                                         | Role                                                                                                                                                                                         |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editor.ts`                                                                    | Entry point: builds the editor and wires the message loop                                                                                                                                    |
| `extensions/`                                                                  | TipTap nodes, marks and editor plugins; inventory in [ABSTRACTIONS.md](ABSTRACTIONS.md) § Editor extensions. `CommandRegistry.ts` is the slash menu                                          |
| `core/editorExtensions.ts`                                                     | `buildEditorExtensions()`: the production extension list                                                                                                                                     |
| `core/editorState.ts`, `core/editorSync.ts`                                    | Document state (content, dirty, cursor); debounced edit → postMessage                                                                                                                        |
| `core/messageHandler.ts`, `core/hostMessageRouter.ts`                          | The `message` listener; `onHostMessage()` registry features use (ADR 0002)                                                                                                                   |
| `core/editorCommands.ts`, `core/builtinCommands.ts`, `core/blockCommands.ts`   | `EditorCommand` registry (merges `shared/editorCommandMeta.ts`) and the editor-only commands (ADR 0013)                                                                                      |
| `core/featureRegistry.ts`                                                      | Module-load-side-effect registry                                                                                                                                                             |
| `core/dialogSystem.ts`, `core/dialogForm.ts`                                   | The only way to build a webview modal: `DialogSystem.openForm` / `form` / `confirm`                                                                                                          |
| `core/uiDom*.ts`, `core/ui*Model.ts`                                           | DOM builders of the shared components and their pure models (ADR 0006)                                                                                                                       |
| `core/hostCommands.ts`, `core/paletteCommandReceiver.ts`                       | `runHostCommand` (allow-listed `RUN_HOST_COMMAND`); runs `RUN_EDITOR_COMMAND` from the Command Palette                                                                                       |
| `core/inspectorTabs.ts`, `features/inspector/`                                 | The Properties panel (code name `inspector`) and its tab registry (ADR 0013)                                                                                                                 |
| `core/frontmatterService.ts`, `core/linkAutocomplete.ts`, `core/linkDialog.ts` | Frontmatter parse/render, link dialog suggestion sources, link dialog                                                                                                                        |
| `core/iconSets.ts`, `core/iconPickerState.ts`                                  | Lazy icon loading + `renderIcon()`; picker recents mirrored from the host                                                                                                                    |
| `features/`                                                                    | AI UI, link popover, context menus (`contextMenuSections.ts`), emoji picker, TOC pane, find/replace bar, table insert, `image/*`, presentation mode, `gitSync/` |
| `BubbleMenuView.ts`, `toolbar/`                                                | Main toolbar and contextual selection bar (text, table, image); React toolbar components                                                                                                     |
| `components/`                                                                  | React UI components                                                                                                                                                                          |
| `graph-panel/`, `bpmn-panel/`, `excalidraw-panel/`, `spreadsheet-panel/`       | Dedicated panels (D3 graph; diagram editors)                                                                                                                                                 |
| `pdf-panel/`                                                                   | pdf.js viewer: toolbar, outline, find, highlight/text-note editing; bytes arrive from the host (ADR 0014)                                                                                    |
| `html-outline-panel/`                                                          | Flow Outline panel: grouped text fields beside a sandboxed `srcdoc` preview; edit sync in `outlineSync.ts` (ADR 0014)                                                                        |
| `skills-panel/` | Skills Library UI (spec 157): category rail, cards, detail, Add dialog and confirmations, installed view; pure filtering in `skillsModel.ts` |
| `home-panel/` | Flow Home UI (spec 160, Spec 246, ADR 0017): one scrolling column (header, Share, Needs attention, Get started, Continue, This note, Create, Workspace health), React, bundle `dist/home-panel.js` |
| `settings/`, `chrome/settings/`                                                | Settings panel entry + page definitions (data); React presentation components (UI)                                                                                                           |
| `utils/`                                                                       | Markdown serialization, `escapeHtml`, `tableMenuActions`, `vscodeApi`, `iconPicker` (+ pure `iconPickerModel`), `containerFence`                                                             |
| `shared/`                                                                      | `layers.css` (cascade order, ADR 0004), `tokens.css` + `tokens/` + `themes/` (ADR 0004), `ui/*.css` (shared component styles), `flowTheme.ts`, `fontStacks.ts`                               |


## Key runtime dependencies

| Library                     | Purpose                                           | Used in                    |
| --------------------------- | ------------------------------------------------- | -------------------------- |
| `@tiptap/*`                 | Rich text editor (ProseMirror)                    | webview                    |
| `@codemirror/*`             | Source editor inside the frontmatter panel        | webview                    |
| `mermaid`                   | Diagram rendering                                 | webview                    |
| `lowlight` / `highlight.js` | Code block syntax highlighting                    | webview                    |
| `react`                     | Settings panel, toolbar, component UI             | webview                    |
| `turndown`                  | HTML to Markdown for paste handling               | webview                    |
| `flexsearch`                | In-memory full-text search                        | extension host             |
| `sql.js`                    | WASM SQLite in-process graph engine (ADR 0003)    | extension host             |
| `js-yaml`                   | YAML frontmatter parsing                          | shared, webview            |
| `zod`                       | Runtime schema validation (tool inputs)           | extension host             |
| `@turbodocx/html-to-docx`   | HTML to DOCX                                      | extension host             |
| `@resvg/resvg-wasm`         | SVG to PNG for Excalidraw export (no native deps) | extension host             |
| `esbuild`, `tailwindcss`    | Bundler; webview CSS                              | build                      |

`better-sqlite3` is **permanently banned** (ADR 0003); see
[ABSTRACTIONS.md](ABSTRACTIONS.md) § Knowledge graph. Full list with licenses:
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md). Test layers and
locations: [TESTING.md](TESTING.md).

## Security boundaries

- The webview runs under a strict CSP: no inline scripts, nonce-based
  whitelist only; `localResourceRoots` limits which paths it can load.
- The webview makes **no outbound network requests**. External calls,
  including AI providers, go through the extension host.
- Credentials live in VS Code `SecretStorage`.

Full policy: [SECURITY.md](../../SECURITY.md).
