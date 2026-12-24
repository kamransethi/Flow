/** Spec 143 AC12: the Inspector local graph's deterministic radial layout. */
import {
  computeLocalGraph,
  radialLayout,
} from "../../../webview/graph-panel/foam/lib/local-graph";

const graph = {
  nodes: ["a", "b", "c", "d"].map((id) => ({ id })),
  links: [
    { source: "a", target: "b" },
    { source: "c", target: "a" },
    { source: "b", target: "d" },
  ],
};
const size = { width: 200, height: 200 };

describe("radialLayout", () => {
  it("puts the current note at the centre and every node in view", () => {
    const local = computeLocalGraph(graph, "a", 2);
    const pos = radialLayout(local, "a", size);
    expect(pos.get("a")).toEqual({ x: 100, y: 100 });
    expect([...pos.keys()].sort()).toEqual(["a", "b", "c", "d"]);
    for (const p of pos.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(size.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(size.height);
    }
  });

  it("puts hop 2 farther from the centre than hop 1", () => {
    const pos = radialLayout(computeLocalGraph(graph, "a", 2), "a", size);
    const dist = (id: string) =>
      Math.hypot(pos.get(id)!.x - 100, pos.get(id)!.y - 100);
    expect(dist("d")).toBeGreaterThan(dist("b"));
    expect(dist("b")).toBeCloseTo(dist("c"));
  });

  it("is deterministic", () => {
    const local = computeLocalGraph(graph, "a", 2);
    expect([...radialLayout(local, "a", size)]).toEqual([
      ...radialLayout(local, "a", size),
    ]);
  });

  it("is empty when the current note is not in the graph", () => {
    expect(
      radialLayout(computeLocalGraph(graph, "zz", 1), "zz", size).size,
    ).toBe(0);
  });
});
