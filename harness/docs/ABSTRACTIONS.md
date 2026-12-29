# Abstractions — Flow

> **The contracts and patterns you build with, and what already exists.**
> **Read when:** before building anything new, or before claiming a capability
> does or doesn't exist (read the source first).
>
> Where a file lives and how the processes are wired: [ARCHITECTURE.md](ARCHITECTURE.md).
> What it should look like and how feedback behaves: [DESIGN.md](DESIGN.md).
> Step-by-step "add an X": [RECIPES.md](RECIPES.md).

**Sections:**
[Three files to know first](#three-files-to-know-first) ·
[The message contract](#the-message-contract) ·
[Feature activation](#feature-activation) ·
[Editor commands](#editor-commands) ·
[Registries](#registries--extend-dont-fork) ·
[Logging](#logging) ·
[Long-running operations](#long-running-operations--status-bar--output-log--open-output) ·
[Persistence](#persistence-pick-the-mechanism-deliberately) ·
[Knowledge graph](#knowledge-graph) ·
[Editor extensions](#editor-extensions) ·
[Export fidelity](#export-fidelity) ·
[Before you build X, use Y](#before-you-build-x-use-y) ·
[AI: hand off to the host agent](#ai-hand-off-to-the-host-agent)

## Three files to know first

1. `src/shared/messageTypes.ts` — every extension↔webview contract
2. `src/editor/messageRouter.ts` — host-side handler registry
3. `src/core/logger.ts` — the one place host code logs to

## The message contract

`src/shared/messageTypes.ts` is the single source of truth for everything that
crosses the extension↔webview boundary:

- `MessageType` — const object (`as const`) of every message type string; `MessageTypeValue` is its value union
- `WebviewToHostPayloadMap` / `HostToWebviewPayloadMap` — payload shapes per direction
- `postTypedMessage<T>(type, payload)` — type-safe sender, webview side

Host side, `router.register(MessageType.FOO, handler)` types the handler's
message from `WebviewToHostPayloadMap` (annotate a named handler as
`RoutedMessage<typeof MessageType.FOO>`, so no `message.x as T` casts), and
`postToWebview(webview, MessageType.BAR, payload)` (`src/core/postToWebview.ts`)
checks replies against `HostToWebviewPayloadMap`. A raw `.postMessage(` or a
string-literal `type:` outside these helpers fails `lint:arch`
`raw-post-message` / `literal-message-type` (shrink-only baselines, ADR 0012). A handler that throws or rejects is logged to the
"Flow" output channel. Webview side, `onHostMessage(type, handler)`
(`webview/core/hostMessageRouter.ts`, ADR 0002) lets a feature register its own
host→webview handlers.

**Never use a raw string for a message type**, and never pass a
non-serialisable object across the boundary.

Adding a message type is a five-step contract. Step 5 is not optional:

```mermaid
sequenceDiagram
    participant S as 1. shared/messageTypes.ts
    participant P as 2. PayloadMap
    participant H as 3. editor/handlers/
    participant W as 4. webview call site
    participant T as 5. tests

    S->>S: add key to MessageType
    P->>P: add shape to WebviewToHost or HostToWebview PayloadMap
    H->>H: router.register(MessageType.FOO, handler)
    W->>W: postTypedMessage(MessageType.FOO, payload)
    T->>T: unit test for the handler AND the sender
    Note over S,T: npm run lint:message-contracts enforces steps 1-3
```

A **new handler file** is `editor/handlers/<name>Handler.ts` exporting
`plugin: HostPlugin` (`{ register(router, ctx) }`, `editor/hostPlugin.ts`),
added to `ALL_HANDLER_PLUGINS` in `editor/handlers/index.ts`. Never wire it
into `MarkdownEditorProvider` directly.

## Feature activation

Every host feature starts through one shape (ADR 0011):

```ts
interface FeatureActivator {
  id: string;
  activate(ctx: ActivationContext): void | Promise<void>;
}
// ctx: { extensionContext, subscribe(...disposables) }
```

- Add `features/activation/<name>.ts` exporting the activator, then add it to
  `FEATURE_ACTIVATORS` in `extension.ts` **at the position its dependencies
  require**, and update `extension.activatorOrder.test.ts`.
- The activator is thin: it calls the feature's entry point, which registers
  its own commands. No `registerCommand` in `extension.ts`.
- An async activator isn't awaited; its rejection is logged as
  `[Activation][<id>]`. A synchronous throw still aborts activation.
- Shared services are imported from `core/`, not threaded through `ctx`.

## Editor commands

Every editor action reachable from the toolbar, slash menu, context menu or a
shortcut is **one** `EditorCommand` in `webview/core/editorCommands.ts`
(ADR 0013):

```ts
// shared/editorCommandMeta.ts: id, label, description?, group, keywords, icon,
//   shortcut?, surfaces, contexts?, danger?  (no functions)
// core/editorCommands.ts: registerEditorCommand({ id, run, isEnabled?, isActive? })
```

Add the metadata entry in `src/shared/editorCommandMeta.ts` (it derives
`EDITOR_COMMAND_IDS`), register the body once without a label
(`core/builtinCommands.ts` for editor-only commands; the owning feature module
when it needs `features/` code), and have each surface reference it **by id**
and render its label, icon and shortcut from the metadata
(`listEditorCommands`, `commandLabel`, `commandIcon`, `commandShortcutLabel`).
Surfaces keep their own layout. A Jest test fails when an id has no owner or a
duplicated body reappears in a surface file. Entries with the `palette` surface
become Command Palette commands (`flow.editor.<id>`): run
`npm run generate:command-palette`; the host forwards the id as
`RUN_EDITOR_COMMAND` and `webview/core/paletteCommandReceiver.ts` runs it.
Save/export, Git sync
and AI quick prompts are deliberately not editor commands.

## Registries — extend, don't fork

The core extensibility pattern is a registry filled by module-load side
effects. Add to the registry rather than special-casing a call site.

| Registry                                  | Register with                                                                                                                                                                                  | Source                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Host features (startup)                   | entry in `FEATURE_ACTIVATORS`                                                                                                                                                                  | `core/featureActivator.ts`, `extension.ts`                                  |
| Host message handlers                     | `plugin: HostPlugin` in `ALL_HANDLER_PLUGINS`                                                                                                                                                  | `editor/handlers/index.ts`                                                  |
| Webview host-message handlers             | `onHostMessage(type, handler)`                                                                                                                                                                 | `webview/core/hostMessageRouter.ts`                                         |
| Editor actions                            | metadata entry + `registerEditorCommand(impl)`                                                                                                                                                 | `shared/editorCommandMeta.ts`, `webview/core/editorCommands.ts`             |
| Editor features                           | `registerEditorFeature(name, feature)`                                                                                                                                                         | `webview/core/featureRegistry.ts`                                           |
| Toolbar groups                            | edit `buildToolbarGroups` (ids from the command registry)                                                                                                                                      | `webview/toolbar/toolbarGroups.ts`                                          |
| Embeddable content blocks                 | `registerRenderer(renderer)`                                                                                                                                                                   | `webview/extensions/contentRenderers/index.ts`                              |
| Serializer extensions                     | entry with `visitHtml`                                                                                                                                                                         | `features/documentSerializer/extensions/registry.ts`                        |
| Doctor diagnostics                        | `registerDoctorCheck(check)` next to the code it checks (ADR 0011)                                                                                                                             | `services/doctorChecks.ts`                                                  |
| Flow Home rows                            | a pure builder in `homeNoteModel`/`homeWorkspaceModel`/`homeSetupModel`/`homeShareModel`/`homeLeftPanelModel` plus an action id (ADR 0017)                                                                         | `features/home/homeRows.ts`, `features/home/flowHomeView.ts`                |
| Status bar indicators                     | `updateFlowStatus(slice, patch)`; `flowStatusModel.ts` presents it; `flowStatusBar.ts` broadcasts to the shared webview status bar (ADR 0017)                                                  | `services/flowStatusState.ts`, `webview/shared/flowStatusbar.ts`            |
| A document/panel webview status bar       | the shared Flow status bar (`createFlowStatusbar` / `PanelShell` / `<FlowStatusbar>`) + `initFlowTheme` + `handleFlowChromeMessage`                                                            | `webview/shared/flowStatusbar.ts`, `editor/flowChromeBridge.ts`             |
| VS Code commands the webview may run      | `HOST_COMMAND_ALLOW_LIST` (ADR 0017)                                                                                                                                                           | `shared/payloads/hostCommandPayloads.ts`                                    |
| Custom TipTap extensions                  | `plugin: TipTapPlugin` in an ordered segment                                                                                                                                                   | `webview/extensions/index.ts`                                               |
| Settings metadata                         | `SETTINGS_REGISTRY`                                                                                                                                                                            | `config/settingsRegistry.ts`                                                |
| Agent skill Flow writes into a repository | a folder `skills/<name>/` (`SKILL.md` + `flow-skill.json`), loaded by `loadBundledSkills`; never a TypeScript string (ADR 0018)                                                                | `services/bundledSkills.ts`                                                 |
| Agent-facing Markdown syntax + lint rules | `SYNTAX_FEATURES`, `LINT_RULES` (feeds `skills/flow-markdown` generated blocks, `flow-markdown` diagnostics, LM `flow_validate_markdown`; ADR 0005)                                            | `services/markdownSyntax/syntaxRegistry.ts`                                 |
| Extension↔webview messages                | the five-step contract above                                                                                                                                                                   | `shared/messageTypes.ts`                                                    |
| Diagram modeler formats                   | `modeler` block in `src/shared/diagramFormats.json`, generated by `npm run generate:diagram-registry`; generic provider/handler from `editor/modelerPanel.ts` and `handlers/modelerHandler.ts` | `shared/diagramRegistry.generated.ts`, `editor/modelerPanel.ts`             |
| Diagram panel messages                    | typed `MODELER_*` family with a `format: DiagramFormatId` discriminator (`panelPayloads.ts` spread)                                                                                            | `shared/payloads/modelerPayloads.ts`, `webview/components/ModelerPanel.tsx` |

## Logging

Host code logs through `src/core/logger.ts` (ADR 0010).
Every line lands in the shared **"Flow"** output channel (`PRODUCT.outputChannel`) as
`2026-10-01 11:27:23.629 [info] [Flow][Git] Initial repository scan started`.

| Call                               | Use for                                              | Side effect                                                     |
| ---------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- |
| `logInfo(scope, msg)`              | Operational milestones                               | channel line only                                               |
| `logWarn(scope, msg)`              | Recoverable, per-item issues inside a bulk operation | line + status bar warning indicator                             |
| `logError(scope, msg, { toast? })` | An operation-level failure                           | line + error indicator + `showErrorMessage(msg, "Show Output")` |

- `scope` is a bracketed path: `"[Flow][Git]"`, `"[Activation][flow]"`.
- Pass `{ toast: false }` when the caller already shows its own failure toast
  (`showError(...)`), so the user never gets two.
- `features/loggingStatusBar.ts` shows the worst unacknowledged severity;
  clicking it opens the channel. It subscribes through `onLogSeverity()` —
  the logger knows nothing about the status bar.
- Don't log operational information with `console.*` on the host: release
  builds strip it.
- The webview has no channel. It posts `WEBVIEW_LOG` (host console),
  `SHOW_ERROR`, `SHOW_INFO` or `SHOW_STATUS`, relayed by
  `editor/handlers/loggingHandler.ts`.

**The one exception:** an operation that streams subprocess output gets its own
channel, named `subChannelName(<sub>)` from `src/shared/productIdentity.ts`:
"Flow: Plugins", Add the sub-area to `SubChannel` there. See
below. Nothing else calls `vscode.window.createOutputChannel` (`lint:arch`
`output-channel`; a new streamed channel's file joins its allow-list).

### Long-running operations — status bar + Output log + "Open Output"

Any host operation that runs for seconds to minutes or spawns a subprocess
(`uv venv`, `uv pip install`, `uv sync`, `git`, a plugin script) surfaces
**three** things. A status-bar spinner alone leaves a failed user with a
one-line toast and no way to see what ran.

| #   | Surface                          | What goes there                                                                                                                                                                                          | Mechanism                                                                                                                                                                                                                       |
| --- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Status bar                       | The current phase, replaced each step ("Installing markitdown's dependencies…")                                                                                                                          | `startLongRunningOperation()` (which owns `createStatusBarProgress()` in `core/longRunningOperation.ts`) for a user-triggered action; background work publishes to `services/flowStatusState.ts` ([DESIGN.md](DESIGN.md) § 8.1) |
| 2   | Output channel "Flow: <Feature>" | A header per run, each phase, **every command line and its live stdout/stderr**, the final error                                                                                                         | Shared "Flow" channel by default (`createSharedOperationLog`), or a feature sink (`pluginOperationLog` → "Flow: Plugins") fed by `log`/`report`                                                                                 |
| 3   | Terminal toast                   | Success: `showSuccessWithActions()` / `flashSuccess()`. Failure: `showError(err, prefix, "Open Output")` (or `showWarningWithActions(…, "Open Output")` for partial failure); **Open Output** reveals #2 | `startLongRunningOperation().success/flash/warning/failure`; helpers in `features/notifications.ts`                                                                                                                             |

**User-triggered operations start with `startLongRunningOperation()`**
(`src/core/longRunningOperation.ts`) and finish through its `success`/`flash`/
`warning`/`failure` methods. That one helper creates the status bar, writes the
header and phase lines to the log sink, posts the terminal toast and reveals
the channel when **Open Output** is chosen, and disposes the spinner. Never
call `vscode.window.withProgress` directly or hand-roll `setStatusBarMessage`
spinners; `lint:arch` `long-running-operation` fails new instances and requires
the helper in the known long-running entry points.

The worker never touches VS Code UI. It takes two callbacks; the caller wires
them to the operation helper:

```ts
onProgress: (p: { phase; detail }) => void  // → operation.report(...)
onLog:      (line: string) => void          // → operation.log(line)
```

Use `core/graph/uvRuntime.ts`'s `runProcess(cmd, args, onLog, env)` (re-exported by
`services/uvRuntime.ts` for host code) for any subprocess instead of a bare `spawn`: it logs `$ <command>`, forwards
stdout/stderr line by line and logs `(exit code N)`. **Always pass `onLog`.**
It defaults to a no-op, so omitting it compiles and silently discards the
diagnostics. Every new `runProcess` / `ensurePluginPythonEnvironment` call site
needs a test asserting its log lines reach the channel.

| Reference implementation                                     | Progress                                                                                           | Log channel                                                                   | Failure action                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------- |
| Plugin env install + run (markitdown, "Install all plugins") | `startLongRunningOperation` (`features/plugins/commandDispatcher.ts`, `features/plugins/index.ts`) | "Flow: Plugins" via `pluginOperationLog` (`features/plugins/pluginOutput.ts`) | `operation.failure()` → **Open Output** |
| Document export (PDF/DOCX)                                   | `startLongRunningOperation` (`features/documentExport.ts`)                                         | Shared "Flow" channel, scope `[Flow][Export]`                                 | `operation.failure()` → **Open Output** |
| Save to Git                                                  | `startLongRunningOperation` (`features/gitSync/gitSyncService.ts`)                                 | Shared "Flow" channel, scope `[Flow][Git]`                                    | `operation.failure()` → **Open Output** |

**Cross-platform venv paths.** An interpreter path branches on
`process.platform`: `.venv\Scripts\python.exe` on Windows, `.venv/bin/python`
elsewhere. Use `getVenvPythonPath` (`features/plugins/pythonEnv.ts`); never `path.join(dir, ".venv", "bin", "python")`
inline — that broke every Windows plugin install. A test for any
interpreter-path change stubs `process.platform` to both `win32` and `darwin`.

## Persistence: pick the mechanism deliberately

Don't default to VS Code configuration because it's familiar: internal,
dialog-remembered defaults do not belong in `settings.json`.

```mermaid
flowchart TB
    start{"New persisted state"} --> q1{"Should a user see and<br/>edit it in Settings?"}
    q1 -->|yes| cfg["**VS Code configuration**<br/>settingsRegistry.ts + extensionConfig.ts<br/>then npm run generate:settings-schema"]
    q1 -->|no| q2{"Must it survive<br/>a reload?"}
    q2 -->|no| mem["**In-memory only**<br/>EditorState<br/>never webview getState/setState"]
    q2 -->|yes| q3{"Large or structured?<br/>cache, index, snapshot"}
    q3 -->|yes| file["**JSON file on disk**<br/>under getGlobalStorageRoot()<br/>core/graph/storagePaths.ts helpers"]
    q3 -->|no| gs["**context.globalState**<br/>bookkeeping, migration flags,<br/>remembered dialog defaults, MRU lists<br/>see services/iconPickerState.ts"]

    classDef pick fill:#e8f4fe,stroke:#155DFF
    class cfg,mem,file,gs pick
```

- Webview `getState()`/`setState()` **must not** be used for new state.
- Settings are declared once in `config/settingsRegistry.ts`;
  `package.json`'s `contributes.configuration` is generated from it.
  `lint:arch` fails on drift (`settings-registry-parity`) and on any
  `getConfiguration(SECTION)` call outside `config/extensionConfig.ts`
  (`config-bypass`).
- `globalState` values are sanitized on read: drop anything the current code
  can't parse (see `shared/iconPickerState.ts`).
- **The Flow home** (`getFlowHomeDir()`, `core/graph/storagePaths.ts`) is the one
  per-user folder: `~/Library/Application Support/.flow`, `%LOCALAPPDATA%\.flow`,
  `$XDG_DATA_HOME/.flow`. Plugins, plugin runtimes, the editor context and graph
  storage (`getGlobalStorageRoot()` = `<home>/storage`, honours
  `FLOW_STORAGE_ROOT_OVERRIDE`) all derive from it. It's deliberately not
  `globalStorageUri` (shared by every editor) and not `~/Documents`. Derive new
  per-user paths from it.
- Credentials go in `SecretStorage`, never in settings or files.

## Knowledge graph

**The on-disk format is JSON, not SQLite** (ADR 0003, final). `graph.json` and
`search.json` live in `<flow home>/storage/<workspace-name>/` and are
read directly by AI agents, with no driver. Writes are atomic
(`.tmp` + rename). The _in-process_ representation is a sql.js (WASM SQLite)
database with real foreign keys (ADR 0003). `better-sqlite3` is a native addon
(Node ABI breakage) and stays banned. sql.js is WASM, so it does **not** reopen
that ban.

`graph.json` shape (`GraphSnapshot` in `core/graph/types.ts`, version
`GRAPH_SCHEMA_VERSION` in `core/graph/graphJsonCodec.ts`):

```json
{
  "meta": {
    "version": 8,
    "generator": "Flow",
    "workspace": "...",
    "generated": "ISO date",
    "documentCount": 0,
    "linkCount": 0,
    "brokenLinkCount": 0,
    "tagCount": 0,
    "orphanCount": 0,
    "ambiguousLinkCount": 0
  },
  "documents": {
    "relative/path.md": {
      "title": "...",
      "hash": "...",
      "indexed": "ISO date",
      "tags": ["tag1"],
      "tagSources": { "tag1": "inline | frontmatter" },
      "properties": { "key": "value" },
      "outgoing": [
        {
          "to": "rel/target.md | null",
          "target": "Title",
          "linkType": "wikilink | markdown",
          "text": "ctx",
          "line": 5
        }
      ],
      "incoming": [{ "from": "rel/source.md", "text": "ctx", "line": 3 }]
    }
  },
  "tagIndex": { "tagname": ["rel/path.md"] },
  "orphans": ["rel/isolated.md"],
  "brokenLinks": [
    {
      "from": "...",
      "target": "...",
      "line": 0,
      "text": "...",
      "reason": "missing-file"
    }
  ],
  "ambiguousLinks": [
    {
      "from": "...",
      "target": "...",
      "line": 0,
      "text": "...",
      "candidates": [],
      "chosen": "..."
    }
  ]
}
```

`search.json` holds `{ version, documents: { path: { body, chunks[] } } }`.

Already computed. Don't recompute these:

- **Broken links** = `brokenLinks[]`, each with a `reason` (`missing-file` /
  `missing-heading` / `unresolved-wikilink`). Not `outgoing[].to === null`,
  which also covers links to images and other files that exist.
- **Backlinks** = `documents[path].incoming[]`.

Where a query goes: over the **persisted** graph → `src/core/graph/queries/`
(served by the LM tools); over the host's **live**
database → `src/features/flow/`. Four rules have exactly one implementation,
shared by the editor, the host index, Link Guardian and the AI tools
(ADR 0003). Call them; never re-derive them:

| Rule                                                                     | Module                                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Which note a `[[name]]` / doc identifier means (ambiguity, nearest wins) | `shared/noteResolution.ts` `resolveNote`                                            |
| Whether a link is broken and why; ambiguous wikilinks                    | `core/graph/linkHealth.ts` (`GraphDatabase.getLinkHealth()`)                        |
| Workspace search                                                         | `core/graph/searchIndex.ts` `GraphSearchIndex.search`                               |
| Semantic search (embeddings, RRF with keyword search; ADR 0003)          | `core/graph/queries/semantic.ts` `semanticSearch`; host `services/semanticIndex.ts` |
| Tag comparison and counts                                                | `core/graph/tags.ts`                                                                |

Host-side entry points: `features/flow/index.ts` (`resolveWikilinkPath()`,
`getWikilinkBacklinks()`); persisted-graph loading: `core/graph/`
(`createSnapshotCache()`, `resolveDoc()`, `findDocs()`).

## Editor extensions

The custom Markdown-syntax extensions on top of CommonMark. Base from
StarterKit (`webview/core/editorExtensions.ts`), not listed: bold, italic,
strike, inline code, paragraph, heading h1–h6, blockquote, hardBreak. Lists,
links, code blocks, tables and task lists come from separately configured
packages (ListKit, custom `Link`, `CodeBlockLowlight`, custom `Table`); their
syntax is still standard CommonMark/GFM.

| #   | Extension                        | Kind               | Local markdown/HTML syntax                                                        | Source                                                                                         |
| --- | -------------------------------- | ------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Tables (custom)                  | Node               | GFM pipe tables                                                                   | `editorExtensions.ts` (extends `@tiptap/extension-table`)                                      |
| 3   | GitHub Alerts                    | Node               | `> [!NOTE]`/`[!TIP]`/`[!IMPORTANT]`/`[!WARNING]`/`[!CAUTION]`                     | `extensions/githubAlerts.ts`                                                                   |
| 4   | Wikilinks                        | Node               | `[[id]]`, `[[id\|alias]]`, `![[id]]`                                              | `extensions/WikilinkNode.ts`, `WikilinkSuggestion.ts`                                          |
| 5   | LinkedContent (fenced embeds)    | Node               | Fenced block (inline mode); `[name](path.ext)` line (external mode)               | `extensions/LinkedContentNode.ts`, `linkedContentExternalParser.ts`                            |
| 6   | Mermaid                          | Node               | ` ```mermaid ` fence                                                              | `extensions/mermaid.ts`                                                                        |
| 7   | BPMN                             | Node               | ` ```bpmn ` fence (BPMN XML)                                                      | `extensions/bpmn.ts`                                                                           |
| 13  | Table of Contents                | Node               | ` ```toc ` fence (`level: N`); content computed, not stored                       | `extensions/toc.ts`                                                                            |
| 14  | Text color                       | Mark               | `<span style="color: …">`                                                         | `extensions/textColor.ts`                                                                      |
| 15  | HTML comment preservation        | Node               | `<!-- … -->`, inline or block                                                     | `extensions/htmlComment.ts`                                                                    |
| 16  | Generic HTML preservation        | Node               | Any other raw tag (e.g. `<kbd>`, `<sup>`, raw `<table>`) verbatim                 | `extensions/htmlPreservation.ts`                                                               |
| 17  | Task lists (GFM)                 | Node               | `- [ ]` / `- [x]`                                                                 | Stock `TaskList`/`TaskItem`; `extensions/taskItemClipboardFix.ts` fixes a clipboard bug only   |
| 18  | Ordered-list start number        | Attr               | `5. item`                                                                         | `extensions/orderedListMarkdownFix.ts`                                                         |
| 19  | Blank-line placeholders          | Node (internal)    | Preserves 3+ consecutive blank lines                                              | `extensions/blankLinePlaceholder.ts`                                                           |
| 20  | Space-friendly image paths       | Behavior           | `![alt](path with spaces.png)`                                                    | `extensions/spaceFriendlyImagePaths.ts`                                                        |
| 21  | Indented-image code block        | Behavior           | 4-space-indented all-image "code blocks" become image nodes                       | `extensions/indentedImageCodeBlock.ts`                                                         |
| 22  | Custom Image                     | Node               | `![alt](src)`; when resized, `<img src width height>`                             | `extensions/customImage.ts`                                                                    |
| 23  | Link (custom)                    | Mark               | `[text](url)`; wraps space-containing URLs in `<…>` on save                       | `editorExtensions.ts`                                                                          |
| 24  | Highlight                        | Mark               | `<mark>text</mark>` only (`==text==` tokenizer disabled)                          | `@tiptap/extension-highlight`                                                                  |
| 26  | Panels (`displayMode: "panels"`) | Attr on `Table`    | `::: panels` fence around an ordinary GFM table                                   | `extensions/panelsTableWrapper.ts`, `panelsCellDecorations.ts`, `panelsCommands.ts` (ADR 0008) |
| 27  | Local note link                  | Node (inline atom) | `[text](note.md)` whose target is a local `.md`/`.markdown`/`.mdx`/`.mkd`/`.mkdn` | `extensions/MarkdownFileLinkNode.ts`                                                           |

Gaps in the numbering are retired extensions; the matrix below uses the same
numbers. Every live spreadsheet and drawing is a `LinkedContentNode` with
`format: "spreadsheet"` / `"drawing"`. Frontmatter is edited in the Properties
tab, not a node. Raw `<sup>`/`<sub>` is kept by #16.

**Parse/serialize fixes with no syntax of their own:** `paragraphMarkdownFix.ts`
(keeps image-only paragraphs wrapped), `softLineBreaks.ts` (single newline =
soft or hard break, per `markdown.collapseSoftLineBreaks`),
`footnotePreservation.ts` (keeps `[^1]` references and definitions verbatim as
raw-HTML atoms; not rendered as footnotes).

**Save path keeps untouched source (ADR 0005):** every full load goes
through `setMarkdownContentWithoutHistory`, which records a block source map
(`webview/utils/blockSourceMap.ts`); `getEditorMarkdownForSync` writes each
unchanged top-level block as its original slice and serializes only changed
ones, and `DocumentSync.applyEdit` replaces only the changed range
(`shared/minimalTextEdit.ts`). Load Markdown into the editor through
`setMarkdownContentWithoutHistory`, never a bare `setContent`, or the next
save falls back to serializing every block. A new block extension needs no
work here: a block whose slice does not re-parse to the same node makes the
map unavailable and the save serializes every block.

**Pure UI/UX, no syntax** (outside export-fidelity scope):
`aiExplainExtension.ts`, `aiExplainPanel.ts`, `blockGapIndicator.ts`,
`CommandRegistry.ts`, `customImageMessagePlugin.ts`,
`findAndReplace.ts`, `HashtagDecoration.ts`, `imageBoundaryNav.ts`,
`agentReview.ts` (agent edit review decorations, spec 142),
`imageUploadPlugin.ts`, `tableCellAttributes.ts`,
`spellCheck.ts`, `tabIndentation.ts`, `codeBlockShikiWithUi.ts`.

A new node or mark goes in `src/webview/extensions/<name>.ts`, exports
`plugin: TipTapPlugin`, is placed in its ordered segment in
`webview/extensions/index.ts` (the complete, ordered list of custom extensions),
and ships with a markdown round-trip test ([RECIPES.md](RECIPES.md) § TipTap node or mark).

## Export fidelity

Every syntax extension must survive PDF/DOCX export. **A node or mark with no
matching case is silently dropped, not an error.**

```mermaid
flowchart TB
    md[("Local .md file")] -->|"remark-parse / per-extension parseMarkdown"| pm["ProseMirror JSON<br/>live editor state"]
    pm --> w1["walker.ts walkPmNode()"]
    w1 --> reg{"node type in<br/>extensions/registry.ts?"}
    reg -->|yes| dyn["extension's own visitHtml"]
    reg -->|no| sw["hand-written switch case"]
    sw -->|"no case at all"| drop["visitUnknown<br/>SUBTREE SILENTLY DROPPED"]
    dyn --> hr["htmlRenderer.ts"]
    sw --> hr
    hr --> pdfdocx["HTML to PDF / DOCX"]
    pm --> marks["marks via applyMarksHtml in markUtils.ts"]
    marks -->|"no case for a mark"| mdrop["MARK SILENTLY DROPPED"]
    classDef bad fill:#ffe9e9,stroke:#D32F2F
    class drop,mdrop bad
```

| Dispatch point                        | Failure mode if your node/mark is missing                              |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `walker.ts` (`walkPmNode`'s `switch`) | Whole subtree, including children, silently dropped via `visitUnknown` |
| `htmlRenderer.ts` (`NodeVisitor`)     | Each `visitX` decides how much of the node's data survives             |
| `markUtils.ts` (`applyMarksHtml`)     | Mark silently dropped                                                  |

`walkPmNode` is partly registry-driven: a node registered in
`features/documentSerializer/extensions/registry.ts` dispatches to its own
`visitHtml` method instead of a hand-written `case`. Prefer registering over
adding a `case`. `lint:arch`'s `mark-parity` rule warns when a renderer
re-implements mark cases outside `markUtils.ts`.

## Before you build X, use Y

| Before building…                                                                  | Use this                                                                                                                                                                                     | Source                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A log line or failure record (host)                                               | `logInfo` / `logWarn` / `logError(scope, msg, { toast? })`                                                                                                                                   | `core/logger.ts`                                                                                                                                                            |
| A long-running host operation / subprocess                                        | `startLongRunningOperation()` (status bar + output log + terminal toast with **Open Output**); pass `runProcess`'s `onLog` to `operation.log` (§ Long-running operations)                    | `core/longRunningOperation.ts`, `core/graph/uvRuntime.ts` (`runProcess`; host wrapper `services/uvRuntime.ts`), `features/plugins/pluginOutput.ts`                          |
| Startup wiring for a feature                                                      | a `FeatureActivator`                                                                                                                                                                         | `core/featureActivator.ts`                                                                                                                                                  |
| A toolbar / slash / menu / shortcut action                                        | an `EditorCommand`, referenced by id                                                                                                                                                         | `webview/core/editorCommands.ts`                                                                                                                                            |
| A host-machine prerequisite check                                                 | `registerDoctorCheck()`                                                                                                                                                                      | `services/doctorChecks.ts`                                                                                                                                                  |
| A webview modal (form, info, choice)                                              | `DialogSystem.openForm(options)` (handle) or `DialogSystem.form(options)` (promise)                                                                                                          | `webview/core/dialogSystem.ts`, options in `webview/core/dialogForm.ts`                                                                                                     |
| A webview yes/no confirmation                                                     | `DialogSystem.confirm({ title, message, confirmLabel, destructive? })`                                                                                                                       | `webview/core/dialogSystem.ts`                                                                                                                                              |
| Opening a Flow panel or custom-editor chrome                                      | `openFlowPanel` / `attachFlowPanel` / `flowWebviewOptions` (options, shared chrome, link routing; `attachFlowPanel` registers the theme hook via `registerFlowPanel`) and `webviewHtml({ assets, init, csp })` | `editor/flowPanel.ts`, `services/flowThemeBroadcaster.ts`, `editor/webviewShell.ts` |
| Adding a diagram modeler format (BPMN / DMN / Form)                               | `modeler` descriptor in `shared/diagramFormats.json` + `npm run generate:diagram-registry`, then the engine adapter under `webview/<id>-panel/` and shared `MODELER_*` messages              | `editor/modelerPanel.ts`, `handlers/modelerHandler.ts`, `shared/payloads/modelerPayloads.ts`; recipe: [RECIPES.md](RECIPES.md) § Diagram modeler format (BPMN / DMN / Form) |
| Zoom, fit or find in a panel                                                      | PanelShell zoom/fit slots with `panelZoom.ts`; the shared find bar from `panelFindBar.ts`                                                                                                    | `webview/core/panelZoom.ts`, `webview/core/panelFindBar.ts`                                                                                                                 |
| A host terminal success with nothing to click through to                          | `flashSuccess(message)`: green status item for 5s, click opens the Flow log (ADR 0017)                                                                                                       | `core/notifications.ts`, `core/successFlash.ts`                                                                                                                             |
| A host success toast with a follow-up action                                      | `showSuccessWithActions()`                                                                                                                                                                   | `features/notifications.ts` (re-exports `core/notifications.ts`; core/services import from there)                                                                           |
| A host error toast from a caught error                                            | `showError(err, prefix?)`                                                                                                                                                                    | `features/notifications.ts`                                                                                                                                                 |
| A host modal yes/no confirmation                                                  | `confirmModal()`                                                                                                                                                                             | `features/notifications.ts`                                                                                                                                                 |
| Multi-step host progress                                                          | `startLongRunningOperation()` (uses `createStatusBarProgress()` internally)                                                                                                                  | `core/longRunningOperation.ts`, `core/statusBarProgress.ts`                                                                                                                 |
| A persistent status bar indicator                                                 | `updateFlowStatus(slice, patch)`, rendered by the shared Flow status bar; never `createStatusBarItem`                                                                                        | `services/flowStatusState.ts`, `features/flowStatusModel.ts`, `webview/shared/flowStatusbar.ts`                                                                             |
| Theme switching or theme chrome on a webview                                      | the shared Flow status bar/picker (only an `applyFlowTheme` + `UPDATE_SETTING` pair, never a second control)                                                                                 | `webview/shared/flowStatusbar.ts`, `webview/shared/flowTheme.ts`                                                                                                            |
| A Flow Home section                                                               | a pure model builder in `features/home/` plus an action id (ADR 0017)                                                                                                                        | `features/home/homeRows.ts`                                                                                                                                                 |
| The webview running a VS Code command                                             | `runHostCommand(id)` with `id` on `HOST_COMMAND_ALLOW_LIST`                                                                                                                                  | `webview/core/hostCommands.ts`, `shared/payloads/hostCommandPayloads.ts`                                                                                                    |
| A colored inline status line                                                      | `<InlineStatus tone=…>` / `createInlineStatus`                                                                                                                                               | `webview/components/InlineStatus.tsx`, `webview/core/uiDomFields.ts` (DOM)                                                                                                  |
| A "this failed" message with Retry                                                | `<InlineError>`                                                                                                                                                                              | `webview/components/InlineError.tsx`                                                                                                                                        |
| A settings button running an async action                                         | `<AsyncActionButton idleLabel busyLabel busy>`                                                                                                                                               | `webview/chrome/settings/AsyncActionButton.tsx`                                                                                                                             |
| A spinner                                                                         | `<Spinner>` / `createSpinner()` (`.ui-spinner`)                                                                                                                                              | `webview/components/Spinner.tsx`, `webview/core/uiDomButtons.ts`                                                                                                            |
| A context menu / React toolbar menu / typeahead field                             | `openContextMenu` / `Menu` / `createCombobox` — three on purpose ([DESIGN.md](DESIGN.md) § 7)                                                                                                | `webview/core/uiDomContextMenu.ts`, `webview/components/Menu.tsx`, `webview/core/uiDomCombobox.ts`                                                                          |
| A read-only markdown surface                                                      | `.md-prose` (`marked()` output)                                                                                                                                                              | `webview/core/mdProse.css`                                                                                                                                                  |
| HTML escaping                                                                     | `escapeHtml`                                                                                                                                                                                 | `webview/utils/escapeHtml.ts`, `documentSerializer/renderers/markUtils.ts`                                                                                                  |
| A message from an unknown error                                                   | `toErrorMessage()`                                                                                                                                                                           | `shared/errorUtils.ts`                                                                                                                                                      |
| Opening the host's agent with a prompt                                            | `askHostAgent(request)`                                                                                                                                                                      | `services/hostAgent.ts`                                                                                                                                                     |
| An LLM call                                                                       | Hand off to the host agent first (§ AI: hand off to the host agent); the built-in provider only for one-shot transforms when the user enabled one                                            | `features/llm/providerFactory.ts`                                                                                                                                           |
| A knowledge-graph query                                                           | § Knowledge graph                                                                                                                                                                            | `core/graph/`, `features/flow/index.ts`                                                                                                                                     |
| Checking a Mermaid chart, Excalidraw drawing or OpenFlowKit diagram (agent tools) | `checkDiagram`, `mermaidFenceIssues`, `summarizeDrawing`, `drawingSvg`; the parser via `loadMermaidParser(bundleDir)` (ADR 0019)                                                             | `core/graph/diagrams.ts`, `core/graph/queries/diagrams.ts`                                                                                                                  |
| A text diagram card (preview, split editor, toolbar actions) in the webview       | `textDiagramCard`; Mermaid and OpenFlowKit both use it                                                                                                                                       | `webview/extensions/textDiagramCard.ts`                                                                                                                                     |
| Laying out, checking, converting or drawing an OpenFlowKit (`ofk`) diagram        | `loadOfkEngine(bundleDir)` (ADR 0020); never import the package elsewhere                                                                                                                    | `core/graph/ofkEngine.ts`                                                                                                                                                   |
| Finding fenced code blocks (language, lines, body) in raw Markdown                | `findFencedBlocks`                                                                                                                                                                           | `shared/markdownCode.ts`                                                                                                                                                    |
| A typed in-process event (host)                                                   | `eventBus`                                                                                                                                                                                   | `core/eventBus.ts`                                                                                                                                                          |
| A per-user folder or file                                                         | `getFlowHomeDir()`                                                                                                                                                                           | `core/graph/storagePaths.ts`                                                                                                                                                |
| A venv interpreter path                                                           | `getVenvPythonPath()`                                                                                                                                                                        | `features/plugins/pythonEnv.ts`                                                                                                                                             |
| A JSON cache file                                                                 | `readJsonCacheFile()` / `writeJsonCacheFile()`                                                                                                                                               | `core/graph/storagePaths.ts`                                                                                                                                                |
| A Markdown syntax check                                                           | `lintMarkdown(text)`                                                                                                                                                                         | `services/markdownSyntax/markdownLinter.ts`                                                                                                                                 |
| Diagram-panel save/cancel routing                                                 | `registerPanelSaveCancelDispatcher()`                                                                                                                                                        | `editor/panelDispatcher.ts`                                                                                                                                                 |
| A media-path config panel                                                         | `buildMediaPathPanel()`                                                                                                                                                                      | `webview/features/image/mediaPathPanel.ts`                                                                                                                                  |
| A font-family CSS stack                                                           | `FONT_STACKS`                                                                                                                                                                                | `webview/shared/fontStacks.ts`                                                                                                                                              |
| Showing or undoing what an external write changed                                 | The agent edit review: the queue's `apply(md, { baseline })` hands the snapshot to `installAgentReview`; block diff and merge in `agentReviewDiff.ts`, never a second diff viewer (ADR 0016) | `webview/core/agentReviewController.ts`, `webview/extensions/agentReview.ts`                                                                                                |
| The `window.vscode` accessor                                                      | `getVscodeApi()`, `postVsCodeMessage()`                                                                                                                                                      | `webview/utils/vscodeApi.ts`                                                                                                                                                |
| A `:::`-fenced wrapper around an existing node                                    | `markdownTokenizer` + `blockTokens()` recursion with `containerFence.ts`'s depth-counted matcher (ADR 0008)                                                                                  | `extensions/panelsTableWrapper.ts`, `utils/containerFence.ts`                                                                                                               |
| An icon chooser                                                                   | `showIconPicker(anchor, { sets?, context?, current?, allowRemove?, onSelect, onRemove? })`; pass a `context` so it remembers its tab + weight                                                | `webview/utils/iconPicker.ts`                                                                                                                                               |
| Rendering an icon from a stored id                                                | `renderIcon(id, className?)` (sync, never throws)                                                                                                                                            | `webview/core/iconSets.ts`                                                                                                                                                  |
| Parsing/formatting an icon id or `:icon[…]:` shortcode                            | `parseIconId` / `formatIconId` / `parseIconShortcode` / `formatIconShortcode`                                                                                                                | `shared/iconRef.ts`                                                                                                                                                         |
| A large static dataset in the webview                                             | generated JSON under `dist/` + host-injected `window.*BaseUri` + lazy, cached, de-duplicated `fetch` (ADR 0007)                                                                              | `scripts/lib/iconAssets.js`, `webview/core/iconSets.ts`                                                                                                                     |

Icon ids: `check` (codicon) or `set:name` (`ph:rocket-bold`); in Markdown
`:check:` / `:icon[ph:rocket-bold]:`. Sets: `codicon`, `ph`, `fa6-solid`,
`fa6-regular`, `fa6-brands`, ordered everywhere by `ICON_SET_DISPLAY_ORDER`.

`escapeHtml`, `escapeXml` and `debounce` may not be re-declared outside their
canonical files (`lint:arch` `duplicate-utility-ban`). Every `(window as any)`
cast in `src/webview/` must target a property declared on the `Window` in
`src/globals.d.ts` (`window-global-allowlist`). **Three similar existing functions →
extract and share.**

The highest-frequency helpers, exact signatures (no need to open the source):

```ts
showSuccessWithActions(message: string, ...actions: string[]): Thenable<string | undefined>
showWarningWithActions(message: string, ...actions: string[]): Thenable<string | undefined>
showError(error: unknown, prefix?: string, ...actions: string[]): Thenable<string | undefined>
confirmModal(message: string, confirmLabel: string, opts?: { severity?: "info" | "warning" }): Promise<boolean>
toErrorMessage(error: unknown): string
logError(scope: string, message: string, opts?: { toast?: boolean }): void

DialogSystem.openForm(options: DialogFormOptions): DialogFormHandle  // { dialog, result: Promise<FormValues | null>, close(), revalidate() }
DialogSystem.form(options: DialogFormOptions): Promise<FormValues | null>
DialogSystem.confirm(o: { title; message; confirmLabel; destructive?; cancel? }): Promise<boolean>
// DialogFormOptions: title, mode?, fields?, body?, primary?, secondary?, cancel?, destructive?, size?, onSubmit?, validate?, pendingLabel?
// Escape and Cancel resolve null; backdrop click does nothing; onSubmit rejection keeps the dialog open with the message
```

Existing code that bypasses these helpers (direct `vscode.window.show*Message`,
hand-styled status spans) is adoption debt, not a pattern to copy; fix it if
you are already in the file. `lint:arch` `show-message` fails a new direct call
and keeps the older files in a shrink-only baseline.

## AI: hand off to the host agent

Flow runs inside VS Code, which has its own agent. New AI work
gives that agent context and tools; it doesn't add a chat or an agent loop.

- **Tools:** the `flow_*` tools in `features/llm/languageModelTools.ts`, over
  `core/graph/`; write tools confirm first
  ([RECIPES.md](RECIPES.md) § Add a flow_* tool (LM), ADR 0016).
- **Hand-off:** `askHostAgent()` (`services/hostAgent.ts`, spec 129) opens the host's agent with a prompt and
  files (RECIPES.md § Host agent hand-off); don't build an alternative.
- **Built-in AI** (`llmProvider`: Disabled by default, Copilot or Ollama) is for
  one-shot transforms only (Refine, Quick prompts); every AI surface hides while
  it is Disabled (ADR 0016, `requires` in `shared/editorCommandMeta.ts`).
