import { describe, expect, it } from "@jest/globals";
import { createGraphModel } from "../foam/lib/graph-utils";
import type { GraphData } from "../foam/protocol";

describe("createGraphModel tag synthesis", () => {
  it("creates tag nodes and links from note tags", () => {
    const graphData: GraphData = {
      nodeInfo: {
        "ws::note.md": {
          id: "ws::note.md",
          type: "note",
          title: "Note",
          properties: {},
          tags: [{ label: "alpha" }, { label: "parent/child" }],
        },
      },
      links: [],
    };

    const model = createGraphModel(graphData);
    expect(model.nodeInfo.alpha?.type).toBe("tag");
    expect(model.nodeInfo.parent?.type).toBe("tag");
    expect(model.nodeInfo["parent/child"]?.type).toBe("tag");
    expect(
      model.links.some(
        (l) => l.source === "alpha" && l.target === "ws::note.md",
      ),
    ).toBe(true);
  });
});

describe("createGraphModel links (spec 130)", () => {
  const note = (id: string) => ({
    id,
    type: "note",
    title: id,
    properties: {},
    tags: [],
  });

  it("counts a neighbour once even when notes link both ways", () => {
    const model = createGraphModel({
      nodeInfo: { a: note("a"), b: note("b") },
      links: [
        { source: "a", target: "b" },
        { source: "b", target: "a" },
      ],
    });
    expect(model.nodeInfo.a.neighbors).toEqual(["b"]);
    expect(model.nodeInfo.b.neighbors).toEqual(["a"]);
    expect(model.links).toHaveLength(2);
  });

  it("keeps isResolved on links so missing-note edges can be dashed", () => {
    const model = createGraphModel({
      nodeInfo: { a: note("a"), m: { ...note("m"), type: "placeholder" } },
      links: [{ source: "a", target: "m", isResolved: false }],
    });
    expect(model.links[0].isResolved).toBe(false);
  });
});
