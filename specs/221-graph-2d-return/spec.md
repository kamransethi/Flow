# Feature Specification: graph-2d-return

**Mockup**: `specs/221-graph-2d-return/graph-2d-return.html`
**Spec**: `221-graph-2d-return`
**Created**: 2026-12-26
**Status**: Approved — Variant A Constellation Bloom, plan G1–G4 approved by Kamran 2026-12-28 22:15 EST; APPSERV implementation lane
**Workflow**: mockup-frames

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Problem

The current 2D Knowledge Graph renders through a bespoke three.js orthographic
renderer (spec 184); the earlier `force-graph` canvas wrapper was removed from
`package.json` when that landed. The owner misses the expressive opening of the
older cinematic graph prototypes — nodes that start aligned or converged, a
camera that pulls back from a close frame, and crisp labels — and wants to
compare returning to the `force-graph` 2D library before committing to a
renderer change.

This spec captures three standalone prototypes of the 2D Knowledge Graph built
on `force-graph` 1.52.1 with the same Flow dark shell, sample vault, detail
card and control surface. They differ only in layout, entrance choreography
and focus behaviour so the owner can pick one (A, B or C) to take forward.
All three also recover the "alive" feel of Foam's original graph plugin:
hovering lights a node's neighbourhood (dims the rest, highlights incident
links and flows sparks along them), and dragging a node pulls linked
neighbours along springs before they settle home. Foam feature learnings for
Flow are recorded in `specs/221-graph-2d-return/research.md`.
Nothing here is implemented in the extension yet; the spec stays Draft until a
variant is chosen and the acceptance rows are worked.

`flow-repo-samples/` also carries the same A / B / C options rebuilt directly on
`d3-force` 3.0.0 with a local canvas renderer instead of the `force-graph`
wrapper (the library underneath Foam and `force-graph`), so the owner can
compare both 2D libraries on the Flow repo docs vault with the same titles,
layouts, entrances and focus model.

## Frame requirements

### 2d-variant-a — Constellation Bloom

Mockup frame: `2d-variant-a`

Required elements from the mockup:

- A — Constellation Bloom
- Open A — Constellation Bloom in a full window
- Live preview of prototype A — Constellation Bloom

Concrete requirements for the prototype `specs/221-graph-2d-return/prototype-a-constellation-bloom.html`:

- **Chooser frame**: the card heading, full-window link and live preview load
  `prototype-a-constellation-bloom.html` from the same spec folder.
- **Shell and sample vault**: Flow-dark Knowledge Graph header (brand, search,
  note/link counts, export and settings icons), legend, detail card, toolbar
  and prototype strip. Sample vault: 64 notes across 8 folders, 7 gold tag
  nodes and 4 dashed coral missing notes (75 nodes, 218 links); missing notes
  are reachable through their referencing notes.
- **Overview layout**: folder constellations on a ring around a central golden
  tag hub; folder colours match the legend; notes stay near their folder hub
  and tags sit at the centre.
- **Entrance**: nodes start collapsed on their folder hubs and tags near the
  centre; the camera opens zoomed into the busiest folder (Projects) while
  halo rings expand; notes bloom outward cluster by cluster with an ease-out
  stagger as the camera pulls back to the fit view, labels fade in and links
  fade up. `Replay entrance` repeats it from the current targets.
- **Focus**: hovering a node is a focus gesture (adapted from Foam): the
  hovered node and its neighbours stay lit, all other nodes dim, incident
  links highlight blue outbound / amber backlink with travelling particles,
  and the tooltip follows the pointer; leaving clears it. Clicking a node (or
  choosing a search result) opens the detail card and focus chip, dims
  unrelated notes, highlights the selected node plus neighbours with curved
  arcs (blue outbound, amber backlink) and travelling particles, and eases the
  camera to frame the neighbourhood. Background click, `Esc`, `Reset` or `F`
  clears focus and returns to the fit view.
- **Alive drag**: dragging a node moves it under the pointer while linked
  neighbours follow on damped springs tethered to their home positions; on
  release the dropped node keeps its new home, neighbours spring back and the
  overview fit updates. Replay snaps all nodes home before replaying.
- **Controls**: zoom in/out, Fit, Reset, `Ctrl`/`Cmd`+`F` search with keyboard
  navigation, hover tooltip, live spring drag, settings popover (`Link spark
  flow`, `Reduced motion`), Export PNG and the Folders / 3D toggles showing a
  "stays as shipped" toast.

Production mapping (not built yet): the chosen renderer would replace the 2D
path that `src/webview/graph-panel/foam/components/graph-canvas.ts` mounts via
`graph-2d-renderer.ts` and keep the existing `foam-graph.ts` prop/event
contract, `src/webview/graph-panel/graphWebview.ts` shell and palette helpers
in `src/webview/graph-panel/foam/lib/`.

### 2d-variant-b — Folder Orbits

Mockup frame: `2d-variant-b`

Required elements from the mockup:

- B — Folder Orbits
- Open B — Folder Orbits in a full window
- Live preview of prototype B — Folder Orbits

Concrete requirements for the prototype `specs/221-graph-2d-return/prototype-b-folder-orbits.html`:

- **Chooser frame**: the card heading, full-window link and live preview load
  `prototype-b-folder-orbits.html` from the same spec folder.
- **Shell and sample vault**: Flow-dark Knowledge Graph header (brand, search,
  note/link counts, export and settings icons), legend, detail card, toolbar
  and prototype strip. Sample vault: 64 notes across 8 folders, 7 gold tag
  nodes and 4 dashed coral missing notes (75 nodes, 218 links); missing notes
  are reachable through their referencing notes.
- **Overview layout**: folder hubs sit on a ring, each folder's notes hold two
  deterministic orbits around their hub with dotted guide rings and an outer
  coloured ring, tags orbit the centre, and uppercase folder pills label each
  hub.
- **Entrance**: all notes start as one horizontal row of beads on the centre
  line under a close camera; notes peel out to their folder orbits from the
  centre outward while the camera pulls back to fit, then guide rings, folder
  pills and links fade in. `Replay entrance` repeats it.
- **Focus**: hovering a note lights its neighbourhood exactly as in variant A
  (dimmed others, highlighted straight blue outbound / amber backlink links
  with particles, folder pills hidden while focused, cleared on leave). Clicking
  a node or search result opens the detail card and focus chip, dims unrelated
  notes and guide rings, highlights the selected node plus neighbours with
  straight blue outbound / amber backlink links and travelling particles, hides
  folder pills and eases the camera to frame the neighbourhood. Background
  click, `Esc`, `Reset` or `F` returns to the fit view.
- **Alive drag**: dragging a node moves it under the pointer while linked
  neighbours follow on damped springs tethered to their orbit homes; on release
  the dropped node keeps its new home, neighbours spring back to their orbit
  positions and the overview fit updates.
- **Controls**: zoom in/out, Fit, Reset, `Ctrl`/`Cmd`+`F` search with keyboard
  navigation, hover tooltip, live spring drag, settings popover (`Link spark
  flow`, `Reduced motion`), Export PNG and the Folders / 3D toggles showing a
  "stays as shipped" toast.

Production mapping (not built yet): same 2D view contract as variant A, with
the folder-orbit target layout replacing the folder-cluster force.

### 2d-variant-c — Reading Atlas

Mockup frame: `2d-variant-c`

Required elements from the mockup:

- C — Reading Atlas
- Open C — Reading Atlas in a full window
- Live preview of prototype C — Reading Atlas

Concrete requirements for the prototype `specs/221-graph-2d-return/prototype-c-reading-atlas.html`:

- **Chooser frame**: the card heading, full-window link and live preview load
  `prototype-c-reading-atlas.html` from the same spec folder.
- **Shell and sample vault**: Flow-dark Knowledge Graph header (brand, search,
  note/link counts, export and settings icons), legend, detail card, toolbar
  and prototype strip. Sample vault: 64 notes across 8 folders, 7 gold tag
  nodes and 4 dashed coral missing notes (75 nodes, 218 links); missing notes
  are reachable through their referencing notes.
- **Overview layout**: open, generously spaced force layout with no cluster
  pull; 13px semi-opaque label pills behind every visible label for reading
  (tags keep gold text), missing notes keep dashed rings and `(missing)`
  labels.
- **Entrance**: nodes start aligned in a compact grid under a ~1.6× camera;
  they sweep diagonally from the grid to the atlas layout while the camera
  pulls back to fit, labels and links fade in after the nodes. `Replay
  entrance` repeats it.
- **Focus**: hovering a note lights its neighbourhood (dimmed others,
  highlighted curved blue outbound / amber backlink links with particles and
  13px pill labels, cleared on leave). Clicking a node or search result opens
  the detail card and focus chip, dims unrelated notes, highlights the selected
  node and neighbours with curved blue outbound / amber backlink links,
  travelling particles and 13px pill labels, and eases the camera to frame the
  neighbourhood. Background click, `Esc`, `Reset` or `F` returns to the fit
  view.
- **Alive drag**: dragging a node moves it under the pointer while linked
  neighbours follow on damped springs tethered to their atlas positions; on
  release the dropped node keeps its new home, neighbours spring back and the
  overview fit updates.
- **Controls**: zoom in/out, Fit, Reset, `Ctrl`/`Cmd`+`F` search with keyboard
  navigation, hover tooltip, live spring drag, settings popover (`Link spark
  flow`, `Reduced motion`), Export PNG and the Folders / 3D toggles showing a
  "stays as shipped" toast.

Production mapping (not built yet): same 2D view contract as variant A, with
the open force layout and label-pill strategy replacing the cluster layout.

## Decisions

- **Prototype library, not a dependency yet**: `force-graph@1.52.1` (UMD
  bundle) is inlined in each standalone HTML so files open from disk offline.
  It is not added to `package.json`; only the chosen variant would restore the
  dependency (and its lockfile entry).
- **d3-force versions (no wrapper)**: the `flow-repo-samples` A / B / C options
  also exist on `d3-force` 3.0.0 directly
  (`prototype-{a,b,c}-flow-repo-d3-force.html`). The `d3-force` UMD bundle is
  inlined beside a local canvas engine that keeps the prototype contract the
  app code uses (`G.d3Force`, `graphData`, `zoom`, `centerAt`,
  `graph2ScreenCoords`, hover/click/drag callbacks, curved links, particles,
  node draw callback and frame hooks). Same Flow repo vault and titles, same
  warmup ticks on load, same entrances, labels and spring drag; no
  `force-graph` code remains in those files.
- **A — clustered constellation**: folder hubs on a ring driven by a custom
  cluster force, tags at the centre as the hub. The bloom starts on the folder
  hubs and the camera opens on the busiest folder hub (`k` 2.55) before easing
  to fit; halo rings and a soft glow run during the bloom.
- **B — folder orbits**: folder hubs and notes use deterministic target orbits
  attached by a custom orbit force, so the overview is stable regardless of
  force noise. The entrance starts as a single horizontal bead line and fans
  out with a left-to-right/rank stagger; folder pills and guide rings are
  overview-only and fade in after the camera move.
- **C — reading atlas**: free d3-force layout with stronger charge, longer
  links and larger collision radii for breathing room. Labels are 13px pills
  in screen space; comparison against A/B tests whether label-first typography
  is the clearest reading experience.
- **Shared focus model**: selection and hover union into one focus set, as in
  Foam. One node is selected at a time; hovering another node adds its
  neighbourhood to the focus set. Origin nodes stay lit, their neighbours stay
  regular, other nodes dim; links incident to an origin are blue outbound /
  amber backlink, with curved arcs (A/C, gentler in C) or straight lines (B)
  and travelling particles unless flow is off or reduced motion is on. Hovering
  shows no detail card or camera move; clicking still opens the card, chip and
  camera framing. The detail card lists outbound and backlinks (first four
  clickable) with copy/open actions.
- **Alive mechanics (Foam-inspired)**: hover-neighbourhood focus and sparks
  follow Foam's graph model; drag uses a light damped spring layer over the
  settled layout (home springs plus link springs) so neighbours respond while
  dragging and return home on release, while the dragged node's home becomes
  its drop position. This keeps the deterministic entrance targets intact
  without re-running the force simulation. Reduced motion disables particles
  and snaps entrances/camera, as before.
- **Motion**: entrances are choreographed procedurally with per-node easing
  and a camera tween calculated against node bounds; every variant supports
  `Replay entrance` and a `Reduced motion` setting that snaps to the end state
  and disables particles. Real user gestures cancel the camera tween.
- **Renderer seam**: all prototypes draw constant-screen-size nodes on a
  `force-graph` canvas with custom `nodeCanvasObject`, screen-space labels
  drawn in `onRenderFramePost` with collision culling, and variant-specific
  underlays. Selection, search, tooltip and card logic are shared.
- **Static shell**: the header, legend, toolbar, detail card and dev strip
  mirror the existing Knowledge Graph chrome. Prototype-only additions (the
  bottom-left dev strip and the `Link spark flow` / `Reduced motion` popover)
  are candidate controls, not production settings.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open `graph-2d-return.html` | Chooser page shows the three cards (A/B/C), each with its summary, full-window link and live preview iframe. |
| Open any prototype | Flow-dark shell loads, sample vault warms the layout, then that variant's entrance plays and settles at the fit view with `100%` readout. |
| Click `Replay entrance` | Clears focus, keeps current node positions as targets, resets the variant's start pose and replays the entrance (snaps when reduced motion is on). |
| Hover a node | Lights the hovered node and its neighbours: other nodes dim, incident links highlight blue outbound / amber backlink with travelling sparks (unless flow is off or reduced motion is on), labels focus on the neighbourhood, and a hover ring plus compact tooltip with title, folder/path or tag/missing note context follow the pointer. Leaving restores the overview. |
| Click a node | Focuses the note: detail card, focus chip, dimmed non-neighbours, highlighted links and snap-framed camera. Clicking during an entrance settles it first. |
| Click a detail-card link row | Re-focuses that target note/tag and updates the card, chip, links and camera. |
| Click background / press `Esc` | Clears focus, closes popovers/search first, and eases back to the fit view. |
| Click `Copy link` / `Copy tag` / `Open note` | Copies the wiki link or tag to the clipboard and shows a toast; `Open note` shows a prototype toast instead of opening the editor. |
| Type in search / `Ctrl`+`F` | Shows matching notes, tags and missing notes in a dropdown; arrow keys move the active row, `Enter` focuses it, `Esc` closes. |
| Zoom buttons / `Fit` / `Reset` / `F` / `0` | Eased camera zoom by 1.3× (clamped); Fit and Reset ease to the fit/focus bounds; `F` or `0` clears focus to fit when not typing. |
| Drag a node | Moves the node under the pointer while linked neighbours follow on damped springs from their home positions, with no focus change. On release the dropped node keeps its new home position, neighbours return home, the overview fit updates, and the live state stops once settled. |
| Toggle `Link spark flow` / `Reduced motion` | Spark particles turn off/on; reduced motion snaps entrance/camera transitions and disables particles. |
| `Export` | Downloads the current canvas as `graph-2d.png` (or the selected note's slug). |
| `Folders` / `3D` | Show a toast that those views stay as shipped in Flow; the prototypes compare 2D directions only. |
| Resize the viewport | Canvas, fit bounds and labels track the stage size through a `ResizeObserver`. |

## Design

- The prototypes reuse the Flow dark Knowledge Graph framing: near-black
  `#0a0c12` canvas, warm light text, gold accent, panel surfaces and the
  shared header/search/legend/toolbar/detail-card shell. Production
  implementation would map these onto the existing `--graph-*` and Flow
  tokens in the Knowledge Graph webview rather than hard-coded palette values.
- Node colours use the folder palette from the existing graph renderer (blue,
  violet, green, orange-amber, teal, pink, yellow, sky, neutral), gold for
  tags, coral dashed rings for missing notes, blue for outbound focus links
  and amber for backlinks, matching `colors.ts` / `palette.ts`.
- Constant screen-space nodes and labels keep text crisp at every zoom;
  labels are culled by priority (hover, selected, neighbours, tags, degree)
  with collision boxes and clipped to the stage.
- The chooser page remains a lightweight dark index; it does not carry the
  graph shell.

## Out of scope

- Building any of the three variants into the extension, or restoring
  `force-graph` in `package.json` / the lockfile, until the owner picks one.
- Rebuilding the synthetic-vault originals on `d3-force`; the d3-force
  versions use the Flow repo docs vault samples.
- Changes to the 3D renderer, Folders view, host messages, commands, settings
  registry, export pipeline or sample-vault generation.
- Production-level large-vault performance tuning, keyboard arrow navigation
  of graph nodes, wheel-zoom behavior parity details, or the full settings
  sheet beyond the two prototype toggles.
- Extracting a shared production renderer before a direction is chosen.

## Testing

- Prototype checks already exercised in a headless browser: all three HTML
  files load from disk, finish their entrances, focus via search and node
  click, clear focus via background click/Esc, replay, export a PNG, and load
  inside the chooser iframes with no console errors. Alive checks: hover lights
  the neighbourhood with sparks (off under flow-off and reduced motion), drag
  pulls linked neighbours and settles them home while keeping the dropped node,
  drag does not focus, and replay still runs from the new home.
- The `d3-force` versions (`flow-repo-samples/prototype-{a,b,c}-flow-repo-d3-force.html`)
  pass the same headless smoke on the Flow repo vault: 101 nodes / 280 links,
  natural entrance completes, hover focuses the neighbourhood with sparks,
  click focuses the card and empty-canvas click clears it, drag runs the live
  spring layer, wheel zoom changes the camera, replay re-runs the entrance,
  and they load inside the chooser with no console errors.
- Foam learnings and candidate Flow features are listed in
  `specs/221-graph-2d-return/research.md`; no production feature is committed
  until the owner chooses a direction.
- Once a variant is implemented: Playwright webview/panel tests for the
  Knowledge Graph (entrance/reduced-motion, focus framing, search, hover,
  detail card, toolbar toggles, export, links/folders behaviour) on each
  changed production surface.
- Fresh rendered screenshots under
  `specs/221-graph-2d-return/acceptance/graph-2d-return/` <!-- lint-docs-ignore -->
  with `npm run acceptance:verify -- specs/221-graph-2d-return/acceptance/graph-2d-return.md`
  before any row is marked complete.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/221-graph-2d-return/spec.md` | This specification (Draft). |
| `specs/221-graph-2d-return/research.md` | Foam graph learnings and candidate Flow features. |
| `specs/221-graph-2d-return/graph-2d-return.html` | Chooser mockup with three frame cards and live previews. |
| `specs/221-graph-2d-return/prototype-a-constellation-bloom.html` | Self-contained variant A prototype (`force-graph` inlined). |
| `specs/221-graph-2d-return/prototype-b-folder-orbits.html` | Self-contained variant B prototype (`force-graph` inlined). |
| `specs/221-graph-2d-return/prototype-c-reading-atlas.html` | Self-contained variant C prototype (`force-graph` inlined). |
| `specs/221-graph-2d-return/flow-repo-samples/index.html` | Chooser for the same three prototypes fed the Flow repo docs vault (93 notes, 7 derived tags, 1 missing note). |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-a-flow-repo.html` | Variant A on the Flow repo docs vault. |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-b-flow-repo.html` | Variant B on the Flow repo docs vault. |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-c-flow-repo.html` | Variant C on the Flow repo docs vault. |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-a-flow-repo-d3-force.html` | Variant A on the Flow repo docs vault using `d3-force` directly with the local canvas engine. |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-b-flow-repo-d3-force.html` | Variant B on the Flow repo docs vault using `d3-force` directly with the local canvas engine. |
| `specs/221-graph-2d-return/flow-repo-samples/prototype-c-flow-repo-d3-force.html` | Variant C on the Flow repo docs vault using `d3-force` directly with the local canvas engine. |
| `specs/221-graph-2d-return/flow-repo-samples/foam-reference.html` | Exact upstream Foam `foam-graph` component on the same Flow repo docs vault (reference baseline). |
| `specs/221-graph-2d-return/acceptance/graph-2d-return.frames.json` | Extracted frame manifest. |
| `specs/221-graph-2d-return/acceptance/graph-2d-return.md` | Frame acceptance checklist (all rows `todo`). |
