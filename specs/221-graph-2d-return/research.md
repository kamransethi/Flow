# Foam graph learnings — alive feel and Flow features

## Sections

- What made Foam's graph feel alive
- What the 2D prototypes borrow
- d3-force versions of the options
- Candidate features for Flow
- Already covered in Flow
- Sources

## What made Foam's graph feel alive

Studied from Foambubble's Foam extension: its current graph package (node
sizing, graph-utils state computation, palette, components) and older graph.js
versions (v0.14–v0.26) built on `force-graph` and d3-force.

- **Hover is a focus gesture, not only a tooltip.** The hovered node and its
  direct neighbours stay lit, everything else drops to ~0.05 opacity, links
  touching the hovered node highlight, and directional particles flow along
  those links. Selection and hover union into one focus set; links touching
  any origin highlight, with highlighted links the only ones carrying
  particles.
- **Drag is physical.** The d3 simulation reheats while dragging so linked
  neighbours respond and settle after release, instead of only the pointer's
  node moving.
- **Calm overview, active neighbourhood.** Particles stay off non-focused
  links (the older graph set particle width to 0 unless a link was
  highlighted), so the overview remains quiet until the user points at or
  selects something.
- **Scale carries meaning.** Node radius grows with degree; labels fade in
  with zoom; first load warms the layout, zooms in, then fits when the engine
  stops.
- **Data updates animate in place.** Filter and type toggles mutate the graph
  data delta in place so existing nodes keep their positions and reshape
  smoothly rather than relaying out from scratch.

## Exact Foam reference

`flow-repo-samples/foam-reference.html` is Foam's own shipped graph webview
(`@foam/graph-view` 0.40.0, built from the upstream repository at
`foambubble/foam`, `main.js` and `main.css` inlined) fed the exact same graph
data: 101 nodes (93 notes, 7 tag nodes, 1 placeholder) and 280 links, with
VS Code Dark+ theme variables and default Foam settings. It is the baseline
showing what Foam users see today alongside variants A, B and C. A small mock
`acquireVsCodeApi` stands in for the VS Code host and posts the graph/style
messages the extension sends.

## What the 2D prototypes borrow

All three prototypes in this spec (`spec.md`) now share:

- Hover-neighbourhood focus: hovering lights the node and neighbours, dims
  other nodes/links, shows the neighbourhood labels, highlights incident links
  blue outbound / amber backlink, and flows sparks along them (respecting
  `Link spark flow` and `Reduced motion`). Leaving restores the overview;
  hovering never opens the detail card or moves the camera, so click still
  owns selection.
- Selection and hover union, matching Foam's focus model: the focus set is the
  union of each origin node and its direct neighbours; links touching any
  origin are highlighted.
- Spring-linked drag: a small damped spring layer (home spring + link springs)
  pulls linked neighbours while a node is dragged; on release the dropped node
  keeps its new home, neighbours spring back and the overview fit updates.
  This preserves each variant's deterministic entrance targets without
  reheating the layout forces.
- Degree-scaled nodes and reduced-motion behaviour (already present) stay.

## d3-force versions of the options

`flow-repo-samples/prototype-{a,b,c}-flow-repo-d3-force.html` rebuild the three
Flow repo samples on `d3-force` 3.0.0 directly, without the `force-graph`
wrapper. `force-graph` itself is a canvas/zoom wrapper around `d3-force`; these
files inline the `d3-force` UMD bundle from Flow's existing `node_modules` and
add a small local canvas engine for camera, pointer hover/click/drag, curved
links, travelling particles, node drawing and frame hooks. The app code keeps
its `G.d3Force(...)` setup, warmup ticks, entrances, labels and spring drag, so
they are a library-to-library comparison against the `force-graph` versions on
the same 101-node / 280-link vault and titles.

## Candidate features for Flow

Candidates to consider after the owner picks a 2D direction; none is committed
to production here.

| Candidate | Evidence from Foam | Fit in Flow | Notes / risk |
| --- | --- | --- | --- |
| Hover-neighbourhood focus in the Knowledge Graph | Foam's `computeFocusSets` / `getNodeState` / `getLinkState` light origin + neighbours and lessen everything else on hover | Strong. Flow already ships `neighborDepth`, `linkFlow` and label modes; current hover adds a ring, label priority and tooltip only (`src/webview/graph-panel/foam/lib/graph-2d-renderer.ts`) | Could seed focus at `neighborDepth` and be offered as a setting/toggle because dimming on every hover may be busy in dense vaults. Needs keyboard/focus parity and reduced-motion tests. |
| Spark flow on hovered links | Older Foam graph ran particles only on highlighted links, including hovered links | Natural extension of the existing `linkFlow` setting; prototypes show it keeps the overview calm | Respect `linkFlow: off` and reduced motion; avoid extra work per frame when nothing is focused. |
| Hover sparks in 3D view | Same state model applies to 2D and 3D Foam canvases | Keep 2D and 3D focus semantics aligned if hover focus ships | Requires touching the three.js GPU 2D renderer and parity tests across both views. |
| Spring/return drag feel for the 2D graph | Foam's simulation responds to drag and settles naturally | Production's GPU 2D renderer already reheats on drag (`graph-2d-renderer.ts`); a home-spring or free-layout choice would shape the feel per layout direction | If a free atlas layout wins, dropped positions may persist instead of returning home; test deterministic layouts after replay/filters. |
| Multi-select / Shift-click compare | Foam unions multiple selected nodes into the focus set with Shift-click | Optional; useful for comparing two notes' neighbourhoods in a dense vault | Current Flow selection is one node. Adds selection and detail-card UI complexity; defer until there is demand. |

## Already covered in Flow

These Foam ideas were checked and are not new work:

- **Zoom-gated labels**: Flow has `labelMode` (`hover` / `zoom` / `always`)
  plus `labelFade` in graph settings.
- **Degree-based node sizing**: Flow uses `nodeTypeSizeScale` and graph data
  degree scaling (`src/webview/graph-panel/foam/lib/graph-node-size.ts`,
  `graph-2d-data.ts`).
- **Filter updates keeping positions**: the 2D data builder preserves prior
  positions across filter changes (`graph-2d-data.ts`), matching Foam's
  in-place delta approach.
- **Node type filters with counts**: Flow's settings sheet already offers show
  toggles for tags, attachments, images and placeholders.
- **Link sparks / flow direction and neighbour depth**: existing
  `linkFlow` (`forward` / `off` / `reverse`) and `neighborDepth` settings.

## Flow repo sample vault

`flow-repo-samples/` repeats the three prototypes with the Flow repository's
own documentation instead of the synthetic vault: all markdown under `docs/`,
`harness/docs/`, `.agents/skills/`, plus root docs and harness README files
(93 notes, 6 folder clusters: ADR 39, Skills 21, Docs site 15, Harness 10,
Analysis 3, Overview 5). Links are real markdown links between those notes,
ADR frontmatter `amends` / `amendedBy` / `related` relations, and resolved
wikilinks (280 links). The one unresolved link in `CHANGELOG.md` (an old
CLI page in the docs site) appears as a missing note. The docs
carry no frontmatter tags, so the 7 tags (`graph`, `harness`, `testing`,
`design`, `agents`, `docs`, `release`) are derived from note titles and paths
to exercise the tag hub. Code fences and inline code are ignored when
extracting links. Node titles use Flow's own document title rule
(`parseMarkdownFile`: frontmatter `title`, else first H1 outside code/comments,
else file basename) in all three variants and the Foam reference, matching how
Flow's production graph labels notes.

## Sources

- Foambubble Foam repository (upstream Foam graph package and older graph.js
  versions, v0.14–v0.26); studied offline for this spec.
- Flow production sources referenced above under `src/webview/graph-panel/`.
