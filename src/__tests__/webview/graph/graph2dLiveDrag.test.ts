/** @jest-environment jsdom */
/**
 * Spec 221 T012: alive spring drag — home tether, damped link springs,
 * dropped node keeps its home, neighbours return, reduced motion settles
 * instantly, and replay/filter updates keep the new home.
 */
import { computeVisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import { createGraphModel } from "../../../webview/graph-panel/foam/lib/graph-utils";
import {
  buildGraph2DData,
  type Graph2DData,
} from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import {
  captureNodeHomes,
  Graph2DLiveDrag,
  restoreCachedHomes,
} from "../../../webview/graph-panel/foam/lib/graph-2d-live-drag";
import { computeBloomLayout } from "../../../webview/graph-panel/foam/lib/graph-2d-bloom";
import { BloomEntranceRunner } from "../../../webview/graph-panel/foam/lib/graph-2d-entrance";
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

function fixture(ids = ["/ws::a.md", "/ws::b.md", "/ws::c.md"]): Graph2DData {
  const nodes = ids.map((id) => node(id));
  const links = ids.slice(1).map((id, index) => ({
    source: ids[index],
    target: id,
  }));
  const visible = computeVisibleGraph(
    createGraphModel({
      nodeInfo: Object.fromEntries(nodes.map((n) => [n.id, n])),
      links,
    }),
    {},
    [],
    null,
    "full",
  );
  return buildGraph2DData(visible, { nodeSizeMultiplier: 2 });
}

function layOut(data: Graph2DData): void {
  data.nodes.forEach((node, index) => {
    node.x = index * 100;
    node.y = 0;
    node.vx = 0;
    node.vy = 0;
  });
  captureNodeHomes(data.nodes);
}

describe("alive spring drag (spec 221 T012)", () => {
  it("follows the pointer, pulls neighbours on link springs, and settles home", () => {
    const data = fixture();
    layOut(data);
    const [a, b, c] = data.nodes;
    const live = new Graph2DLiveDrag();
    live.configure(data);

    live.begin(a, 0);
    live.move(a, 0, 120);
    expect(a.x).toBe(0);
    expect(a.y).toBe(120);
    for (let t = 16; t <= 320; t += 16) expect(live.step(t)).toBe(true);
    expect(a.y).toBe(120);
    expect(b.y).toBeGreaterThan(0.5);
    expect(c.y).toBeGreaterThanOrEqual(0);

    live.end(a, 336);
    expect(a.homeX).toBe(0);
    expect(a.homeY).toBe(120);
    expect(b.homeX).toBe(100);
    expect(b.homeY).toBe(0);

    let t = 352;
    while (live.step(t)) t += 16;
    expect(live.isActive).toBe(false);
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(120);
    expect(b.x).toBeCloseTo(100, 4);
    expect(b.y).toBeCloseTo(0, 4);
    expect(c.x).toBeCloseTo(200, 4);
    expect(c.y).toBeCloseTo(0, 4);
  });

  it("settles a drag immediately under reduced motion", () => {
    const data = fixture();
    layOut(data);
    const [a, b] = data.nodes;
    const live = new Graph2DLiveDrag();
    live.configure(data);
    live.begin(a);
    live.move(a, 40, 90);
    live.end(a);
    live.settleImmediately();
    expect(live.isActive).toBe(false);
    expect([a.x, a.y]).toEqual([40, 90]);
    expect([a.homeX, a.homeY]).toEqual([40, 90]);
    expect([b.x, b.y]).toEqual([100, 0]);
    expect(live.step(1000)).toBe(false);
  });

  it("keeps a dropped home across filter rebuilds and uses it for replay", () => {
    const data = fixture();
    layOut(data);
    const [a] = data.nodes;
    const live = new Graph2DLiveDrag();
    live.configure(data);
    live.begin(a, 0);
    live.move(a, 30, 70);
    live.end(a, 16);
    while (live.step(32)) {
      // settle
    }
    expect([a.x, a.y]).toEqual([30, 70]);

    // Filter out c: cached positions + homes are carried into the new data.
    const positions = new Map(
      data.nodes.map((node) => [
        node.id,
        {
          x: node.x ?? 0,
          y: node.y ?? 0,
          homeX: node.homeX,
          homeY: node.homeY,
        },
      ]),
    );
    const rebuilt = buildGraph2DData(
      computeVisibleGraph(
        createGraphModel({
          nodeInfo: Object.fromEntries(
            fixture()
              .nodes.filter((n) => n.id !== "/ws::c.md")
              .map((n) => [n.id, n.info]),
          ),
          links: [{ source: "/ws::a.md", target: "/ws::b.md" }],
        }),
        {},
        [],
        null,
        "full",
      ),
      { nodeSizeMultiplier: 2, positions },
    );
    restoreCachedHomes(rebuilt.nodes);
    const keptA = rebuilt.byId.get("/ws::a.md")!;
    expect([keptA.x, keptA.y]).toEqual([30, 70]);
    expect([keptA.homeX, keptA.homeY]).toEqual([30, 70]);

    // Replay starts from the current homes (including the dropped node).
    const runner = new BloomEntranceRunner();
    const plan = runner.start(
      rebuilt.nodes,
      computeBloomLayout(rebuilt.nodes),
      { x: 0, y: 0, zoom: 1 },
      0,
    );
    expect(plan.byId.has("/ws::a.md")).toBe(true);
    runner.finish(rebuilt.nodes);
    expect([keptA.x, keptA.y]).toEqual([30, 70]);
  });
});
