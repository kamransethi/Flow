# Feature Specification: graph-2d-return

**Mockup**: `specs/221-graph-2d-return/graph-2d-return.html`
**Spec**: `221-graph-2d-return`
**Created**: 2026-12-26
**Status**: In validation — Variant A Constellation Bloom approved by Kamran 2026-12-28 22:15 EST (plan G1–G4); APPSERV implementation complete, pending coordinator gate. Owner hand-test follow-up 2026-12-29 11:37 EST supersedes the detail-card part of G3/G4: remove the detail panel and open document nodes directly.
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

**Owner decision (2026-12-28 22:15 EST):** Variant A — Constellation Bloom is
the chosen direction, built directly on `d3-force` 3.0.0 with a Canvas2D
engine and no `force-graph` wrapper (plan gates G1–G4 approved). Variants B
(Folder Orbits) and C (Reading Atlas) are out of scope and remain reference
prototypes only. The implementation now ships production 2D/Folders through
the lazy `graph-engine` bundle (ADR 0041); see `plan.md` and `tasks.md`.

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

Production mapping (shipped): the chosen renderer replaces the 2D path that
`src/webview/graph-panel/foam/components/graph-canvas.ts` mounts via
`graph-2d-renderer.ts` with the lazy Canvas2D `graph-engine` bundle
(`graph-2d-canvas-engine.ts`, `graph-2d-bloom.ts`, `graph-2d-live-drag.ts`,
`graph-2d-render.ts`, `graph-2d-labels.ts`), keeping the existing
`foam-graph.ts` prop/event contract, `src/webview/graph-panel/graphWebview.ts`
shell and palette helpers in `src/webview/graph-panel/foam/lib/`.

**Owner update (2026-12-29 11:37 EST, supersedes the detail-card part of G3/G4):**
the shipped production Knowledge Graph removes the selected-note detail panel
entirely. Clicking a resolved document/note node opens it directly in Flow via
`graph.openNote` — no panel and no intermediate card. Clicking a tag, missing
note or synthetic folder hub only focuses the node and its neighbourhood
(focus chip, arcs, camera framing) without opening or creating anything; those
actions stay in the issues tray where they already live. Hover focus, search,
the focus chip, and background/Esc/Reset/F clear stay. The prototype cards
remain reference-only.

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

Production mapping: out of scope — owner chose variant A; variant B stays a
reference prototype only, sharing the same 2D view contract as variant A.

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

Production mapping: out of scope — owner chose variant A; variant C stays a
reference prototype only, sharing the same 2D view contract as variant A.

## Decisions

- **Variant A chosen, built on direct `d3-force`**: the owner approved pure
  Constellation Bloom on 2026-12-28 with the `d3-force` 3.0.0 prototype
  (`prototype-a-flow-repo-d3-force.html`) as reference. Production keeps
  `d3-force` and its Canvas2D engine, adds no `force-graph` wrapper to
  `package.json` or the lockfile, and implements no B or C code.
- **Prototype library reference only**: `force-graph@1.52.1` (UMD bundle)
  stays inlined in the standalone HTML prototypes so files open from disk
  offline; it is never added to `package.json`.
- **d3-force prototypes (no wrapper)**: `flow-repo-samples` A / B / C include
  direct `d3-force` 3.0.0 variants beside a local canvas engine that keeps the
  prototype contract (`G.d3Force`, `graphData`, `zoom`, `centerAt`,
  `graph2ScreenCoords`, hover/click/drag callbacks, curved links, particles,
  node draw callback and frame hooks). Variant A is the production reference;
  B/C stay comparison prototypes.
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
  shows no panel or camera move; clicking a document node opens it directly in
  Flow and still shows the focus chip and camera framing. Tags, missing notes
  and folder hubs focus without opening; production ships no detail panel.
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
  canvas with screen-space labels and collision culling; production ships the
  Canvas2D engine on direct `d3-force` as a lazy `graph-engine` bundle behind
  `graph-2d-renderer.ts` (ADR 0041).
- **Static shell**: the prototypes' header, legend, toolbar, detail card and
  dev strip mirror the existing Knowledge Graph chrome. Production keeps the
  real Flow shell and controls without the detail card (owner update
  2026-12-29): `Link animation` drives the link spark flow, the persisted
  `Reduced motion` setting ORs with the OS preference, and `Refresh`
  (owner rename of the prototype `Replay entrance` label, 2026-12-29;
  behaviour unchanged, still `replayEntrance()`) is 2D-only. Prototype-only dev strip, toasts and sample vault are not
  shipped.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open `graph-2d-return.html` | Chooser page shows the three cards (A/B/C), each with its summary, full-window link and live preview iframe. |
| Open any prototype | Flow-dark shell loads, sample vault warms the layout, then that variant's entrance plays and settles at the fit view with `100%` readout. |
| Click `Replay entrance` | Clears focus, keeps current node positions as targets, resets the variant's start pose and replays the entrance (snaps when reduced motion is on). |
| Hover a node | Lights the hovered node and its neighbours: other nodes dim, incident links highlight blue outbound / amber backlink with travelling sparks (unless flow is off or reduced motion is on), labels focus on the neighbourhood, and a hover ring plus compact tooltip with title, folder/path or tag/missing note context follow the pointer. Leaving restores the overview. |
| Click a document/note node | Opens it directly in Flow (`graph.openNote`) and focuses it: focus chip, dimmed non-neighbours, highlighted links and snap-framed camera. No detail panel. Clicking during an entrance settles it first. |
| Click a tag, missing note or folder hub | Focuses that node and neighbourhood with the focus chip/arcs/camera; does not open, create or show a panel. Missing-note Fix link/Create note remain in the issues tray. |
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

- Production reuses the Flow dark Knowledge Graph shell and maps every
  prototype colour onto the existing `--graph-*` tokens and palette helpers in
  `src/webview/graph-panel/foam/lib/`; no prototype hex literals ship.
- Node colours use the folder palette from the existing graph renderer (blue,
  violet, green, orange-amber, teal, pink, yellow, sky, neutral), gold for
  tags, coral dashed rings for missing notes, blue for outbound focus links
  and amber for backlinks, matching `colors.ts` / `palette.ts` and the legend.
- Constant screen-space nodes and labels keep text crisp at every zoom;
  labels are visible by default at the fit view (notes over tags/missing,
  degree, with hover/selected/focus neighbours always kept; multi-position
  fallback boxes and collision boxes), a 64-label non-focus cap and clipped to
  the stage. Disconnected/orphan notes stay anchored near their folder or
  inside the main graph bounds, and fit centres the whole graph.
- The chooser page remains a lightweight dark index; it does not carry the
  graph shell, and prototype-only dev strip/toasts/sample vault stay there.

## Out of scope

- Variants B (Folder Orbits) and C (Reading Atlas), any A+C/B hybrid, or their
  orbit/atlas layouts, guide rings, folder pills or label-pill style: the
  owner chose pure Variant A, and B/C stay reference prototypes only.
- Restoring `force-graph` in `package.json` / the lockfile, or adding a new
  graph dependency.
- Rebuilding the synthetic-vault originals on `d3-force`; the d3-force
  versions use the Flow repo docs vault samples.
- Changes to the 3D renderer/files, Folders depth-ring controls, host
  messages/commands/settings registry/export pipeline or sample-vault
  generation (beyond the additive `display.reducedMotion` payload setting).
- Prototype-only chrome: bottom-left dev strip, Folders/3D "stays as shipped"
  toasts, or the prototype's 64-note sample vault in production.
- Publishing, releasing, merging or pushing from this implementation lane;
  the coordinator/SHITBOX owns the gate and finish.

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
- Implemented verification: focused Jest covers the lazy loader/host URI,
  Bloom layout/entrance determinism, palette/legend agreement, label priority
  and collision, spring drag, settings normalization, dispose and bundle
  presence. Playwright covers `graph-bloom.spec.ts` (entrance/Replay,
  reduced motion, hover/focus/arcs/tooltip/direct-open/clear paths, spring
  drag, controls/export, lazy load, Folders depth, 1k+ vault label cap) plus
  updated `graph-webview.spec.ts`, `graph-polish.spec.ts` and graph visual
  baselines; `src/__tests__/e2e/17-knowledge-graph.spec.ts` exercises the real
  webview CSP and panel search/focus wiring with no detail panel DOM.
- Regression follow-up (2026-12-29): the hand-test 44-node/128-link shape
  (19 notes, 21 tags, 4 missing notes, unlinked root orphan, long titles) is
  covered by `src/__tests__/playwright/graph-bloom-layout.spec.ts` <!-- lint-docs-ignore -->
  and `specs/221-graph-2d-return/debug.md` records the root causes (hidden
  `zoom` threshold, missing Bloom centre/orphan anchor, inflated fit bounds)
  and why gate/acceptance missed them. It asserts visible note labels, orphan
  bounds and centred fit at fit zoom (plus Replay, reduced motion,
  interactions and the 1k-vault label cap). The 44-node click E2E asserts the
  direct `graph.openNote` URI and that `#graphDetailCard` is absent from the
  DOM; unit tests cover per-kind routing (note opens; tag, missing note and
  folder hub focus only). Screenshots are `labels-44-before.png`,
  `labels-44-dark.png`, `labels-44-light.png` (forced light token scope, hashes
  differ), `node-click-44.png` (clicked note, no panel) and
  `large-vault-labels.png` under `specs/221-graph-2d-return/acceptance/graph-2d-return/`.
- Release bundle evidence (2026-12-28): `dist/graph.js` 915,192 B versus the
  975,774 B baseline (−60,582 B; budget 1,007,616 B), lazy
  `dist/graph-engine.js` 81,473 B (budget 90,112 B) and `dist/graph.css`
  211,804 B versus 213,026 B (budget 233,472 B). `force-graph` is absent from
  `package.json`, `package-lock.json` and the bundles.
- Fresh rendered screenshots under
  `specs/221-graph-2d-return/acceptance/graph-2d-return/` <!-- lint-docs-ignore -->
  with `npm run acceptance:verify -- specs/221-graph-2d-return/acceptance/graph-2d-return.md`
  before any row is marked complete.
- `npm run gate` (coordinator lane).

## Files

| File | Role |
| --- | --- |
| `specs/221-graph-2d-return/spec.md` | This specification (In validation, Variant A shipped). |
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
| `specs/221-graph-2d-return/debug.md` | Follow-up defect record: hidden labels, flung orphan, off-centre fit — root causes and regression checks. |
| `specs/221-graph-2d-return/acceptance/graph-2d-return.frames.json` | Extracted frame manifest. |
| `specs/221-graph-2d-return/acceptance/graph-2d-return.md` | Frame acceptance checklist (Variant A shipped; B/C rows remain `todo` prototype-only). |
| `docs/adr/0041-canvas2d-d3-force-graph-engine.md` | ADR: Canvas2D d3-force engine and lazy `graph-engine` bundle. |
