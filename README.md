# Flow: WYSIWYG Markdown Editor for VS Code

Flow is a WYSIWYG Markdown editor for Visual Studio Code. It brings visual document editing, diagrams-as-code, Word, PowerPoint, PDF and spreadsheet viewers, a local knowledge graph, a headless CLI and optional AI agent tools into one extension. Your documents stay plain Markdown on disk, so Git tracks every change and your notes remain portable.

**🌐 [Website & live docs](https://kamransethi.github.io/Flow/?ref=readme)** · **[Install: VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)** · **[Install: Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)** · **[GitHub](https://github.com/kamransethi/Flow)**

See Flow in action — feature tour, guides, CLI reference and downloads on the website.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](https://github.com/kamransethi/Flow/blob/develop/LICENSE.md)
[![VS Code](https://img.shields.io/badge/VS%20Code-1.95%2B-2F6BFF.svg)](https://code.visualstudio.com/)
[![Docs](https://img.shields.io/badge/Docs-kamransethi.github.io%2FFlow-2F6BFF.svg)](https://kamransethi.github.io/Flow/)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-Flow%20Studio-007ACC.svg)](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-compatible-5C2D91.svg)](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)
[![Discussions](https://img.shields.io/badge/GitHub-Discussions-181717.svg)](https://github.com/kamransethi/Flow/discussions)

![Flow editor showing a visual Markdown document with alerts, panels, diagrams, tables and the Properties panel](media/readme/hero.png)

**See Flow in action:** take the [feature tour](https://kamransethi.github.io/Flow/docs/start/feature-tour?ref=readme) or browse [guides, CLI reference and downloads](https://kamransethi.github.io/Flow/?ref=readme) on the website. Questions, ideas and show-and-tell posts belong in [GitHub Discussions](https://github.com/kamransethi/Flow/discussions).

## Try Flow in 2 minutes

1. Install Flow from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor) or [Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor), or download the latest `.vsix` from [GitHub Releases](https://github.com/kamransethi/Flow/releases).
2. Open any `.md` file — Flow opens it in the visual editor automatically. Switch to the raw Markdown at any time with **Open as text**.
3. Run **Flow: Open feature tour** to explore a guided sample workspace, or follow the [feature tour](https://kamransethi.github.io/Flow/docs/start/feature-tour?ref=readme) on the website.

## Contents

- [Try Flow in 2 minutes](#try-flow-in-2-minutes)
- [Feature overview](#feature-overview)
- [Visual writing with clean source](#visual-writing-with-clean-source)
- [Office documents inside VS Code](#office-documents-inside-vs-code)
- [Diagrams as code](#diagrams-as-code)
- [Knowledge graph, links and search](#knowledge-graph-links-and-search)
- [Flow Sheets](#flow-sheets)
- [AI and agents](#ai-and-agents)
- [Git, import and export](#git-import-and-export)
- [Headless CLI and MCP](#headless-cli-and-mcp)
- [Install Flow](#install-flow)
- [Security, privacy and licensing](#security-privacy-and-licensing)
- [Frequently asked questions](#frequently-asked-questions)
- [Documentation and community](#documentation-and-community)

## Feature overview

| Area | What Flow does |
| --- | --- |
| **[Visual Markdown editing](https://kamransethi.github.io/Flow/docs/writing/writing)** | Edit formatted Markdown with a ribbon toolbar, slash menu, live tables, alerts, panels, images, code blocks and keyboard shortcuts. Open the raw Markdown whenever you need it. |
| **[Save fidelity](https://kamransethi.github.io/Flow/docs/writing/writing)** | Flow rewrites only the blocks you edit. Untouched lists, fences, reference links, HTML and line endings keep their original bytes, so Git diffs stay focused. |
| **[Diagrams and drawings](https://kamransethi.github.io/Flow/docs/diagrams/diagrams)** | Render and edit Mermaid, OpenFlowKit, BPMN, DMN, Excalidraw, D2, Graphviz and Draw.io diagrams inline or in dedicated tabs. |
| **[Office and PDF files](https://kamransethi.github.io/Flow/docs/documents/office-files)** | Open Word, PowerPoint and PDF files in read-only Flow viewers, edit spreadsheets in the Flow Spreadsheet Editor, and edit HTML page or slide text in Flow Outline. |
| **[Knowledge graph and links](https://kamransethi.github.io/Flow/docs/knowledge/knowledge-and-views)** | Index the workspace locally, browse 2D and 3D graphs, follow backlinks and wikilinks, search notes, and let Link Guardian repair or report links. |
| **[Flow Home](https://kamransethi.github.io/Flow/docs/knowledge/knowledge-and-views#flow-home)** | Open the left-panel cockpit with tier-1 Inbox, a status Pipeline and an editable Docs mini sheet. Share and the skills marketplace stay off by default behind opt-in flags. |
| **[Flow Sheets](https://kamransethi.github.io/Flow/docs/knowledge/knowledge-and-views?ref=readme#flow-sheets)** | View notes and typed frontmatter as an ephemeral sheet with Team, Mine, Needs my decision, Blocked, Due this week and Unassigned presets, safe mapped-cell editing and labelled CSV snapshot export. |
| **[AI and agents](https://kamransethi.github.io/Flow/docs/ai/ai)** | Keep AI disabled or connect VS Code's chat models or an Ollama-compatible endpoint. Use selection and document actions, image prompts, `flow_*` language model tools, a `@flow` chat participant and MCP. |
| **[CLI and automation](https://kamransethi.github.io/Flow/docs/ai/cli)** | Query and edit vaults from a terminal with the headless `flow` CLI, or connect agents through `flow mcp`. |
| **[Git and export](https://kamransethi.github.io/Flow/docs/integrations/git-and-export)** | Commit, pull and push from the toolbar, paste content from browsers or Office apps, and export to Word (`.docx`) or PDF with diagrams and tables intact. |

## Visual writing with clean source

![Typing in Flow: the slash menu inserts a callout, the toolbar formats text, and unsaved changes are tracked](media/readme/writing.gif)

- **Edit formatted text or raw Markdown.** Use **Open as text** at any time to switch between the visual editor and source.
- **Insert with the slash menu and ribbon.** Add headings, lists, tables, alerts, code blocks, diagrams, spreadsheets and panels. Format from the ribbon, the selection bar or keyboard shortcuts.
- **Edit tables in place.** Move cells with `Tab` and `Shift+Tab`, resize columns, sort and align rows, toggle headers, export CSV or convert a table into visual panels.
- **Use rich content blocks.** Write GitHub-style alerts (Note, Tip, Important, Warning, Caution), side-by-side panels with an icon picker, task lists, tables of contents, HTML comments, inline HTML (`<details>`, `<mark>`, `<sub>`, `<sup>`, `<kbd>`) and coloured status text. Alerts keep their type tint and hue border inside page lines in Page view.
- **Review comments.** Add inline or block comments as plain `%% Author: comment %%` Markdown, see them as highlighted notes or pills in the editor, and find open comments in the Review tab and Flow Home's Inbox. Your author name is saved once in `flow.review.commentAuthor`.
- **Lay out pages.** Page view stacks each note as shadowed page cards, on by default. A line containing only `\newpage` starts a new page in the editor and in Word/PDF export, while `---` stays an ordinary divider; a note with no `\newpage` stays one unnumbered card. Opt a note out with the **Page view** toolbar toggle or `page-view: false` in front matter.
- **Work with code blocks.** Get syntax highlighting, a searchable language picker, line wrapping, a copy button and automatic Mermaid rendering.
- **Manage images visually.** Paste, drag and drop, or search workspace images. Resize, rename or replace files and choose where Flow stores media.
- **Keep save output clean.** Flow writes GitHub-Flavored Markdown and preserves untouched content exactly.
- **Find and focus.** Search and replace with regex, case and whole-word options. Use inline spell check with a personal dictionary, focus mode, outline, word count and reading time.
- **Inspect properties and history.** Edit YAML front matter as fields, choose a document icon, inspect backlinks and outgoing links, review recent Git commits, open side-by-side diffs and **Restore this version** from the last 10 commits as a new working change (never a history rewrite).
- **Present and theme.** Turn a note into a slide deck with Presentation Mode. Pick Daylight, Evening, Night or one of ten curated palettes, and adjust fonts, width and zoom.
- **Export and share.** Export to Word (`.docx`) or PDF with diagrams, images and tables. Paste rich HTML, Word or spreadsheet content and Flow converts it to Markdown, including nested tables.

## Office documents inside VS Code

Flow opens common business files in dedicated tabs with the same Flow theme and status bar.

| Format | What Flow does |
| --- | --- |
| **Word** (`.docx`) | Opens a read-only Flow Office Viewer with continuous pages, page navigation, find, zoom and rendered headings, lists, tables and images. |
| **PowerPoint** (`.pptx`) | Opens a read-only Flow Office Viewer with slide navigation, find, zoom and a full-screen **Present** mode. |
| **PDF** (`.pdf`) | Opens the Flow PDF Viewer with pre-rendering, find, zoom, outline navigation, link safety, and highlight or text-note annotations saved as standard PDF annotations on PDFs that allow editing. |
| **Excel, CSV and TSV** (`.xlsx`, `.csv`, `.tsv`) | Opens the editable IronCalc-powered Flow Spreadsheet Editor with formulas, multiple sheets, formatting, column widths, frozen panes and live save status. |
| **HTML and slide decks** (`.html`, `.htm`) | Flow Outline lists text by slide or section beside a live preview. Edit the words directly; Flow leaves tags, styles, scripts and layout untouched. |

| Word documents | PowerPoint presentations |
| --- | --- |
| ![Flow Office Viewer showing a Word document](media/readme/office-word.png) | ![Flow Office Viewer presenting a slide deck](media/readme/office-present.png) |

| PDF files |
| --- |
| ![Flow PDF Viewer showing a brochure cover](media/readme/office-pdf.png) |

### Flow Outline for HTML and decks

![Editing an HTML slide deck in Flow Outline: text fields on the right update the live preview on the left](media/readme/outline.gif)

- Edit wording in any `.html` or `.htm` page or slide deck without touching markup.
- Preview the real page with its own styles and scripts, locally and offline.
- Step through slides, filter fields by text, jump to source or open the file in your browser.
- Link spreadsheet blocks in notes to `.xlsx` or `.csv` sidecars so numbers and narrative stay together.

### Convert and export

- **Convert to Markdown** turns PDF, Word, PowerPoint, Excel, HTML, CSV, JSON, XML, images, audio and ZIP files into Markdown with the bundled MarkItDown plugin. This requires `uv` on your `PATH`.
- **Export to Word** keeps headings, formatting, tables, code blocks, lists, images and diagrams rendered as images.
- **Export to PDF** renders the document with Flow styles and embedded diagrams using Chrome or Chromium.

## Diagrams as code

Write diagrams in fenced code blocks or open dedicated diagram files. Flow renders them inline and keeps the source as plain text, so diagrams diff and version with your code.

![Editing a Mermaid diagram inline with source on the left and a live preview on the right](media/readme/diagrams.gif)

| Format | Highlights |
| --- | --- |
| **Mermaid** | Flowcharts, sequence, class, state, ER, Gantt, pie, Git, mindmap, timeline, block and quadrant diagrams. `.mmd` files open preview-first with **Edit source**, zoom and fit; inline fences edit source with a live preview, and you can open a full-size viewer with zoom, pan and minimap, copy or export SVG, use theme-aware palettes, and convert one way to Drawing or OpenFlowKit. |
| **OpenFlowKit** (`.ofk`, `.openflow.json`, `ofk` fences) | Architecture and C4 diagrams with cloud icons, groups and switchable views. `.ofk` files open in the shared preview-first viewer with **Edit source**, a view picker and a problems list. `.openflow.json` files open in the canvas editor, and `/canvas` from a saved note writes shapes back to that file with **Apply to note**. |
| **BPMN 2.0** (`.bpmn`, `bpmn` fences) | Full bpmn.io modeler in a tab or inline. Drag shapes, connect and label, then choose **Apply to note**. Output stays plain-text XML with SVG export. |
| **Excalidraw drawings** (`.excalidraw`, `drawing` fences) | Sketch on the Excalidraw canvas. Changes save back as scene JSON with an SVG preview, or link drawings from notes. |
| **D2** (`.d2`, `d2` fences) | CLI-backed rendering with a preview-first editor, an **Edit source** toggle, clear diagnostics and a download link when the CLI is missing. |
| **Graphviz DOT** (`.dot`, `.gv`, `dot` fences) | A CLI-backed workflow with preview-first editing and SVG export for Graphviz diagrams. |
| **Draw.io** (`drawio` fences, `.drawio.svg`, `.drawio`) | `drawio` fences render through the `draw.io` CLI. `.drawio.svg` renders inline and opens in the Draw.io Integration extension on double-click; `.drawio` XML opens as text. |

![Flow rendering a BPMN process and an Excalidraw drawing in one note](media/readme/diagram-formats.png)

- **Diagram viewer.** Double-click a diagram or choose **Open diagram** for a full-size view with pan, zoom presets, fit-to-window, keyboard navigation, a minimap and SVG export.
- **Consistent actions.** Primary actions such as **Edit source**, **Apply to note** and dialog confirm share one blue button style; delete, remove and discard actions use the shared red danger style with a matching icon, and only the final destructive confirmation is solid red.
- **Draw.io compatible.** Flow renders `.drawio.svg` images inline. With the [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) extension installed, double-click a `.drawio.svg` file to edit it. Insert Draw.io, D2, Graphviz, OpenFlowKit and Mermaid diagrams from the slash menu, block menu, toolbar or Command Palette.
- **Guided CLI setup.** When D2, Graphviz or Draw.io is missing, the preview error card offers **Open download page** and **Check again**. Settings > **Doctor** and the terminal command `flow doctor` report every registered CLI with the exact fix for your OS.

## Knowledge graph, links and search

Flow indexes your workspace in the background and turns links, tags and titles into a navigable map.

![Switching the Flow Knowledge Graph from the 2D Constellation Bloom view to an orbiting 3D constellation of workspace folders and tags](media/readme/graph.gif)

- **Wikilinks and backlinks.** Type `[[` for autocomplete over workspace notes, use `[[note|alias]]`, and see backlinks with surrounding context in the Properties panel.
- **2D and 3D knowledge graph.** The 2D view opens with Constellation Bloom: folder constellations on a ring around a golden tag hub, clustered entrance, hover and selection focus, and spring drag. **Refresh** replays the layout, and **Reduced motion** in the graph settings sheet turns animation off. Switch to the orbiting 3D view, search titles, tags, folders and link text, filter groups, jump to a note or export the graph as PNG.
- **Folders view.** Browse the workspace hierarchy as a radial tree with each note attached to its folder.
- **Link Guardian.** Renames and moves update links automatically. Deleting a linked file warns you first, and renamed headings repair `#anchor` links. Broken and ambiguous links appear in Properties > Issues and the Problems panel, with placeholder links such as `[[tbd]]` listed separately.
- **Search.** Full-text search covers indexed files. Optional semantic search uses a local embedding model, runs without a cloud service and stays off by default. Build-output folders (`dist/`, `out/`, `build/`), `node_modules` and hidden folders are skipped when indexing.

## Flow Sheets

Run **Flow: Open Flow Sheets** from the Command Palette to see your notes and typed frontmatter as an ephemeral sheet built from the knowledge-graph index. Notes and frontmatter remain the source of truth and no workbook file is saved.

![Flow Sheets showing notes and typed frontmatter with status, priority, due date and owner columns](media/readme/flow-sheets.png)

- **Presets.** Switch between Team (default), Mine, Needs my decision, Blocked, Due this week and Unassigned, or sort from the sheet toolbar. Each view regenerates from the typed index.
- **Identity.** Set `flow.sheet.identity` (or use **Use Git name** in Settings) for Mine and Needs my decision. Ownership matches owner and assignee; last-committed-by never counts, and an empty identity opens Team.
- **Safe edits.** Only mapped cells edit through the Flow overlay editor. **Title** is read-only and opens the note; derived cells are read-only. Invalid values revert with a plain-word reason, a note changed on disk stops the write with a conflict and keeps the external edit, and **Undo** restores the exact previous bytes.
- **Snapshot export.** **Export snapshot** saves a clearly labelled CSV copy. It never writes to your notes and is never loaded back as source of truth.

Read the [Flow Sheets guide](https://kamransethi.github.io/Flow/docs/knowledge/knowledge-and-views?ref=readme#flow-sheets) for presets, identity and editing details.

## AI and agents

AI in Flow is optional and human-gated. Leave it disabled and no note data leaves your machine.

| Connection | What it enables |
| --- | --- |
| **Disabled** (default) | No AI actions and no model requests. |
| **Local IDE agent** | Uses GitHub Copilot or any chat model VS Code offers for text refinement, document summaries and table naming. |
| **Ollama-compatible endpoint** | Runs text and vision requests on your machine or server. Image analysis uses a vision model such as `llama3.2-vision`. |

- **Ask AI on selection.** Table-ize, Rephrase, Shorten, More formal, More casual, Bulletize, Summarize or send a custom instruction. Works in prose and table cells.
- **Ask AI on documents.** Summarize or Clarify a note in the Properties panel and ask follow-up questions.
- **Ask AI on images.** Explain an image, extract its text or ask your own question.
- **Quick prompts.** Build toolbar and right-click AI actions from Settings > Quick prompts with document or selection scopes, custom icons and `{{document}}` / `{{title}}` placeholders. Import and export prompt libraries for a team.
- **Review agent changes.** When an agent or external tool edits the open note, Flow marks each changed block. Accept or revert block by block or all at once, open a side-by-side diff, or resolve conflicts when you were typing too.
- **Agent tools.** Flow exposes one canonical capability set of 28 across the CLI, the MCP server (24 tools) and 24 `flow_*` Language Model tools for VS Code agents: vault overview and search, doc reading, vault-wide review comments, neighbourhood and blast radius, link suggestions, broken-link fixes, tags and properties, note create/update/append with `dry_run`, Markdown and diagram validation, diagram reading and syntax, icon search, editor context and environment diagnostics (`flow doctor`). Write tools ask for confirmation, preview with `dry_run`/`--dry-run`, stay inside your workspace and touch only Markdown files. The full generated listing is in the [agent tools and CLI reference](https://kamransethi.github.io/Flow/docs/ai/agent-tools-and-cli). A `@flow` chat participant answers questions about the current document.

## Git, import and export

- **Save to Git.** Commit, pull and push the current file from the toolbar with a pre-filled commit message, live status steps and conflict handling.
- **Restore a past version.** Properties > History lists the last 10 commits with side-by-side diffs. **Restore this version** writes that content back as a new working change after a safety snapshot, so history is never rewritten.
- **Import by paste or conversion.** Paste from a browser, Word or a spreadsheet to get Markdown. Paste images or workspace paths to attach files and insert links.
- **Export when you need a file.** Word and PDF exports include tables, code blocks, images and rendered diagrams.

## Headless CLI and MCP

The vault engine behind Flow also runs as a headless CLI for terminal workflows and automation. Query the graph, search notes, read a note's body (including raw `content` and `mtimeMs`), inspect backlinks, traverse neighbourhoods and blast radius, find broken links or orphans, and make safe, dry-run and path-checked edits including atomic note updates and appends.

```bash
flow help
flow --version
flow doc onboarding --workspace .
flow update-note onboarding --from-file draft.md --expected-mtime <ms> --workspace .
```

Flow installs `flow` on your PATH automatically and refreshes the installed copy whenever the bundled CLI changes; open a new terminal and run `flow help`. `flow --version` (or `flow -V`) prints the version and build identity (`--json` returns `{ "version", "build" }`), and `flow help <command>` or `flow <command> --help` shows options, defaults and usage. Run **Flow: Connect agents (MCP)** to register `flow mcp` with Claude Code, Cursor, OpenCode, Factory AI, Devin Desktop or a generic MCP config; Copilot Chat in VS Code can also use the contributed MCP provider or the native LM tools.

Flow 2026.12.2401 bundled the CLI without automatic PATH installation or `flow mcp`; on that version run the bundled CLI directly with `node <extension-folder>/dist/cli/flow.cjs`.

Read the [Flow CLI guide](https://kamransethi.github.io/Flow/docs/ai/cli?ref=readme) for install, PATH, `flow doctor`, exit codes and troubleshooting; the [agent tools and CLI reference](https://kamransethi.github.io/Flow/docs/ai/agent-tools-and-cli?ref=readme) lists every capability and the 24 MCP tools.

## Install Flow

1. Install **Flow** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor) or [Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor). You can also download the latest `.vsix` from [GitHub Releases](https://github.com/kamransethi/Flow/releases).
2. Open any `.md` or `.markdown` file. Flow opens it automatically. Right-click a file and choose **Flow > Open in Flow editor** or **Open in text editor** at any time.
3. Run **Flow: Open settings** to choose a theme, pick an AI connection or check your setup with **Doctor**; in a terminal, `flow doctor` prints the same checks with exact fixes.
4. Run **Flow: Open feature tour** to open a guided sample workspace in a new window and explore every editor and file format.

Updates come from the VS Code Marketplace or Open VSX.

### Requirements

- Visual Studio Code **1.95 or later** on Windows, macOS or Linux.
- Optional: [`uv`](https://docs.astral.sh/uv/getting-started/installation/) for MarkItDown conversions and Python plugins.
- Optional: Google Chrome or Chromium for PDF export, or set `flow.chromePath`.
- Optional: GitHub CLI (`gh`) for GitHub-backed features. D2 and Graphviz CLIs install from their download pages, which Flow links to when a CLI is missing.

### Keyboard shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Bold / Italic / Underline | `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | `Cmd+B` / `Cmd+I` / `Cmd+U` |
| Highlight / Strikethrough | `Ctrl+Shift+H` / `Ctrl+Shift+S` | `Cmd+Shift+H` / `Cmd+Shift+S` |
| Link / Code block | `Ctrl+K` / `Ctrl+Alt+C` | `Cmd+K` / `Cmd+Option+C` |
| Find / Find and replace | `Ctrl+F` / `Ctrl+H` | `Cmd+F` / `Option+Cmd+F` |
| Start presentation | `Ctrl+Shift+Alt+P` | `Cmd+Shift+Option+P` |
| Save to Git | `Ctrl+Alt+G` | `Cmd+Option+G` |

### Recommended companions

| Extension | Why install it |
| --- | --- |
| [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) (`hediet.vscode-drawio`) | Open and edit embedded `.drawio.svg` files from Flow. |
| [GitHub Copilot](https://marketplace.visualstudio.com/items?itemName=GitHub.copilot) | Optional local IDE agent for AI refinement, summaries and document Q&A. |

### Good to know

- `.docx` and `.pptx` open read-only in Flow Office. `.xlsx`, `.csv` and `.tsv` are editable in the Flow Spreadsheet Editor.
- Flow Sheets is an ephemeral view over notes and frontmatter, separate from the Flow Spreadsheet Editor for `.xlsx`, `.csv` and `.tsv` files. It saves no workbook file.
- IronCalc preserves the workbook features it models. Excel charts, images and pivot tables are not round-tripped.
- Footnotes, `$math$` and `==highlight==` typed in source are preserved as written. Use Flow's inline `<mark>` highlight markup in source files.
- AI image analysis requires an Ollama-compatible endpoint with a vision model.

## Security, privacy and licensing

| Area | Flow's position |
| --- | --- |
| **Data location** | Documents stay as Markdown files in your workspace and Git repository. The knowledge graph index is local. |
| **AI** | Disabled by default. When enabled, requests go only to the connection you chose: your IDE's agent or an Ollama-compatible endpoint you operate. |
| **Telemetry** | Flow has no telemetry. |
| **Updates** | Handled by the VS Code Marketplace or Open VSX. The built-in GitHub update check sits behind the off-by-default `flow.autoUpdate.enabled` feature flag. |
| **Vulnerability reports** | See the [security policy](https://github.com/kamransethi/Flow/blob/develop/SECURITY.md). |
| **Licence** | GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE.md](https://github.com/kamransethi/Flow/blob/develop/LICENSE.md). |

## Frequently asked questions

**Is Flow a WYSIWYG Markdown editor for VS Code?**
Yes. Flow provides a visual editing surface with a ribbon toolbar, slash menu and live tables, and it saves GitHub-Flavored Markdown.

**Does Flow overwrite my Markdown formatting when I save?**
No. Flow rewrites only the blocks you edit. Untouched fences, lists, reference links, HTML, blank lines and line endings keep their original form, so Git diffs stay small.

**Can Flow edit Mermaid, D2, Graphviz, BPMN, DMN and OpenFlowKit diagrams?**
Yes. Fenced code diagrams and linked diagram files render inline with a live preview. Edit them in place or in their own tab, and double-click to open the full-size viewer.

**Does Flow send my notes to the cloud?**
No. AI is disabled by default and Flow has no telemetry. If you enable AI, you choose between your IDE's local agent and an Ollama-compatible endpoint.

**Can I export Markdown to Word or PDF from VS Code?**
Yes. Flow exports to `.docx` and PDF with tables, images, code blocks and rendered diagrams included.

**Which file types does Flow open besides Markdown?**
Word (`.docx`), PowerPoint (`.pptx`), PDF (`.pdf`), Excel, CSV and TSV (`.xlsx`, `.csv`, `.tsv`), HTML and slide decks (`.html`, `.htm`), plus Mermaid, D2, Graphviz DOT, BPMN, DMN, OpenFlowKit, Excalidraw, forms and `.openflow.json` diagrams.

**Is Flow free and open source?**
Yes. Flow is licensed under AGPL-3.0. If you modify Flow and make it available to users over a network, the licence requires you to offer those users the complete source of your modified version.

**Where can I find guides, the CLI reference and downloads?**
The [Flow website](https://kamransethi.github.io/Flow/?ref=readme) has the feature tour, guides, the [Flow CLI guide](https://kamransethi.github.io/Flow/docs/ai/cli?ref=readme), settings reference and downloads. Questions and feature ideas belong in [GitHub Discussions](https://github.com/kamransethi/Flow/discussions).

## Documentation and community

- **[Website and live docs](https://kamransethi.github.io/Flow/?ref=readme)** for the feature tour, guides, [Flow CLI guide](https://kamransethi.github.io/Flow/docs/ai/cli?ref=readme), settings reference and downloads. Run **Flow: Open feature tour** to download the guided tour in a new window.
- **[GitHub Discussions](https://github.com/kamransethi/Flow/discussions)** is the support and contact channel for Flow: ask questions in the [Q&A category](https://github.com/kamransethi/Flow/discussions/categories/q-a), share workflows and feature ideas, or post show-and-tell.
- **[Report an issue](https://github.com/kamransethi/Flow/issues/new)** for bugs and concrete feature requests.
- [Changelog](https://github.com/kamransethi/Flow/blob/develop/CHANGELOG.md), [roadmap](https://github.com/kamransethi/Flow/blob/develop/ROADMAP.md), [contributing](https://github.com/kamransethi/Flow/blob/develop/CONTRIBUTING.md), [security policy](https://github.com/kamransethi/Flow/blob/develop/SECURITY.md), [third-party licences](https://github.com/kamransethi/Flow/blob/develop/THIRD_PARTY_LICENSES.md) and [license](https://github.com/kamransethi/Flow/blob/develop/LICENSE.md).
- [Architecture](https://github.com/kamransethi/Flow/blob/develop/harness/docs/ARCHITECTURE.md) and [development workflow](https://github.com/kamransethi/Flow/blob/develop/harness/docs/WORKFLOW.md).

Flow is a community-maintained fork of the [Markdown For Humans](https://github.com/concretios/markdown-for-humans) extension from [concretios](https://github.com/concretios). Its upstream MIT licence notice is recorded in [THIRD_PARTY_LICENSES.md](https://github.com/kamransethi/Flow/blob/develop/THIRD_PARTY_LICENSES.md). Flow extends that foundation with visual editing, Office viewers, spreadsheet and diagram workflows, knowledge graph tooling, export, a headless CLI and agent integration. Flow remains open, local-first and free to use.
