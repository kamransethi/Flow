# Changelog

---

## [Unreleased](https://github.com/kamransethi/Flow/compare/v2026.12.3101...HEAD)

_Nothing yet._

---

## [2026.12.3101](https://github.com/kamransethi/Flow/compare/v2026.12.2701...v2026.12.3101) — 2026-12-31

### Added

- `flow doctor` (also `flow_doctor` on MCP and LM tools) diagnoses the local Flow environment in one read-only table: Flow CLI version and PATH resolution, Node.js >= 22, git, `mmdc`, `d2`, `dot`, `draw.io`, Excalidraw CLI, LibreOffice, Chrome/Chromium/Edge and workspace/vault detection, each with version/path, what it enables and exact install or repair commands for macOS, Windows and Linux. `--json` returns a stable versioned report (`schemaVersion: 1`) with per-OS fixes and the [diagram tools](https://kamransethi.github.io/Flow/docs/ai/diagram-tools) one-line installer links. Exit `0` when core checks pass (missing optional tools only warn), `1` when Flow CLI, Node or git fails; it never installs tools and has no `--fix`. Settings Doctor and `flow doctor` now share one vscode-free detection core (Node, cache and Chrome detection refactored onto it).
- One canonical tool registry (`src/shared/toolRegistry.ts`) for Flow's agent surfaces: 28 capabilities with one name stem each (CLI kebab commands, MCP/LM `flow_*` tools), one model-grade description, one input schema, hints and explicit surface waivers; the CLI help, MCP `tools/list`, LM catalog/`package.json` contributions and the generated agent-tools docs listing all derive from it. Parity went up everywhere: LM gains `suggest_links`, `add_related_link`, `update_note` and `append_note`; every write accepts `dry_run`/`--dry-run`; review comments gained a vault-wide grouped mode and the full action contract on every surface; `validate_markdown`, `validate_diagram`, `get_diagram`, `search_icons` and `diagram_syntax` now work on CLI and MCP; `find_issues` has `broken_links`, `isolated_docs`, `unlinked_docs` and `diagrams` on all surfaces; `create_note` takes unified content/template/type inputs; `vault_overview include: ["context"]` folds in AGENTS.md instructions, the folder map and recently changed docs. Deleted the old Tolaria duplicate MCP names and legacy CLI/LM aliases with no shims.
- Copilot Chat in VS Code can use Flow MCP through the contributed MCP server definition provider; **Flow: Connect agents (MCP)** gained Factory AI (`~/.factory/mcp.json`) and Devin Desktop (`~/.config/devin/mcp_config.json`) beside Claude Code, Cursor, OpenCode and the generic config.
- Build-output folders (`dist/`, `out/`, `build/`) are excluded from vault indexing on every surface, not just Link Guardian.

- Flow Sheets (`Flow: Open Flow Sheets`): an ephemeral IronCalc sheet generated from the knowledge-graph index with typed frontmatter properties, link property-key provenance, Team/Mine/Needs my decision/Blocked/Due this week/Unassigned presets, conditional formatting, read-only derived cells, Flow-owned mapped-cell editing with mtime conflict stops and exact-byte undo, a dedicated `flow.sheet.identity` setting with the Use Git name helper, and labelled snapshot CSV export. Notes and frontmatter remain the source of truth.
- Properties History now offers **Restore this version** on each of the last 10 commits: restoring writes that version's content as a new working change after a safety snapshot and never rewrites history. Share recovery (**Undo last share** plus plain-language Save & share / Get latest recovery plans) ships behind the opt-in `flow.home.share.enabled` feature flag.
- Diagram inserts are available from the slash menu, block menu, toolbar and Command Palette for **OpenFlowKit canvas**, **D2**, **Graphviz DOT** and **Draw.io** (`drawio` fences render through the `draw.io` CLI).
- Flow Home is now always available from the Activity Bar — the `flow.home.enabled` feature flag and Beta labelling are gone (the setting remains declared, deprecated and ignored, so existing `settings.json` files stay valid). The panel is one scrolling stewardship-cockpit column with no tabs: Share status and card (in plain English), tier-1 **Inbox** (unresolved review comments and broken links, badge and clear-to-zero), **Pipeline** (fixed `status` frontmatter property, discovered values, semantic and hash-fallback colours, no pipeline settings), **Docs** mini sheet (cap 8, Title and Status, Owner at 320px and wider, no date column, status pill writeback through Flow Sheets with conflict message and undo, **Open full sheet**), Continue and This note. Get started, Create and Workspace health are removed; no map, tier 2 or LIVE activity.

### Changed

- The public README and documentation site no longer credit the upstream project; the required MIT copyright and permission notice remains in [THIRD_PARTY_LICENSES.md](https://github.com/kamransethi/Flow/blob/develop/THIRD_PARTY_LICENSES.md).
- Share in Flow Home and the skills marketplace are hidden behind off-by-default hidden feature flags: `flow.home.share.enabled` gates the Share strip/card and automatic Home remote checks, and `flow.skills.marketplace.enabled` gates the Skills library entry and `flow.skills.*` palette commands.
- Diagram file viewers (`.mmd`, `.d2`, `.dot`, `.gv`) no longer repeat visible Zoom/Fit/Edit source actions in the `More actions` menu: the overflow trigger appears only when an action actually folds, and the menu lists only folded actions. `.ofk` files now open in the same preview-first viewer shell as Mermaid/D2/Graphviz — rendered preview first, **Edit source** toggle, zoom/fit, shared status bar, view picker when a diagram has views and a readable problems list — instead of the old split-pane editor.
- Primary actions share one blue, white-semibold button with the shared font and icon system: **Edit source**, **Apply to note**, dialog primary actions and PPTX **Present** match. Destructive actions across buttons, icon buttons and menus now use the shared red-tinted, red-bordered danger pattern with a matching red icon instead of red text alone; only a destructive confirmation's final button is solid red.
- Panel headers across PDF, Office viewers, XLSX, HTML outline, graph, diagram viewers and BPMN/DMN/Form now fit their own width: one title (ellipsis + tooltip), no repeated filename, page inputs keep a usable floor, and actions fold into a single `⋯` menu by priority tier while Save/Apply, Present and the trigger stay visible. Releasing a split pane no longer overlaps or clips header controls; Flow Sheets stays on the next wave.
- The agent tools and CLI docs page is now the canonical generated capability listing (table, per-capability inputs, examples, safety and exit codes) with hand-written install matrix, recipes and safety notes; the CLI guide keeps install, PATH and troubleshooting and links in.
- Every Flow LM tool (24) and MCP tool (24) now declares all four tool hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) from one shared preset module; MCP `tools/list` emits them as `annotations`. Hints are metadata only and change no tool behaviour.
- Three-machine development sync is now a repo rule (`AGENTS.md`): `session:start` fetches `origin/develop` and warns when a clone is ahead, behind or dirty, git hooks are stored executable so Unix clones stay clean after `npm ci`, and Linux E2E runs find VS Code at `/opt/vscode/code`.

- The 2D Knowledge Graph now opens with the **Constellation Bloom** Canvas2D engine (direct `d3-force`, no `force-graph` wrapper): folder constellations on a ring around a golden tag hub, a clustered bloom entrance with `Refresh`, Foam-style hover/selection focus with curved blue/amber arcs and travelling particles, pointer tooltip, alive spring drag, a persisted **Reduced motion** setting, and a 1k+ vault label strategy. The engine loads lazily from a versioned bundle on first 2D/Folders open: `graph.js` shrinks from 975,774 B to 915,192 B, while Folders depth rings, the 3D renderer, search, detail card and PNG export keep working.
- Markdown notes load Mermaid only when a note uses it, reuse cached editor assets instead of downloading them again on every tab, and release hidden editor tabs from memory while restoring scroll, selection, unsaved changes and undo/redo history when you return. Plain notes now load about 5.5 MB less JavaScript.
- The Get started walkthrough is rewritten in plain English and matched to the current editor, Flow Home, knowledge-graph and AI settings labels.

### Fixed

- **Apply to note** from the drawing, spreadsheet and BPMN/DMN/Form editors now reaches the note again: those editors open beside the note so the Markdown editor webview stays alive to receive the saved content (follow-up to the hidden-tab memory release). Converting a Mermaid diagram to a drawing works end to end again.
- Opening the feature tour now lands on the tour's README.md open in the Flow editor in the new window, including when the tour window is already open; reopening the tour folder later does not force README open again (spec 262).
- Page view page cards carry one elevation shadow again with the date/read-time/pills meta row inside the top of the first page, aligned with the Properties panel top; page numbers sit bottom-center inside each numbered page when the note contains `\newpage`, while a note with no `\newpage` token stays one unnumbered card with no pagination marks or gaps. `\newpage` gaps stay flat with no extra shadowed panel bands, and the toolbar stays flat (spec 261).
- GitHub alerts (Note, Warning, Caution and the other types) keep their tint fill and hue border inside the Page-view page lines instead of turning into plain page blocks (spec 259).
- OpenFlowKit canvas **Apply to note** now writes back to the originating diagram: a `/canvas` inserted from a saved note opens the canvas beside the note, flushes pending canvas edits (including an immediate click after adding a shape), saves the latest shape JSON into the linked `.openflow.json` file, clears the tab dirty state, and no longer warns "This canvas was not opened from a diagram in a note."; the canvas top bar's Apply to note button now uses Flow's shared blue primary-action style, Inter font and Phosphor check icon in light/dark and narrow/wide layouts (spec 258).
- Review comment cards keep their yellow highlight fill, dashed amber border and balanced left/right padding inside the Page-view page lines instead of turning white and spilling to the page edges (spec 257).
- Typing or choosing `/` review comment inside a paragraph, heading, list item or table cell now inserts the inline pill at the cursor with the surrounding text preserved; only a slash alone in an empty paragraph still becomes the block card.
- Typing `%% Author: comment %%` (or plain `%% comment %%`) inside a paragraph now turns into the inline pill immediately, with one undo restoring typed text; pasting text containing a complete comment turns only the comment span into a pill/card while surrounding pasted text stays literal, and comments stay literal in code, inline code and front matter, malformed `%%%`/unclosed text stays literal, and plain comments show their body without a fake author.
- Editing a review comment now offers a red Delete action far-left in the composer footer for both inline pills and block cards; it removes only that comment in one undoable step with no confirmation dialog (the insert composer has no Delete).
- OpenFlowKit canvas in dev builds: `build:debug` (the F5 preLaunchTask) no longer silently skips the canvas when the pinned OpenFlowKit checkout is missing — it fails with the exact fix (`npm run fetch:ofk-canvas`), unless a bundle already exists or `FLOW_SKIP_OFK_CANVAS=1` opts out; source resolution also finds the canonical clone's fetched checkout and a sibling `openflowkit` checkout, so worktree builds include the real canvas. Slash `/canvas` and **Flow: New OpenFlowKit Canvas** now refuse cleanly (nothing created or inserted, actionable warning) in a build without the bundle, and a new canvas file contains a valid empty OpenFlowKit document instead of 0 bytes that opened as a JSON error (spec 254).

- Opening a `.mmd` file now shows the Mermaid diagram preview first — with zoom and an **Edit source** toggle — exactly like `.d2` and `.dot` files, instead of plain source text. Mermaid renders from the bundled runtime, so no `mmdc` install is needed; broken source shows a readable error card and fixing it recovers the preview in place.
- Inserting a Mermaid, OpenFlowKit, D2 or Graphviz DOT diagram from the slash menu, block menu or toolbar now opens its inline source editor focused with the template selected, so typing edits the diagram; drawing, BPMN, DMN, form and Draw.io inserts land the cursor in the paragraph after the block. Previously the selection stayed inside the diagram card, collapsed to the top of the note, and typing edited the first heading.
- Page view is now on by default with automatic pagination: a long document with no frontmatter and no `---` dividers (such as README) opens as stacked, numbered pages instead of one continuous card, headings near a page bottom start the next page, and authored dividers still force a break. Opening a document never writes frontmatter; the **Page view** toggle off writes `page-view: false` to opt that document out (export included), and toggling back on removes the key, restoring the original bytes.
- Review comments now save the first author entered in the composer to `flow.review.commentAuthor` (Global) and prefill later composers; editing another comment or typing a different author never overwrites it, and a failed save shows a status notice while the comment still inserts.
- Review comments render as a warm highlight card (dashed amber border, comment icon, initials chip, foreground text) and an inline highlight pill with icon + author + comment text (long text truncated with an ellipsis, full text in the tooltip and accessible name), with no 3px alert bar or literal `%%` decorations, distinct from NOTE and WARNING alerts in light and dark themes; presentation/print still hide them.
- Typing a slash command at the start of a paragraph (or after a space mid-paragraph) with existing text after the caret now opens the slash menu; previously the following text silently vetoed the trigger and left the typed `/query` in the document as residue (Mac hand-test: `/ad` before a Sample paragraph, comment added another way with the residue still visible).
- The slash menu consumes its `/query` trigger through the dispatcher for every slash command (confirm and cancel, including `/comme` -> Add review comment), with explicit self-consumption only for commands that validate or capture an anchor first; validation rejection keeps the text and notifies.
- Validation feedback loop: `lint:specs` now requires `Surfaces`, a Journey AC, visual evidence/distinct-from and a default-state declaration for specs created after 2026-12-29 (existing specs grandfathered); escaped hand-test defects are logged in `harness/state/escaped-defects.json` with classifications and checked linked test paths.

---

## [2026.12.2701](https://github.com/kamransethi/Flow/compare/v2026.12.2401...v2026.12.2701) — 2026-12-27

### Added

- Flow installs the `flow` CLI on your user PATH automatically (with `Flow: Install flow CLI` to repair and a Doctor check), copies the bundle to a stable Flow folder refreshed on updates, and adds a launcher that uses Node.js 20+ or the editor runtime.
- Added `flow mcp` — a stdio MCP server matching Tolaria's core tool names and contracts (`search_notes`, `get_vault_context`, `list_vaults`, `attach_vault`, `get_note`, `create_note`, `update_note`, `append_to_note`) plus Flow's graph/linking tools — and **Flow: Connect agents (MCP)** to register it with consent in Claude Code, Cursor, OpenCode and a generic `mcpServers` config.
- Added `flow update-note` and `flow append-note` with atomic writes, `--content`/`--from-file`/`--stdin`, `--dry-run` and `--expected-mtime` conflict guards; `flow new-note` accepts `--content`/`--from-file`/`--stdin`/`--type`.
- `flow doc` now returns the note's raw `content` and `mtimeMs`.
- `flow --version` (and `flow -V`) prints the CLI version and build identity (`--json` returns `{ version, build }`); `flow help --help` shows the help command, and per-command help lists every working flag.
- VS Code Marketplace and Open VSX listing polish: Icon C (Knowledge wave), the display name **Flow Studio - Visual Markdown, Diagrams and Knowledge Management**, a differentiator description, 30 focused keywords, specific Programming Languages and Visualization categories, a dark brand gallery banner, Q&A linked to GitHub Discussions and free pricing.
- README adds a **Try Flow in 2 minutes** quick start and a support section with the website, GitHub Discussions/Q&A, issue reporter, security policy, changelog and a linked Markdown For Humans (concretios) credit; the upstream MIT notice is recorded in `THIRD_PARTY_LICENSES.md`.

### Changed

- Flow refreshes the installed `flow` CLI when the bundled CLI content changes even at the same extension version (installed and bundled hashes are compared alongside the version marker); unknown CLI commands and flags suggest the closest match with a usage hint and consistent error output.

- README refreshed with a feature overview, current documentation-site links, a GitHub Discussions invitation and clearer copy; package homepage now points at the documentation site.
- README now puts the [Flow website](https://kamransethi.github.io/Flow/) first directly under the lede, with VS Code Marketplace, Open VSX and GitHub links beside it, repeats website CTAs after the hero, in the CLI section, FAQ/support and Documentation footer, and links the dedicated Flow CLI guide. README website CTA links carry `?ref=readme` for GoatCounter attribution; the site's canonical URLs stay query-free. CLI auto-PATH and `flow mcp` ship in this release.
- The documentation site adds a dedicated Flow CLI guide at `/docs/ai/cli` covering `flow --version`, PATH install and repair, every read and write command, exit codes, JSON errors, MCP (`flow mcp`, **Flow: Connect agents (MCP)**, 23 tools) and troubleshooting; the agent-tools page now focuses on the 19 `flow_*` Language Model tools and links to the CLI guide.
- Docs site rewritten for an open-source audience with a dark Cupertino/Apple-style theme, a new landing page, new documentation pages, fresh screenshots and short demo videos captured from the `flow-feature-tour` workspace in Flow's dark Cupertino Crisp preset; obsolete internal content and images were removed. The site adds SEO metadata, Search Console verification and GoatCounter traffic analytics with a website privacy page.
- `flow search` works on a fresh vault without enabling `flow.indexer.fullTextSearch` in `.vscode/settings.json`; the CLI cache always stores search bodies.
- Missing or ambiguous notes in `flow doc`, `comments`, `neighbourhood`, `blast` and `suggest` now exit with code 1 while still printing their JSON result.

### Fixed

- Office viewer no longer shows a duplicate Fit button beside the zoom menu.
- About dialog hides the built-in GitHub update check unless `flow.autoUpdate.enabled` is on, reports the AGPL-3.0 license, and points the Features and AI help links at the current documentation pages.
- CLI: a fresh `flow index` reports that the index is up to date, and `flow comments` uses the same `file` key for found, missing and ambiguous notes. Errors keep exit code 1 and return stable `{ "error": ... }` JSON on stderr with `--json`.
- The `@flow` chat participant contribution now uses the name `flow`; `SECURITY.md` lists calendar-version support instead of the old 3.x table.

---

## [2026.12.2401](https://github.com/kamransethi/Flow/compare/v2026.12.2301...v2026.12.2401) — 2026-12-24

### Changed

- Flow is now licensed under the GNU Affero General Public License v3.0 (AGPL-3.0) instead of MIT. Releases before this change remain available under MIT.
- The README now describes only features that are enabled by default or on the marketplace listing; Flow Home and the GitHub auto-updater are behind feature flags and are no longer advertised.

### Fixed

- README screenshots and diagrams now load on the VS Code Marketplace and Open VSX listings again (image links point at the `develop` release branch instead of a missing `main` branch).

---

## [2026.12.2301](https://github.com/kamransethi/Flow/compare/v2026.11.1502...v2026.12.2301) — 2026-12-23

### Added

- Visual Markdown editing in VS Code: tables (insert, resize, sort, convert to panels), images (paste, drag, resize, rename), callouts and alerts, task lists, highlights and colours, Mermaid diagrams, Excalidraw drawings, OpenFlowKit diagrams, BPMN/DMN/Form modelers, PDF/Office/spreadsheet viewers and the HTML Outline editor.
- Knowledge Graph with GPU 2D and cinematic 3D views, explorer search, filters, groups, detail card and issues tray, plus Link Guardian diagnostics and fixes for broken, ambiguous and renamed links.
- Wikilinks, transclusion embeds, backlinks and a ranked wikilink picker.
- Themes: Daylight, Evening and Night modes with curated colour presets and a shared Flow status bar across document and panel surfaces.
- Presentation mode with overview, presenter view and speaker notes.
- In-file review comments (`%% Author: comment %%`) with an Inspector Review tab.
- Headless CLI (`flow`, staged as `flow-md-cli`) for querying and safely editing Flow vaults from a terminal over the shared vault engine; see the [Headless CLI guide](docs/site/07.integrations/03.cli.md).
- Automated architecture-refactor wave chain: `npm run wave:next` starts the next pending wave in a fresh OpenCode session and `npm run wave:finish -- <wave-id>` records the result and advances only on success.
- Settings pages for Editor, AI (Beta), Media, Export, Import, Index, Doctor and Quick prompts (Beta), including AI connections through the host agent or an Ollama-compatible endpoint.
- Flow Home (Beta) sidebar with Note, Workspace, Skills and Setup tabs, including the Beta Skills Library marketplace; it is hidden behind the `flow.home.enabled` feature flag (off by default).

### Changed

- Extension identity is `kamransethi.gpt-ai-markdown-editor` (Marketplace display name **Flow Markdown Editor**); marketplace, Open VSX, update-check and docs links point at `kamransethi/Flow`.
- The built-in GitHub auto-updater is disabled by default behind the `flow.autoUpdate.enabled` feature flag; VS Code Marketplace and Open VSX handle extension updates.
- Flow Home and the Skills Library marketplace entry points are hidden behind the `flow.home.enabled` feature flag until Flow Home leaves Beta. Enable it in `settings.json` to try them.
- The AI settings page is marked **AI (Beta)** and the Quick Prompts page is marked **Quick prompts (Beta)**.
- The floating selection formatting toolbar is enabled by default (Beta); turn it off with `flow.showSelectionToolbar`.
- Default media storage is now **Relative to document** with the `media` subfolder; existing explicit settings are unchanged.
- The 2D knowledge graph opens with a smooth zoom-to-fit and halo animation and follows the active Flow theme preset.

### Fixed

- Headless CLI: `.markdown` and `.htm` are indexed by default; CSS hex colours are no longer parsed as inline tags; unknown flags, invalid values and misuse are rejected; per-command help is available; list-like read commands share full totals and offsets; suggestions exclude linked notes and report ambiguity; writes validate replacements, deduplicate frontmatter/inline tags case-insensitively, preserve ambiguous YAML strings, reject malformed link syntax and report dry-run changes accurately; an implicit non-vault cwd is refused.
- Markdown round-trips preserve source content across edits, and sanitized HTML output is hardened against unsafe markup.
- Link health, Flow Home, and wikilink suggestions refresh when the initial knowledge-graph index finishes.
- Tab in a plain paragraph leaves the editor instead of focusing heading fold controls.

---
