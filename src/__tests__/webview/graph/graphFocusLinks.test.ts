/**
 * Spec 143 AC8: hovering a node does not re-scan every focus link for every
 * link (the O(links x focus-links) loop in graph-utils). Counted black-box:
 * how often the link endpoints are read while states are computed.
 */
import * as graphUtils from "../../../webview/graph-panel/foam/lib/graph-utils";
import { GraphModelLink } from "../../../webview/graph-panel/foam/lib/types";

function modelFrom(
  ids: string[],
  links: Array<{ source: string; target: string }>,
) {
  const nodeInfo: Record<string, any> = {};
  for (const id of ids) {
    nodeInfo[id] = {
      id,
      type: "note",
      title: id,
      properties: {},
      tags: [],
      neighbors: [],
      links: [],
    };
  }
  for (const l of links) {
    nodeInfo[l.source].neighbors.push(l.target);
    nodeInfo[l.target].neighbors.push(l.source);
    nodeInfo[l.source].links.push(l);
    nodeInfo[l.target].links.push(l);
  }
  return { nodeInfo, links } as never;
}

describe("focus link lookup", () => {
  it("reads each link a bounded number of times, not once per focus link", () => {
    const spokes = 600;
    const ids = ["hub", ...Array.from({ length: spokes }, (_, i) => `n${i}`)];
    let reads = 0;
    const counted = Array.from({ length: spokes }, (_, i) => {
      const link = {} as { source: string; target: string };
      Object.defineProperty(link, "source", {
        enumerable: true,
        get: () => (reads++, "hub"),
      });
      Object.defineProperty(link, "target", {
        enumerable: true,
        get: () => (reads++, `n${i}`),
      });
      return link;
    });
    const model = modelFrom(ids, counted);
    reads = 0;
    const states = graphUtils.computeGraphStates(model, new Set(), "hub", 1);

    // Every link touches the hub, so all are focus links: a nested scan
    // would read ~spokes^2 endpoints.
    expect(
      [...states.linkStates.values()].every((s) => s === "highlighted"),
    ).toBe(true);
    expect(reads).toBeLessThan(spokes * 20);
  });

  it("still marks only links touching the hovered node as highlighted", () => {
    const links = [
      { source: "a", target: "b" },
      { source: "c", target: "d" },
    ];
    const states = graphUtils.computeGraphStates(
      modelFrom(["a", "b", "c", "d"], links),
      new Set(),
      "a",
      1,
    );
    const key = (l: { source: string; target: string }) =>
      states.linkStates.get(GraphModelLink.getKey(l as never));
    expect(key(links[0])).toBe("highlighted");
    expect(key(links[1])).toBe("lessened");
  });
});

describe("per-link focus lookup (getLinkState)", () => {
  it("does not scan every focus link for every link", () => {
    // Removing getLinkState in favour of a precomputed Set also satisfies this.
    if (typeof graphUtils.getLinkState !== "function") return;
    const spokes = 400;
    const ids = ["hub", ...Array.from({ length: spokes }, (_, i) => `n${i}`)];
    let reads = 0;
    const counted = Array.from({ length: spokes }, (_, i) => {
      const link = {} as { source: string; target: string };
      Object.defineProperty(link, "source", {
        enumerable: true,
        get: () => (reads++, "hub"),
      });
      Object.defineProperty(link, "target", {
        enumerable: true,
        get: () => (reads++, `n${i}`),
      });
      return link;
    });
    const model = modelFrom(ids, counted) as never as {
      nodeInfo: Record<string, never>;
      links: Array<{ source: string; target: string }>;
    };
    const { focusNodes, focusLinks } = graphUtils.computeFocusSets(
      new Set(),
      "hub",
      1,
      model.nodeInfo,
      model.links as never,
    );
    reads = 0;
    for (const link of model.links) {
      expect(
        graphUtils.getLinkState(link as never, focusNodes, focusLinks),
      ).toBe("highlighted");
    }
    expect(reads).toBeLessThan(spokes * 20);
  });
});
