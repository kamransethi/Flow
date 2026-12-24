# Flow — Visual Markdown Editor for VS Code

**Flow is a WYSIWYG Markdown editor for VS Code** with live tables, diagrams as code (Mermaid, D2, Graphviz, BPMN, DMN, OpenFlowKit, Excalidraw), Word/PowerPoint/PDF viewers, an Excel-style spreadsheet editor, a local knowledge graph, and optional AI agent tools — all in one extension. Your files stay plain Markdown on disk, ready for Git.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE.md)
[![VS Code](https://img.shields.io/badge/VS%20Code-1.95%2B-2F6BFF.svg)](https://code.visualstudio.com/)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-compatible-5C2D91.svg)](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-Flow%20Markdown%20Editor-007ACC.svg)](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)

![Flow editor showing a visual Markdown document with alerts, panels, diagrams, tables and the Properties panel](media/readme/hero.png)

## Why Flow?

Most Markdown extensions give you a source editor with a preview pane. **Flow** replaces that with a complete writing and publishing workspace inside VS Code:

- **Write visually.** A real WYSIWYG editor with a ribbon toolbar, slash menu, live tables, drag-and-drop images, code blocks, alerts, panels and full keyboard support.
- **Work with Office files.** Flow Office views Word, PowerPoint and PDF documents, edits Excel workbooks, and lets you polish HTML slide decks without touching markup.
- **Diagram as you think.** Mermaid, OpenFlowKit, BPMN, DMN, Excalidraw drawings, D2 and Graphviz DOT render inline beside your prose, with source editing and full-size viewers.
- **See how knowledge connects.** Wikilinks, backlinks, tags, a GPU-rendered 2D/3D knowledge graph and Link Guardian keep large note vaults healthy.
- **Bring your own AI.** AI is off by default. Connect VS Code's own chat models or a local Ollama-compatible endpoint, and give agents 19 focused Language Model tools.
- **Stay portable.** Flow writes GitHub-Flavored Markdown and leaves untouched blocks exactly as you wrote them. Export to Word or PDF whenever you need a shareable file.

Flow is a good fit if you want a **Notion-like Markdown editor in VS Code**, an **Obsidian-style notes workspace with a knowledge graph**, a **Mermaid/diagram-as-code editor**, or a lightweight **Markdown to Word/PDF** pipeline without leaving your editor.

---

## Writing, reimagined

![Typing in Flow: the slash menu inserts a callout, the toolbar formats text, and unsaved changes are tracked](media/readme/writing.gif)

- **Visual editing, clean source.** Edit directly in a formatted document. Switch to the raw Markdown whenever you like with **Open as text**, or copy and paste as Markdown without leaving the visual editor.
- **Slash menu and ribbon toolbar.** Type `/` to insert headings, lists, tables, alerts, code blocks, diagrams, spreadsheets, panels and more. Format from the ribbon, the selection bar or keyboard shortcuts; search notes and commands from the titlebar.
- **Live tables.** Edit cells directly, move with `Tab` / `Shift+Tab`, drag column widths, and right-click for row, column and table actions: sort, align, toggle headers, export CSV or convert a table into visual panels.
- **Rich content blocks.** GitHub-style alerts (Note, Tip, Important, Warning, Caution), side-by-side panels with an icon picker, task lists, blockquotes, tables of contents, HTML comments, inline HTML (`<details>`, `<mark>`, `<sub>`, `<sup>`, `<kbd>`) and colored status text.
- **Code blocks with manners.** Syntax highlighting, searchable language picker, line wrapping, copy button and automatic Mermaid rendering.
- **Images without the file management pain.** Paste, drag and drop, or search workspace images. Resize visually, rename or replace files, revert to original size, inspect dimensions and metadata, and keep media paths organized with settings.
- **Save fidelity.** Only the blocks you edit are rewritten. Untouched bullets, fences, reference links, HTML, line endings, blank lines and final newlines survive every save, keeping Git diffs tiny. The output is clean GitHub-Flavored Markdown.
- **Find, spell check and focus.** Find and replace with regex, case and whole-word options; inline spell check with a personal dictionary; focus mode that hides everything but your words; outline, word count and reading time.
- **Properties and history.** Edit YAML frontmatter as fields, choose a document icon, inspect backlinks and outgoing links, view recent Git commits and open side-by-side diffs.
- **Presentations and themes.** Turn any note into a slide deck with Presentation Mode, and choose between Daylight, Evening (dark UI with a light page), Night and ten curated palettes - from Nordic Paper to Obsidian Craft - with custom fonts, width and zoom.
- **Export and share.** Export to Word (`.docx`) or PDF with diagrams, images and tables intact. Paste rich HTML, Word or spreadsheet content and Flow converts it to Markdown, including extracting nested tables.

---

## Flow Office: documents beyond Markdown

Flow is also a lightweight office suite inside VS Code. Open common business files in purpose-built tabs with the same familiar Flow chrome, theme and status bar.

![Flow Office: viewing a Word document, presenting a slide deck, and editing a spreadsheet](media/readme/office.gif)

| Format | What Flow does |
| --- | --- |
| **Word** (`.docx`) | Read-only Flow Office Viewer with continuous pages, page navigation, find, zoom and crisp rendering of headings, lists, tables and images. |
| **PowerPoint** (`.pptx`) | Read-only Flow Office Viewer with slide navigation, find, zoom and a full-screen **Present** mode. |
| **PDF** (`.pdf`) | Fast Flow PDF Viewer with pre-rendering, find, zoom, outline navigation, link safety, and highlight or text-note annotations (on PDFs that allow editing) saved as standard PDF annotations. |
| **Excel, CSV and TSV** (`.xlsx`, `.csv`, `.tsv`) | Editable IronCalc-powered Flow Spreadsheet Editor with formulas, multiple sheets, formatting, column widths, frozen panes and live save status. |
| **HTML and slide decks** (`.html`, `.htm`) | **Flow Outline** lists every piece of text by slide or section beside a live preview. Edit the words directly - tags, styles, scripts and layout stay untouched. |

| Word documents | PowerPoint presentations |
| --- | --- |
| ![Flow Office Viewer showing a Word document](media/readme/office-word.png) | ![Flow Office Viewer presenting a slide deck](media/readme/office-present.png) |

| Spreadsheets | PDF files |
| --- | --- |
| ![Flow Spreadsheet Editor showing the Leader Criteria sheet with a selected cell and formula bar](media/readme/office-excel.png) | ![Flow PDF Viewer showing a brochure cover](media/readme/office-pdf.png) |

### Flow Outline for HTML and decks

![Editing an HTML slide deck in Flow Outline: text fields on the right update the live preview on the left](media/readme/outline.gif)

- Edit wording in any `.html` or `.htm` page or slide deck without touching markup.
- Preview renders the real page with its own styles and scripts, locally and offline.
- Step through slides, filter fields by text, jump to source, or open the file in your browser.
- Spreadsheet blocks in notes link to `.xlsx` or `.csv` sidecars so numbers and narrative stay together.

### Convert and export

- **Convert to Markdown** turns PDF, Word, PowerPoint, Excel, HTML, CSV, JSON, XML, images, audio and ZIP files into Markdown using the bundled MarkItDown plugin (requires `uv` on your `PATH`).
- **Export to Word** preserves headings, formatting, tables, code blocks, lists, images and diagrams rendered as images.
- **Export to PDF** renders your document with Flow styles and embedded diagrams using Chrome or Chromium.

---

## Diagrams as code

Write diagrams in fenced code blocks or open dedicated diagram files - Flow renders them inline and keeps the source plain text, so diagrams diff and version with your code.

![Editing a Mermaid diagram inline with source on the left and a live preview on the right](media/readme/diagrams.gif)

| Format | Highlights |
| --- | --- |
| **Mermaid** | Flowcharts, sequence, class, state, ER, Gantt, pie, Git, mindmap, timeline, block and quadrant diagrams. Inline source edit with live preview, full-size viewer with zoom, pan and minimap, SVG copy/export, theme-aware palettes, and one-way conversion to Drawing or OpenFlowKit. |
| **OpenFlowKit** (`.ofk`, `ofk` fences) | Architecture and C4 diagrams with cloud icons, groups and multiple switchable views. Dedicated `.ofk` editor with source and live preview. `.openflow.json` files open in the canvas editor. |
| **BPMN 2.0** (`.bpmn`, `bpmn` fences) | Full bpmn.io modeler in a tab or inline. Drag shapes, connect and label, then **Apply to note**. Plain-text XML with SVG export. |
| **Excalidraw drawings** (`.excalidraw`, `drawing` fences) | Sketch directly on the Excalidraw canvas. Changes save back as scene JSON with an SVG preview, or link drawings from notes. |
| **D2** (`.d2`, `d2` fences) | CLI-backed rendering with a preview-first editor, **Edit source** toggle, clear diagnostics and a link to the D2 download page when the CLI is missing. |
| **Graphviz DOT** (`.dot`, `.gv`, `dot` fences) | Same CLI-backed workflow, preview-first editing and SVG export for Graphviz diagrams. |

![Flow rendering a BPMN process and an Excalidraw drawing in one note](media/readme/diagram-formats.png)

- **Diagram viewer.** Double-click or choose **Open diagram** for a full-size view with scrollbars, pan, zoom presets, fit-to-window, keyboard pan/zoom, minimap and SVG export; inline source diagrams can flip to **Edit source** and **Apply to note** from the viewer.
- **Draw.io compatible.** `.drawio.svg` images render inline; with the [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) extension installed, double-click one to edit it.
- **CLI setup guided.** A missing D2 or Graphviz CLI shows **Open download page** and **Check again** on the preview error card; Settings → **Doctor** reports every registered CLI.

---

## Knowledge graph, links and search

Flow indexes your workspace in the background and turns links, tags and titles into a navigable map.

![Switching the Flow Knowledge Graph from the GPU-rendered 2D view to an orbiting 3D constellation of workspace folders and tags](media/readme/graph.gif)

- **Wikilinks and backlinks.** Type `[[` for autocomplete over workspace notes, use `[[note|alias]]`, and see backlinks with surrounding context in the Properties panel.
- **2D and 3D knowledge graph.** Explore a GPU-rendered node-link graph with folder, tag, attachment, image and missing-note nodes. Switch to a cinematic 3D constellation view, search titles, tags, folders and link text, open detail cards, jump to a note, or export the graph as PNG.
- **Folders view.** See your workspace hierarchy as a radial tree, with each note attached to its folder.
- **Link Guardian.** Renames and moves update links automatically; deleting a linked file warns you first; renamed headings repair `#anchor` links. Broken and ambiguous links appear in Flow Home, Properties → Issues and the Problems panel, with placeholder links like `[[tbd]]` listed separately.
- **Search.** Full-text search across indexed files, plus optional semantic search using a local embedding model - no cloud service required.
- **Flow Home sidebar.** One place for the open note's neighbours and issues, workspace totals and attention list, installed skills, updates, plugins and setup checks.

![Flow Home showing workspace totals, needs-attention list, recent notes and index controls](media/readme/flow-home.png)

---

## AI and agents, under your control

AI in Flow is human-gated and optional. Leave it off and nothing leaves your machine; turn it on only when you choose where requests go.

| Connection | What it enables |
| --- | --- |
| **Disabled** (default) | No AI actions and no model requests. |
| **Local IDE agent** | Uses GitHub Copilot or any chat model VS Code offers for text refinement, document summaries and table naming. |
| **Ollama-compatible endpoint** | Runs text and vision requests on your own machine or server. Image analysis uses a vision model such as `llama3.2-vision`. |

- **Ask AI on selection.** Table-ize, Rephrase, Shorten, More formal, More casual, Bulletize, Summarize or write a custom instruction. Works in prose and table cells.
- **Ask AI on documents.** Summarize or Clarify a note in the Properties panel and ask follow-up questions.
- **Ask AI on images.** Explain an image, extract its text or ask your own question.
- **Quick prompts.** Build your own toolbar and right-click AI actions from Settings → Quick prompts, with document/selection scopes, custom icons and `{{document}}` / `{{title}}` placeholders. Import and export prompt libraries for your team.
- **Review agent changes.** When an agent or external tool edits the open note, Flow marks each changed block. Accept or revert block by block, accept or revert all, open a side-by-side diff, or resolve conflicts when you were typing too.
- **Agent tools.** Flow exposes 19 `flow_*` Language Model tools to VS Code agents - including `flow_search_docs`, `flow_semantic_search`, `flow_get_vault_overview`, `flow_get_neighbourhood`, `flow_get_blast_radius`, `flow_find_issues`, `flow_validate_markdown`, `flow_validate_diagram`, `flow_get_diagram`, `flow_get_diagram_syntax`, `flow_search_icons`, `flow_list_review_comments`, `flow_fix_broken_link`, `flow_add_tag`, `flow_set_property` and `flow_create_note_from_template`. Write tools ask for confirmation, stay inside your workspace and touch only Markdown files. There is also a `@flow` chat participant for asking about the current document.
- **Skills library.** Flow ships Markdown and Presentation skills that teach agents Flow's extended syntax and how to build clean HTML decks. Browse a community skills catalogue or add your own GitHub sources, install skills into the workspace or globally, and update them from Flow Home.

---

## Git, import and export

- **Save to Git.** Commit, pull and push the current file from the toolbar, with a pre-filled commit message, live status steps and conflict handling. Review recent commits and diffs in Properties → Front matter.
- **Import by paste or conversion.** Paste from a browser, Word or a spreadsheet and get clean Markdown. Paste images or workspace paths to attach files and insert links. Convert external documents with the bundled MarkItDown plugin.
- **Export when you need a file.** Word and PDF exports include tables, code blocks, images and rendered diagrams.

---

## Headless CLI for scripts and shell agents

The same vault engine that powers Flow is available as a headless CLI for terminal workflows and automation: query the graph, search notes, inspect backlinks, traverse neighbourhoods and blast radius, find broken links or orphans, and make safe, dry-run and path-checked edits.

```bash
npm run build:cli
node dist/cli/flow.cjs help
```

The CLI keeps its cache separate from the editor, supports JSON output for every command and stages as the `flow-md-cli` package. See the [Headless CLI guide](docs/site/07.integrations/03.cli.md) for commands, settings and limits.

---

## Install and get started

1. Install **Flow** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor) or [Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor).
2. Open any `.md` or `.markdown` file. It opens in the Flow editor automatically; right-click a file and choose **Flow → Open in Flow editor** or **Open in text editor** at any time.
3. Open the **Flow** icon in the Activity Bar for Flow Home, or run **Flow: Open settings** to choose a theme, AI connection or check your setup with **Doctor**.
4. Try the guided walkthrough with **Flow: Open Get started**, or run **Flow: Open feature tour** to open a guided sample workspace in a new window and explore every editor and file format.

### Requirements

- Visual Studio Code **1.95 or later** on Windows, macOS or Linux.
- Optional: [`uv`](https://docs.astral.sh/uv/getting-started/installation/) for MarkItDown conversions and Python plugins.
- Optional: Google Chrome or Chromium for PDF export (or set `flow.chromePath`).
- Optional: GitHub CLI (`gh`) for GitHub-backed features; D2 and Graphviz CLIs are installed from their download pages, linked from Flow's preview error card when the CLI is missing.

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

- `.docx` and `.pptx` open read-only in Flow Office; `.xlsx`, `.csv` and `.tsv` are editable in Flow Spreadsheet Editor.
- IronCalc preserves the workbook features it models; Excel charts, images and pivot tables are not round-tripped.
- Footnotes, `$math$` and `==highlight==` typed in source are preserved as written; use Flow's inline `<mark>` highlight markup in source files.
- AI image analysis requires an Ollama-compatible endpoint with a vision model.
- D2 and Graphviz DOT render through their CLIs on your `PATH`; when one is missing, the preview error card links to its download page and offers **Check again**.

---

## Frequently asked questions

**Is Flow a free and open-source Markdown editor for VS Code?**
Yes. Flow is MIT-licensed and community-maintained. It is a fork of the Markdown For Humans extension, extended with visual editing, Office viewers, spreadsheet and diagram workflows, knowledge graph tooling, export and agent integration.

**Does Flow overwrite my Markdown formatting when I save?**
No. Flow rewrites only the blocks you edit. Untouched fences, lists, reference links, HTML, blank lines and line endings are preserved, so Git diffs stay small.

**Can Flow edit Mermaid, D2, Graphviz, BPMN, DMN and OpenFlowKit diagrams?**
Yes. Fenced code diagrams and linked diagram files render inline with a live preview, can be edited in place or in their own tab, and open in a full-size diagram viewer on double-click.

**Does Flow send my notes to the cloud?**
No. AI is disabled by default and Flow has no telemetry. If you enable AI, you choose between your IDE's local agent and an Ollama-compatible endpoint.

**Can I export Markdown to Word or PDF from VS Code?**
Yes. Flow exports to `.docx` and PDF with tables, images, code blocks and rendered diagrams included.

**Which file types does Flow open besides Markdown?**
Word (`.docx`), PowerPoint (`.pptx`), PDF (`.pdf`), Excel/CSV/TSV (`.xlsx`, `.csv`, `.tsv`), HTML and slide decks (`.html`, `.htm`), plus Mermaid, D2, Graphviz DOT, BPMN, DMN, OpenFlowKit, Excalidraw, forms and `.openflow.json` diagrams.

---

## Documentation and community

- [Feature tour](https://github.com/kamransethi/flow-feature-tour) - run **Flow: Open feature tour** to download the guided tour of every editor, format and drawing surface in a new window.
- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [License](LICENSE.md)
- [Architecture](harness/docs/ARCHITECTURE.md) · [Development workflow](harness/docs/WORKFLOW.md)
- [Report an issue](https://github.com/kamransethi/Flow/issues) · [Discussions](https://github.com/kamransethi/Flow/discussions)

Flow is a community-maintained fork of the excellent **Markdown For Humans** extension from concretios, extended with visual editing, office viewers, spreadsheet and diagram workflows, knowledge graph tooling, export, and agent integration while staying open, local-first and free.

Built with care for people who think in Markdown.
