/** @jest-environment jsdom */
/**
 * Spec 221 T013: neutral 1k+ node fixture exercising the large-vault layer —
 * precomputed adjacency/link indexes, quadtree collide warmup, label priority,
 * collision boxes, cap and settling performance.
 */
import { computeVisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import { createGraphModel } from "../../../webview/graph-panel/foam/lib/graph-utils";
import { buildGraph2DData } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import { createGraph2DSimulation } from "../../../webview/graph-panel/foam/lib/graph-2d-simulation";
import {
  selectLabels,
  type LabelCandidate,
} from "../../../webview/graph-panel/foam/lib/label-selection";
import type { NodeInfo } from "../../../webview/graph-panel/foam/protocol";

function largeVisibleGraph(folderCount = 12, notesPerFolder = 100) {
  const nodeInfo: Record<string, NodeInfo> = {};
  const nodes: Array<{ id: string }> = [];
  const links: Array<{ source: string; target: string }> = [];
  let previous: string | null = null;
  for (let f = 0; f < folderCount; f++) {
    const folder = `folder-${String(f).padStart(2, "0")}`;
    for (let n = 0; n < notesPerFolder; n++) {
      const id = `/vault::${folder}/note-${String(n).padStart(3, "0")}.md`;
      const info: NodeInfo = {
        id,
        type: "note",
        title: `Note ${f}-${n}`,
        properties: {},
        tags: n % 10 === 0 ? [{ label: `topic-${f % 5}` }] : [],
      };
      nodeInfo[id] = info;
      nodes.push({ id });
      if (previous) links.push({ source: previous, target: id });
      previous = id;
      if (n % 5 === 0 && n < notesPerFolder - 3) {
        links.push({
          source: id,
          target: `/vault::${folder}/note-${String(n + 3).padStart(3, "0")}.md`,
        });
      }
    }
  }
  const visible = computeVisibleGraph(
    createGraphModel({ nodeInfo, links }),
    {},
    [],
    null,
    "full",
  );
  return visible;
}

function candidate(
  id: string,
  degree: number,
  x: number,
  tag = false,
): LabelCandidate {
  return { id, degree, x, y: 0, width: 40, height: 12, tag };
}

describe("large vault fixture (spec 221 T013)", () => {
  it("builds 1k+ nodes with precomputed adjacency and link indexes", () => {
    const visible = largeVisibleGraph();
    expect(visible.nodes.length).toBeGreaterThan(1000);
    const data = buildGraph2DData(visible, { nodeSizeMultiplier: 2 });
    expect(data.nodes.length).toBeGreaterThan(1000);
    expect(data.adjacency.size).toBe(data.nodes.length);
    expect(data.linksByKey.size).toBe(data.links.length);
    let incidence = 0;
    for (const bucket of data.adjacency.values()) incidence += bucket.length;
    expect(incidence).toBe(
      data.links.reduce(
        (sum, link) => sum + (link.sourceId === link.targetId ? 1 : 2),
        0,
      ),
    );
    for (const link of data.links) {
      expect(link.sourceNode).toBe(data.byId.get(link.sourceId));
      expect(link.targetNode).toBe(data.byId.get(link.targetId));
      expect(data.linksByKey.get(link.key)).toBe(link);
      expect(data.adjacency.get(link.sourceId)).toContain(link);
      if (link.sourceId !== link.targetId) {
        expect(data.adjacency.get(link.targetId)).toContain(link);
      }
    }
  });

  it("warms a 1k+ node quadtree-collide layout within a bounded time", () => {
    const data = buildGraph2DData(largeVisibleGraph(), {
      nodeSizeMultiplier: 2,
    });
    const started = Date.now();
    const handle = createGraph2DSimulation(data, {
      forces: { collide: 1, repel: 10, link: 30, velocityDecay: 0.4 },
    });
    const elapsed = Date.now() - started;
    expect(handle.simulation.nodes().length).toBe(data.nodes.length);
    for (const node of data.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    expect(elapsed).toBeLessThan(8000);
    handle.stop();
  });

  it("selects at most 64 non-focused labels and resolves collisions by priority", () => {
    const nodes: LabelCandidate[] = [];
    for (let i = 0; i < 1200; i++) {
      nodes.push({
        ...candidate(`n-${i}`, i % 17, (i % 20) * 60, i % 23 === 0),
        y: Math.floor(i / 20) * 20,
      });
    }
    const picked = selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: new Set(),
      neighborIds: new Set(),
      nodes,
      maxNonFocused: 64,
    });
    expect(picked.size).toBe(64);
    expect([...picked].some((id) => Number(id.slice(2)) % 23 === 0)).toBe(true);
  });
});

describe("label priority order (spec 221 T013)", () => {
  const at = (id: string, tag = false) => candidate(id, 1, 0, tag);
  const pick = (
    nodes: LabelCandidate[],
    extra: Partial<Parameters<typeof selectLabels>[0]> = {},
  ) =>
    selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: new Set(),
      neighborIds: new Set(),
      nodes,
      ...extra,
    });

  it("ranks hover > selected > focus neighbour > tag > degree", () => {
    expect([
      ...pick([at("hover"), at("selected")], {
        hoverIds: new Set(["hover"]),
        selectedIds: new Set(["selected"]),
      }),
    ]).toEqual(["hover", "selected"]);
    expect([
      ...pick([at("selected"), at("neighbour")], {
        selectedIds: new Set(["selected"]),
        neighborIds: new Set(["neighbour"]),
      }),
    ]).toEqual(["selected"]);
    expect([
      ...pick([at("neighbour"), at("tag", true)], {
        neighborIds: new Set(["neighbour"]),
      }),
    ]).toEqual(["neighbour"]);
    expect([...pick([at("tag", true), at("note")])]).toEqual(["tag"]);
    expect([
      ...pick([candidate("low", 1, 0), candidate("high", 9, 0)]),
    ]).toEqual(["high"]);
  });

  it("does not count focused labels toward the non-focused cap", () => {
    const nodes: LabelCandidate[] = [at("hover"), at("selected")];
    for (let i = 0; i < 70; i++) {
      nodes.push(candidate(`n-${i}`, i, 200 + i * 100));
    }
    const picked = pick(nodes, {
      hoverIds: new Set(["hover"]),
      selectedIds: new Set(["selected"]),
      maxNonFocused: 64,
    });
    expect(picked.size).toBe(66);
    expect(picked.has("hover")).toBe(true);
    expect(picked.has("selected")).toBe(true);
  });

  it("resolves collision boxes through the spatial hash grid", () => {
    const nodes = [
      candidate("hub", 9, 10),
      candidate("low", 1, 30),
      candidate("far", 2, 300),
    ];
    expect([...pick(nodes)].sort()).toEqual(["far", "hub"]);
  });
});
