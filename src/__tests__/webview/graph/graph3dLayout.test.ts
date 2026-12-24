import {
  canonicalDirection3D,
  computeConstellations,
  computeFocusView3D,
  computeGraph3DLayout,
  OTHER_FOLDERS_KEY,
  overviewDistance3D,
  ROOT_PATH_KEY,
} from "../../../webview/graph-panel/foam/lib/graph-3d-layout";
import {
  defaultGraphSettings,
  normalizeGraphSettings,
} from "../../../webview/graph-panel/graphSettings";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import type {
  GraphModelNode,
  GraphModelLink,
} from "../../../webview/graph-panel/foam/lib/types";

function node(
  id: string,
  type = "note",
  extra: Partial<GraphModelNode> = {},
): GraphModelNode {
  return {
    id,
    type,
    title: id.split("::").pop() ?? id,
    properties: {},
    tags: [],
    neighbors: [],
    links: [],
    ...extra,
  };
}

function visible(
  nodes: GraphModelNode[],
  links: GraphModelLink[] = [],
): VisibleGraph {
  const nodeInfo: Record<string, GraphModelNode> = {};
  for (const n of nodes) nodeInfo[n.id] = n;
  const idOf = (e: GraphModelLink["source"]): string =>
    typeof e === "object" ? e.id : e;
  for (const link of links) {
    const a = nodeInfo[idOf(link.source)];
    const b = nodeInfo[idOf(link.target)];
    if (!a || !b) continue;
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
    a.links.push(link);
    b.links.push(link);
  }
  return { nodeInfo, nodes: nodes.map((n) => ({ id: n.id })), links };
}

describe("graph 3d constellations (spec 183)", () => {
  it("groups notes by their real workspace folders and keeps tags separate", () => {
    const graph = visible([
      node("/ws::docs/guides/a.md"),
      node("/ws::docs/guides/b.md"),
      node("/ws::docs/specs/c.md"),
      node("/ws::journal/d.md"),
      node("/ws::README.md"),
      node("design", "tag"),
    ]);
    const { constellations, tags } = computeConstellations(graph);
    expect(constellations.map((c) => c.label)).toEqual([
      "docs/guides",
      "docs/specs",
      "journal",
      "Workspace root",
    ]);
    expect(constellations[0].ids).toEqual([
      "/ws::docs/guides/a.md",
      "/ws::docs/guides/b.md",
    ]);
    expect(constellations[3].key).toBe(ROOT_PATH_KEY);
    expect(tags).toEqual(["design"]);
  });

  it("caps constellations at the eight busiest folders and merges the rest into Other folders", () => {
    const nodes: GraphModelNode[] = [];
    for (let i = 0; i < 10; i++) {
      for (let k = 0; k <= i; k++) {
        nodes.push(node(`/ws::folder-${i}/note-${k}.md`));
      }
    }
    const { constellations } = computeConstellations(visible(nodes));
    expect(constellations).toHaveLength(9);
    expect(constellations.slice(0, 8).map((c) => c.key)).toEqual([
      "folder-9",
      "folder-8",
      "folder-7",
      "folder-6",
      "folder-5",
      "folder-4",
      "folder-3",
      "folder-2",
    ]);
    const other = constellations[8];
    expect(other.key).toBe(OTHER_FOLDERS_KEY);
    expect(other.label).toBe("Other folders");
    expect(other.count).toBe(3);
    expect(other.colorIndex).toBe(-1);
  });

  it("places missing notes beside a linked source and marks tag/missing edges", () => {
    const source = node("/ws::journal/2026/day.md");
    const missing = node("/ws::missing:note:q3-plan", "placeholder", {
      properties: { isMissing: true },
    });
    const tag = node("design", "tag");
    const links: GraphModelLink[] = [
      { source: source.id, target: missing.id, isResolved: false },
      { source: tag.id, target: source.id },
    ];
    const graph = visible([source, missing, tag], links);
    const layout = computeGraph3DLayout(graph);
    const sourceIndex = layout.byId.get(source.id);
    const missingIndex = layout.byId.get(missing.id);
    expect(sourceIndex).toBeDefined();
    expect(missingIndex).toBeDefined();
    const sourceNode = layout.nodes[sourceIndex as number];
    const missingNode = layout.nodes[missingIndex as number];
    expect(missingNode.isMissing).toBe(true);
    expect(missingNode.clusterIndex).toBe(sourceNode.clusterIndex);
    expect(layout.clusters.map((c) => c.label)).toEqual(["journal/2026"]);
    expect(layout.edges.find((e) => e.isMissingEdge)).toBeDefined();
    expect(layout.edges.find((e) => e.isTagEdge)).toBeDefined();
    expect(layout.tagCount).toBe(1);
    expect(layout.missingCount).toBe(1);
  });

  it("lays out deterministically regardless of node ordering", () => {
    const nodes = [
      node("/ws::a/one.md"),
      node("/ws::b/two.md"),
      node("/ws::a/three.md"),
    ];
    const graph = visible(nodes, [
      { source: nodes[0].id, target: nodes[1].id },
    ]);
    const first = computeGraph3DLayout(graph);
    const second = computeGraph3DLayout({
      ...graph,
      nodes: [...graph.nodes].reverse(),
    });
    expect(first.nodes.map((n) => n.id)).toEqual(second.nodes.map((n) => n.id));
    for (let i = 0; i < first.nodes.length; i++) {
      expect(first.nodes[i].x).toBeCloseTo(second.nodes[i].x, 6);
      expect(first.nodes[i].y).toBeCloseTo(second.nodes[i].y, 6);
      expect(first.nodes[i].z).toBeCloseTo(second.nodes[i].z, 6);
      expect(Number.isFinite(first.nodes[i].x)).toBe(true);
      expect(Number.isFinite(first.nodes[i].y)).toBe(true);
      expect(Number.isFinite(first.nodes[i].z)).toBe(true);
    }
    expect(first.boundsRadius).toBeGreaterThan(0);
    expect(overviewDistance3D(first, 1.7)).toBeGreaterThan(0);
  });

  it("frames a note neighbourhood near the target and a tag at the vault centre", () => {
    const center = node("/ws::docs/hub.md");
    const leafA = node("/ws::docs/a.md");
    const leafB = node("/ws::docs/b.md");
    const tag = node("design", "tag");
    const graph = visible(
      [center, leafA, leafB, tag],
      [
        { source: center.id, target: leafA.id },
        { source: center.id, target: leafB.id },
        { source: center.id, target: tag.id },
      ],
    );
    const layout = computeGraph3DLayout(graph);
    const noteView = computeFocusView3D(
      layout,
      center.id,
      canonicalDirection3D(),
      1.6,
    );
    expect(noteView.distance).toBeGreaterThanOrEqual(38);
    expect(noteView.distance).toBeLessThanOrEqual(120);
    const dirLen = Math.hypot(
      noteView.direction.x,
      noteView.direction.y,
      noteView.direction.z,
    );
    expect(dirLen).toBeCloseTo(1, 5);
    const note = layout.nodes[layout.byId.get(center.id) as number];
    expect(noteView.target.x).toBeCloseTo(note.x, 5);
    expect(noteView.target.y).toBeCloseTo(note.y, 5);

    const tagView = computeFocusView3D(
      layout,
      tag.id,
      canonicalDirection3D(),
      1.6,
    );
    expect(tagView.target.x).toBeCloseTo(layout.boundsCenter.x, 5);
    expect(tagView.target.y).toBeCloseTo(layout.boundsCenter.y, 5);
  });

  it("defaults and normalises the 3D Auto-orbit setting", () => {
    expect(defaultGraphSettings().autoOrbit).toBe(true);
    expect(normalizeGraphSettings({ autoOrbit: false }).autoOrbit).toBe(false);
    expect(normalizeGraphSettings({ autoOrbit: "nope" }).autoOrbit).toBe(true);
    expect(normalizeGraphSettings({}).autoOrbit).toBe(true);
  });
});
