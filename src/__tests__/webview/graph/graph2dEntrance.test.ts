/** @jest-environment jsdom */
/**
 * Spec 221 T008/T009: the Bloom entrance plan is deterministic, starts
 * collapsed on folder hubs with tags at the origin, opens on the busiest
 * folder and snaps under reduced motion.
 */
import {
  BLOOM_START_ZOOM,
  bloomLinkAlpha,
  bloomNodePose,
  computeBloomLayout,
  planBloomEntrance,
} from "../../../webview/graph-panel/foam/lib/graph-2d-bloom";
import { BloomEntranceRunner } from "../../../webview/graph-panel/foam/lib/graph-2d-entrance";
import { Graph2DCamera } from "../../../webview/graph-panel/foam/lib/graph-2d-camera";
import { buildGraph2DData } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import type { Graph2DNode } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import { computeVisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import { createGraphModel } from "../../../webview/graph-panel/foam/lib/graph-utils";
import type { NodeInfo } from "../../../webview/graph-panel/foam/protocol";

function node(id: string, type = "note"): NodeInfo {
  return {
    id,
    type,
    title: id.split("::").pop() ?? id,
    properties: {},
    tags: [],
  };
}

function fixtureNodes() {
  const nodes = [
    node("/ws::docs/a.md"),
    node("/ws::docs/b.md"),
    node("/ws::docs/c.md"),
    node("/ws::docs/d.md"),
    node("/ws::docs/e.md"),
    node("/ws::journal/x.md"),
    node("/ws::journal/y.md"),
    node("/ws::notes/n.md"),
    { ...node("design", "tag"), title: "design" },
    { ...node("core", "tag"), title: "core" },
  ];
  const visible = computeVisibleGraph(
    createGraphModel({
      nodeInfo: Object.fromEntries(nodes.map((n) => [n.id, n])),
      links: [],
    }),
    {},
    [],
    null,
    "full",
  );
  return buildGraph2DData(visible, { nodeSizeMultiplier: 2 }).nodes;
}

const END_CAMERA = { x: 10, y: -5, zoom: 0.9 };

describe("Bloom entrance plan (spec 221 T008)", () => {
  it("is deterministic regardless of input order", () => {
    const firstNodes = fixtureNodes();
    const secondNodes = fixtureNodes().reverse();
    const first = planBloomEntrance(
      firstNodes,
      computeBloomLayout(firstNodes),
      END_CAMERA,
    );
    const second = planBloomEntrance(
      secondNodes,
      computeBloomLayout(secondNodes),
      END_CAMERA,
    );
    expect([...first.byId.entries()]).toEqual([...second.byId.entries()]);
    expect(first.startCamera).toEqual(second.startCamera);
    expect(first.endCamera).toEqual(END_CAMERA);
    expect(first.halo).toEqual(second.halo);
    expect(first.totalMs).toBe(second.totalMs);
  });

  it("starts collapsed on folder hubs with tags near the origin and opens on the busiest hub", () => {
    const nodes = fixtureNodes();
    const layout = computeBloomLayout(nodes);
    const plan = planBloomEntrance(nodes, layout, END_CAMERA);
    const busiest = layout.hubs.get(layout.order[0])!;
    expect(plan.startCamera).toEqual({
      x: busiest.x,
      y: busiest.y,
      zoom: BLOOM_START_ZOOM,
    });
    expect(plan.halo).toEqual({ x: busiest.x, y: busiest.y });

    for (const id of ["design", "core"]) {
      const item = plan.byId.get(id)!;
      expect(Math.hypot(item.sx, item.sy)).toBeLessThan(12);
    }
    for (const id of ["/ws::docs/a.md", "/ws::docs/e.md"]) {
      const item = plan.byId.get(id)!;
      expect(Math.hypot(item.sx - busiest.x, item.sy - busiest.y)).toBeLessThan(
        15,
      );
    }

    const docsDelays = ["a", "b", "c", "d", "e"].map(
      (name) => plan.byId.get(`/ws::docs/${name}.md`)!.delay,
    );
    const journalDelay = plan.byId.get("/ws::journal/x.md")!.delay;
    expect(Math.max(...docsDelays)).toBeLessThan(journalDelay);
    expect(new Set(docsDelays).size).toBe(docsDelays.length);
  });

  it("eases nodes from their collapsed pose to their home target and fades links", () => {
    const nodes = fixtureNodes();
    const layout = computeBloomLayout(nodes);
    const plan = planBloomEntrance(nodes, layout, END_CAMERA);
    const id = "/ws::docs/a.md";
    const item = plan.byId.get(id)!;
    const home = { x: 120, y: -80 };
    const start = bloomNodePose(item, home, 0);
    expect([start.x, start.y]).toEqual([item.sx, item.sy]);
    expect(start.reveal).toBe(0);
    expect(start.label).toBe(0);

    const mid = bloomNodePose(item, home, item.delay + item.duration * 0.5);
    expect(mid.x).not.toBeCloseTo(home.x);
    expect(mid.reveal).toBeGreaterThan(0);
    expect(mid.reveal).toBeLessThanOrEqual(1);
    expect(mid.label).toBeLessThan(1);

    const end = bloomNodePose(item, home, plan.totalMs);
    expect(end.x).toBeCloseTo(home.x, 6);
    expect(end.y).toBeCloseTo(home.y, 6);
    expect(end.reveal).toBe(1);
    expect(end.label).toBe(1);

    expect(bloomLinkAlpha(plan, 0)).toBe(0);
    expect(bloomLinkAlpha(plan, plan.linkDelay)).toBe(0);
    expect(bloomLinkAlpha(plan, plan.totalMs)).toBe(1);
  });
});

describe("Bloom entrance runner (spec 221 T008)", () => {
  it("collapses nodes on start, advances to homes and snaps on finish", () => {
    const nodes: Graph2DNode[] = fixtureNodes();
    const homes = new Map(
      nodes.map((n) => [n.id, { x: (n.x ?? 0) + 40, y: (n.y ?? 0) - 20 }]),
    );
    for (const node of nodes) {
      const home = homes.get(node.id)!;
      node.x = home.x;
      node.y = home.y;
    }
    const layout = computeBloomLayout(nodes);
    const runner = new BloomEntranceRunner();
    const plan = runner.start(nodes, layout, END_CAMERA, 1000);
    expect(runner.isActive).toBe(true);
    expect(nodes[0].x).toBe(plan.byId.get(nodes[0].id)!.sx);
    expect(runner.state?.linkAlpha).toBe(0);

    expect(runner.step(nodes, 1000 + plan.totalMs / 2)).toBe(true);
    expect(runner.state?.linkAlpha).toBeGreaterThan(0);

    runner.finish(nodes);
    expect(runner.isActive).toBe(false);
    for (const node of nodes) {
      const home = homes.get(node.id)!;
      expect(node.x).toBeCloseTo(home.x);
      expect(node.y).toBeCloseTo(home.y);
    }
  });

  it("snaps camera flights under reduced motion", () => {
    const states: Array<{ x: number; y: number; zoom: number }> = [];
    const camera = new Graph2DCamera(
      (state) => states.push({ ...state }),
      () => true,
    );
    camera.flyTo({ x: 100, y: 40, zoom: 2 }, 500, 0, 100);
    expect(camera.isAnimating()).toBe(false);
    expect(camera.state).toEqual({ x: 100, y: 40, zoom: 2 });
    expect(states).toEqual([{ x: 100, y: 40, zoom: 2 }]);
  });
});
