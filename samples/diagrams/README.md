# Diagram samples

Open any note in this folder with Flow (`Flow → Open in Flow editor`) to test
inline diagram fences. Each note holds one supported inline text-diagram type:

| Note | Fence | Renderer | Needs |
| --- | --- | --- | --- |
| `01-inline-mermaid.md` | ` ```mermaid ` | bundled Mermaid | nothing |
| `02-inline-ofk.md` | ` ```ofk ` | bundled OpenFlowKit | nothing |
| `03-inline-d2.md` | ` ```d2 ` | `d2` CLI | [D2 installed](https://d2lang.com/tour/install) |
| `04-inline-dot.md` | ` ```dot ` | Graphviz `dot` CLI | [Graphviz installed](https://graphviz.org/download/) |

## What to try on each card

- Hover the card → toolbar: **Open in diagram viewer**, **Edit** (inline split
  editor), **Copy**, **Export**, **⋯**.
- Double-click the card → diagram viewer tab (pan, zoom, minimap).
- In the viewer: **Edit source** → source pane + live preview + **Apply to note**.
- In the card's **⋯** menu: **Edit inline** (split editor inside the note) and
  **Open in text editor** (opens the note's raw Markdown in VS Code's text
  editor, scrolled to the fence).

D2 and DOT render through a CLI; if the CLI is missing the card shows an
install link and **Check again**.
