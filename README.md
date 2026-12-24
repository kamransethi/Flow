# Flow: WYSIWYG Markdown Editor for VS Code

**Flow is a WYSIWYG Markdown editor for Visual Studio Code** that brings visual document editing, diagrams-as-code, Word, PowerPoint, PDF and Excel handling, a local knowledge graph and optional AI agent tooling into one extension. Your files stay plain Markdown on disk, so every change is versioned, reviewable and portable in Git.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE.md)
[![VS Code](https://img.shields.io/badge/VS%20Code-1.95%2B-2F6BFF.svg)](https://code.visualstudio.com/)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-compatible-5C2D91.svg)](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-Flow%20Markdown%20Editor-007ACC.svg)](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)

![Flow editor showing a visual Markdown document with alerts, panels, diagrams, tables and the Properties panel](media/readme/hero.png)

## Contents

- [The problem](#the-problem)
- [How Flow solves it](#how-flow-solves-it)
- [Key capabilities](#key-capabilities)
- [Install Flow](#install-flow)
- [Security, privacy and licensing](#security-privacy-and-licensing)
- [Frequently asked questions](#frequently-asked-questions)
- [Documentation and support](#documentation-and-support)

## The problem

Technical documentation, architecture notes and knowledge bases are usually written in a split workflow:

- **Source-only editors** make prose hard to read and review, while **preview panes** show a result that is never the thing being edited.
- **Visual editors** often rewrite the whole file on save, which turns small edits into noisy Git diffs.
- **Diagrams** are created in separate binary tools, so they drift from the documents they describe.
- **Office deliverables** such as Word, PDF and spreadsheet files are produced in other applications and go out of date.
- **Large note collections** accumulate broken links, orphaned pages and unclear relationships that nobody notices until a reader does.

Each gap adds tooling, context switching and review overhead for engineering, product and documentation teams.

## How Flow solves it

Flow keeps the whole workflow inside VS Code and keeps the output in Git-friendly plain text.

| Challenge | How Flow solves it |
| --- | --- |
| Editing Markdown without reading raw syntax | A WYSIWYG editor with a ribbon toolbar, slash menu, live tables and keyboard shortcuts. Raw source is one click away. |
| Noisy diffs from visual editors | **Save fidelity:** only the blocks you edit are rewritten. Untouched lists, fences, reference links, HTML and line endings survive every save. |
| Diagrams that drift from documents | Mermaid, BPMN, DMN, Excalidraw, D2, Graphviz and OpenFlowKit diagrams render inline, stored as text that versions with your code. |
| Office files outside the workflow | Word, PowerPoint, PDF and Excel files open in Flow tabs. Notes export to Word and PDF with diagrams and tables intact. |
| Broken links and hidden relationships | A local knowledge graph, backlinks, and **Link Guardian**, which updates links on rename and flags broken or ambiguous links. |
| AI that sends data by default | AI is **off by default**. When you enable it, you choose VS Code's own chat models or a local Ollama-compatible endpoint. |

## Key capabilities

### Visual writing with clean source

![Typing in Flow: the slash menu inserts a callout, the toolbar formats text, and unsaved changes are tracked](media/readme/writing.gif)

- **Visual editing, clean source.** Edit in a formatted document and switch to raw Markdown at any time with **Open as text**.
- **Slash menu and ribbon toolbar.** Insert headings, lists, tables, alerts, code blocks, diagrams, spreadsheets and panels. Format from the ribbon, the selection bar or keyboard shortcuts.
- **Live tables.** Edit cells directly, move with `Tab` and `Shift+Tab`, resize columns, and use row, column and table actions such as sort, align, toggle headers, export CSV or convert to visual panels.
- **Rich content blocks.** GitHub-style alerts (Note, Tip, Important, Warning, Caution), side-by-side panels with an icon picker, task lists, tables of contents, HTML comments, inline HTML (`<details>`, `<mark>`, `<sub>`, `<sup>`, `<kbd>`) and coloured status text.
- **Code blocks.** Syntax highlighting, a searchable language picker, line wrapping, a copy button and automatic Mermaid rendering.
- **Images.** Paste, drag and drop, or search workspace images. Resize visually, rename or replace files, and keep media paths organised with settings.
- **Save fidelity.** Git diffs stay small because untouched content is preserved exactly. The output is clean GitHub-Flavored Markdown.
- **Find, spell check and focus.** Find and replace with regex, case and whole-word options; inline spell check with a personal dictionary; focus mode; outline, word count and reading time.
- **Properties and history.** Edit YAML front matter as fields, choose a document icon, inspect backlinks and outgoing links, view recent Git commits and open side-by-side diffs.
- **Presentations and themes.** Turn any note into a slide deck with Presentation Mode. Choose from Daylight, Evening, Night and ten curated palettes, with custom fonts, width and zoom.
- **Export and share.** Export to Word (`.docx`) or PDF with diagrams, images and tables intact. Paste rich HTML, Word or spreadsheet content and Flow converts it to Markdown, including nested tables.

### Office documents beyond Markdown

Flow is also a lightweight office suite inside VS Code. Common business files open in purpose-built tabs with the same Flow theme and status bar.

![Flow Office: viewing a Word document, presenting a slide deck, and editing a spreadsheet](media/readme/office.gif)

| Format | What Flow does |
| --- | --- |
| **Word** (`.docx`) | Read-only Flow Office Viewer with continuous pages, page navigation, find, zoom and rendering of headings, lists, tables and images. |
| **PowerPoint** (`.pptx`) | Read-only Flow Office Viewer with slide navigation, find, zoom and a full-screen **Present** mode. |
| **PDF** (`.pdf`) | Fast Flow PDF Viewer with pre-rendering, find, zoom, outline navigation, link safety, and highlight or text-note annotations saved as standard PDF annotations (on PDFs that allow editing). |
| **Excel, CSV and TSV** (`.xlsx`, `.csv`, `.tsv`) | Editable IronCalc-powered Flow Spreadsheet Editor with formulas, multiple sheets, formatting, column widths, frozen panes and live save status. |
| **HTML and slide decks** (`.html`, `.htm`) | **Flow Outline** lists every piece of text by slide or section beside a live preview. Edit the words directly; tags, styles, scripts and layout stay untouched. |

| Word documents | PowerPoint presentations |
| --- | --- |
| ![Flow Office Viewer showing a Word document](media/readme/office-word.png) | ![Flow Office Viewer presenting a slide deck](media/readme/office-present.png) |

| Spreadsheets | PDF files |
| --- | --- |
| ![Flow Spreadsheet Editor showing the Leader Criteria sheet with a selected cell and formula bar](media/readme/office-excel.png) | ![Flow PDF Viewer showing a brochure cover](media/readme/office-pdf.png) |

#### Flow Outline for HTML and decks

![Editing an HTML slide deck in Flow Outline: text fields on the right update the live preview on the left](media/readme/outline.gif)

- Edit wording in any `.html` or `.htm` page or slide deck without touching markup.
- The preview renders the real page with its own styles and scripts, locally and offline.
- Step through slides, filter fields by text, jump to source, or open the file in your browser.
- Spreadsheet blocks in notes link to `.xlsx` or `.csv` sidecars so numbers and narrative stay together.

#### Convert and export

- **Convert to Markdown** turns PDF, Word, PowerPoint, Excel, HTML, CSV, JSON, XML, images, audio and ZIP files into Markdown using the bundled MarkItDown plugin (requires `uv` on your `PATH`).
- **Export to Word** preserves headings, formatting, tables, code blocks, lists, images and diagrams rendered as images.
- **Export to PDF** renders your document with Flow styles and embedded diagrams using Chrome or Chromium.

### Diagrams as code

Write diagrams in fenced code blocks or open dedicated diagram files. Flow renders them inline and keeps the source as plain text, so diagrams diff and version with your code.

![Editing a Mermaid diagram inline with source on the left and a live preview on the right](media/readme/diagrams.gif)

| Format | Highlights |
| --- | --- |
| **Mermaid** | Flowcharts, sequence, class, state, ER, Gantt, pie, Git, mindmap, timeline, block and quadrant diagrams. Inline source edit with live preview, full-size viewer with zoom, pan and minimap, SVG copy and export, theme-aware palettes, and one-way conversion to Drawing or OpenFlowKit. |
| **OpenFlowKit** (`.ofk`, `ofk` fences) | Architecture and C4 diagrams with cloud icons, groups and multiple switchable views. Dedicated `.ofk` editor with source and live preview. `.openflow.json` files open in the canvas editor. |
| **BPMN 2.0** (`.bpmn`, `bpmn` fences) | Full bpmn.io modeler in a tab or inline. Drag shapes, connect and label, then **Apply to note**. Plain-text XML with SVG export. |
| **Excalidraw drawings** (`.excalidraw`, `drawing` fences) | Sketch on the Excalidraw canvas. Changes save back as scene JSON with an SVG preview, or link drawings from notes. |
| **D2** (`.d2`, `d2` fences) | CLI-backed rendering with a preview-first editor, an **Edit source** toggle, clear diagnostics and a download link when the CLI is missing. |
| **Graphviz DOT** (`.dot`, `.gv`, `dot` fences) | The same CLI-backed workflow, preview-first editing and SVG export for Graphviz diagrams. |

![Flow rendering a BPMN process and an Excalidraw drawing in one note](media/readme/diagram-formats.png)

- **Diagram viewer.** Double-click or choose **Open diagram** for a full-size view with pan, zoom presets, fit-to-window, keyboard navigation, minimap and SVG export.
- **Draw.io compatible.** `.drawio.svg` images render inline. With the [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) extension installed, double-click one to edit it.
- **Guided CLI setup.** A missing D2 or Graphviz CLI shows **Open download page** and **Check again** on the preview error card. Settings â†’ **Doctor** reports every registered CLI.

### Knowledge graph, links and search

Flow indexes your workspace in the background and turns links, tags and titles into a navigable map.

![Switching the Flow Knowledge Graph from the GPU-rendered 2D view to an orbiting 3D constellation of workspace folders and tags](media/readme/graph.gif)

- **Wikilinks and backlinks.** Type `[[` for autocomplete over workspace notes, use `[[note|alias]]`, and see backlinks with surrounding context in the Properties panel.
- **2D and 3D knowledge graph.** Explore a GPU-rendered node-link graph with folder, tag, attachment, image and missing-note nodes. Switch to a 3D view, search titles, tags, folders and link text, open detail cards, jump to a note, or export the graph as PNG.
- **Folders view.** See your workspace hierarchy as a radial tree, with each note attached to its folder.
- **Link Guardian.** Renames and moves update links automatically. Deleting a linked file warns you first, and renamed headings repair `#anchor` links. Broken and ambiguous links appear in Properties â†’ Issues and the Problems panel, with placeholder links such as `[[tbd]]` listed separately.
- **Search.** Full-text search across indexed files. Optional semantic search uses a local embedding model and no cloud service; it is off by default.

### AI and agents, under your control

AI in Flow is optional and human-gated. Leave it off and nothing leaves your machine. Turn it on only when you choose where requests go.

| Connection | What it enables |
| --- | --- |
| **Disabled** (default) | No AI actions and no model requests. |
| **Local IDE agent** | Uses GitHub Copilot or any chat model VS Code offers for text refinement, document summaries and table naming. |
| **Ollama-compatible endpoint** | Runs text and vision requests on your own machine or server. Image analysis uses a vision model such as `llama3.2-vision`. |

- **Ask AI on selection.** Table-ize, Rephrase, Shorten, More formal, More casual, Bulletize, Summarize, or a custom instruction. Works in prose and table cells.
- **Ask AI on documents.** Summarize or Clarify a note in the Properties panel and ask follow-up questions.
- **Ask AI on images.** Explain an image, extract its text, or ask your own question.
- **Quick prompts.** Build toolbar and right-click AI actions from Settings â†’ Quick prompts, with document or selection scopes, custom icons and `{{document}}` / `{{title}}` placeholders. Import and export prompt libraries for your team.
- **Review agent changes.** When an agent or external tool edits the open note, Flow marks each changed block. Accept or revert block by block or all at once, open a side-by-side diff, or resolve conflicts when you were typing too.
- **Agent tools.** Flow exposes 19 `flow_*` Language Model tools to VS Code agents, including `flow_search_docs`, `flow_semantic_search`, `flow_get_vault_overview`, `flow_get_neighbourhood`, `flow_get_blast_radius`, `flow_find_issues`, `flow_validate_markdown`, `flow_validate_diagram`, `flow_get_diagram`, `flow_get_diagram_syntax`, `flow_search_icons`, `flow_list_review_comments`, `flow_fix_broken_link`, `flow_add_tag` and `flow_set_property`. Write tools ask for confirmation, stay inside your workspace and touch only Markdown files. A `@flow` chat participant answers questions about the current document.

### Git, import and export

- **Save to Git.** Commit, pull and push the current file from the toolbar, with a pre-filled commit message, live status steps and conflict handling.
- **Import by paste or conversion.** Paste from a browser, Word or a spreadsheet and get clean Markdown. Paste images or workspace paths to attach files and insert links.
- **Export when you need a file.** Word and PDF exports include tables, code blocks, images and rendered diagrams.

### Headless CLI for scripts and shell agents

The vault engine behind Flow is also available as a headless CLI for terminal workflows and automation. Flow installs `flow` on your PATH automatically; open a new terminal and run `flow help`. Query the graph, search notes, read a note's body, inspect backlinks, traverse neighbourhoods and blast radius, find broken links or orphans, and make safe, dry-run and path-checked edits including atomic note updates and appends.

```bash
flow help
flow doc onboarding --workspace .
flow update-note onboarding --from-file draft.md --expected-mtime <ms> --workspace .
```

Run **Flow: Connect agents (MCP)** to register `flow mcp` with Claude Code, Cursor, OpenCode or a generic MCP config. See the [Headless CLI and MCP guide](docs/site/04.ai/02.agent-tools-and-cli.md) for commands, settings and limits.

## Install Flow

1. Install **Flow** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor) or [Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor).
2. Open any `.md` or `.markdown` file. It opens in the Flow editor automatically. Right-click a file and choose **Flow â†’ Open in Flow editor** or **Open in text editor** at any time.
3. Run **Flow: Open settings** to choose a theme, an AI connection, or to check your setup with **Doctor**.
4. Run **Flow: Open feature tour** to open a guided sample workspace in a new window and explore every editor and file format.

Updates are delivered by the VS Code Marketplace or Open VSX.

### Requirements

- Visual Studio Code **1.95 or later** on Windows, macOS or Linux.
- Optional: [`uv`](https://docs.astral.sh/uv/getting-started/installation/) for MarkItDown conversions and Python plugins.
- Optional: Google Chrome or Chromium for PDF export (or set `flow.chromePath`).
- Optional: GitHub CLI (`gh`) for GitHub-backed features. D2 and Graphviz CLIs are installed from their download pages, which Flow links to when a CLI is missing.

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
- IronCalc preserves the workbook features it models. Excel charts, images and pivot tables are not round-tripped.
- Footnotes, `$math$` and `==highlight==` typed in source are preserved as written. Use Flow's inline `<mark>` highlight markup in source files.
- AI image analysis requires an Ollama-compatible endpoint with a vision model.

## Security, privacy and licensing

| Area | Flow's position |
| --- | --- |
| **Data location** | Documents stay as Markdown files in your workspace and Git repository. The knowledge graph index is local. |
| **AI** | Disabled by default. When enabled, requests go only to the connection you chose: your IDE's agent or an Ollama-compatible endpoint you operate. |
| **Telemetry** | Flow has no telemetry. |
| **Updates** | Handled by the VS Code Marketplace or Open VSX. |
| **Vulnerability reports** | See the [security policy](SECURITY.md). |
| **Licence** | GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE.md](LICENSE.md). |

## Frequently asked questions

**Is Flow a WYSIWYG Markdown editor for VS Code?**
Yes. Flow provides a visual editing surface with a ribbon toolbar, slash menu and live tables, and it saves standard GitHub-Flavored Markdown.

**Does Flow overwrite my Markdown formatting when I save?**
No. Flow rewrites only the blocks you edit. Untouched fences, lists, reference links, HTML, blank lines and line endings are preserved, so Git diffs stay small.

**Can Flow edit Mermaid, D2, Graphviz, BPMN, DMN and OpenFlowKit diagrams?**
Yes. Fenced code diagrams and linked diagram files render inline with a live preview. They can be edited in place or in their own tab, and open in a full-size viewer on double-click.

**Does Flow send my notes to the cloud?**
No. AI is disabled by default and Flow has no telemetry. If you enable AI, you choose between your IDE's local agent and an Ollama-compatible endpoint.

**Can I export Markdown to Word or PDF from VS Code?**
Yes. Flow exports to `.docx` and PDF with tables, images, code blocks and rendered diagrams included.

**Which file types does Flow open besides Markdown?**
Word (`.docx`), PowerPoint (`.pptx`), PDF (`.pdf`), Excel, CSV and TSV (`.xlsx`, `.csv`, `.tsv`), HTML and slide decks (`.html`, `.htm`), plus Mermaid, D2, Graphviz DOT, BPMN, DMN, OpenFlowKit, Excalidraw, forms and `.openflow.json` diagrams.

**Is Flow free and open source?**
Yes. Flow is licensed under AGPL-3.0. If you modify Flow and make it available to users over a network, the licence requires you to offer those users the complete source of your modified version.

## Documentation and support

- [Feature tour](https://github.com/kamransethi/flow-feature-tour): run **Flow: Open feature tour** to download the guided tour in a new window.
- [Architecture](harness/docs/ARCHITECTURE.md) Â· [Development workflow](harness/docs/WORKFLOW.md)
- [Contributing](CONTRIBUTING.md) Â· [Security policy](SECURITY.md) Â· [License](LICENSE.md)
- [Report an issue](https://github.com/kamransethi/Flow/issues) Â· [Discussions](https://github.com/kamransethi/Flow/discussions)

Flow is a community-maintained fork of the **Markdown For Humans** extension from concretios. It extends that foundation with visual editing, Office viewers, spreadsheet and diagram workflows, knowledge graph tooling, export and agent integration, and remains open, local-first and free to use.
