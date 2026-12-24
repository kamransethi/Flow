/**
 * Spec 143 AC12: the Inspector's local graph. Contract, in
 * `webview/graph-panel/foam/lib/local-graph.ts`:
 *
 *   computeLocalGraph({ nodes: {id}[], links: {source, target}[] }, currentId, hops)
 *     => { nodeIds: Set<string>; links: {source, target}[] }
 *
 * Hops are undirected and de-duplicated; links are those between included nodes.
 */
import { computeLocalGraph } from "../../../webview/graph-panel/foam/lib/local-graph";

const graph = {
  nodes: ["a", "b", "c", "d", "e", "x"].map((id) => ({ id })),
  links: [
    { source: "a", target: "b" }, // out of a
    { source: "c", target: "a" }, // into a
    { source: "b", target: "d" }, // 2 hops from a
    { source: "d", target: "e" }, // 3 hops
    { source: "b", target: "a" }, // mutual duplicate of a<->b
    { source: "a", target: "b" }, // exact duplicate
  ],
};

const ids = (s: Set<string>) => [...s].sort();

describe("computeLocalGraph", () => {
  it("1 hop: the note plus neighbours in both link directions", () => {
    const out = computeLocalGraph(graph, "a", 1);
    expect(ids(out.nodeIds)).toEqual(["a", "b", "c"]);
  });

  it("2 hops reaches neighbours of neighbours", () => {
    const out = computeLocalGraph(graph, "a", 2);
    expect(ids(out.nodeIds)).toEqual(["a", "b", "c", "d"]);
  });

  it("includes only links whose both ends are in the set", () => {
    const out = computeLocalGraph(graph, "a", 1);
    for (const l of out.links) {
      expect(out.nodeIds.has(String(l.source))).toBe(true);
      expect(out.nodeIds.has(String(l.target))).toBe(true);
    }
    expect(out.links.some((l) => l.source === "b" && l.target === "d")).toBe(
      false,
    );
  });

  it("de-duplicates nodes (a node reachable two ways appears once)", () => {
    const out = computeLocalGraph(
      {
        nodes: ["a", "b", "c"].map((id) => ({ id })),
        links: [
          { source: "a", target: "b" },
          { source: "a", target: "c" },
          { source: "b", target: "c" },
        ],
      },
      "a",
      2,
    );
    expect(ids(out.nodeIds)).toEqual(["a", "b", "c"]);
  });

  it("a note with no links is just itself", () => {
    const out = computeLocalGraph(graph, "x", 2);
    expect(ids(out.nodeIds)).toEqual(["x"]);
    expect(out.links).toEqual([]);
  });

  it("an unknown current note yields an empty graph", () => {
    const out = computeLocalGraph(graph, "nope", 1);
    expect(out.nodeIds.size).toBe(0);
    expect(out.links).toEqual([]);
  });

  it("follows the current note: a different note gives a different set", () => {
    expect(ids(computeLocalGraph(graph, "e", 1).nodeIds)).toEqual(["d", "e"]);
  });

  it("copes with a cycle", () => {
    const out = computeLocalGraph(
      {
        nodes: ["a", "b", "c"].map((id) => ({ id })),
        links: [
          { source: "a", target: "b" },
          { source: "b", target: "c" },
          { source: "c", target: "a" },
        ],
      },
      "a",
      3,
    );
    expect(ids(out.nodeIds)).toEqual(["a", "b", "c"]);
  });
});
