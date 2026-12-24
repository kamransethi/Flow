import { describe, expect, it } from "@jest/globals";
import { computeVisibleGraph } from "../webview/graph-panel/foam/lib/graph-view-model";
import type { GraphModel } from "../webview/graph-panel/foam/lib/types";

describe("graph visibility filtering", () => {
  it("hides image nodes when showNodesOfType[image] is false", () => {
    const graphModel: GraphModel = {
      nodeInfo: {
        note1: {
          id: "note1",
          type: "note",
          title: "Note 1",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        image1: {
          id: "image1",
          type: "image",
          title: "image.png",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
      },
      links: [],
    };

    const showNodesOfType = {
      note: true,
      image: false,
      attachment: false,
      tag: true,
      placeholder: true,
    };

    const visibleGraph = computeVisibleGraph(
      graphModel,
      showNodesOfType,
      [],
      null,
      "full",
    );

    expect(visibleGraph.nodes).toHaveLength(1);
    expect(visibleGraph.nodes[0].id).toBe("note1");
    expect(visibleGraph.nodeInfo["image1"]).toBeUndefined();
  });

  it("hides attachment nodes when showNodesOfType[attachment] is false", () => {
    const graphModel: GraphModel = {
      nodeInfo: {
        note1: {
          id: "note1",
          type: "note",
          title: "Note 1",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        attachment1: {
          id: "attachment1",
          type: "attachment",
          title: "data.csv",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
      },
      links: [],
    };

    const showNodesOfType = {
      note: true,
      image: false,
      attachment: false,
      tag: true,
      placeholder: true,
    };

    const visibleGraph = computeVisibleGraph(
      graphModel,
      showNodesOfType,
      [],
      null,
      "full",
    );

    expect(visibleGraph.nodes).toHaveLength(1);
    expect(visibleGraph.nodes[0].id).toBe("note1");
    expect(visibleGraph.nodeInfo["attachment1"]).toBeUndefined();
  });

  it("shows only markdown notes when all special types are disabled", () => {
    const graphModel: GraphModel = {
      nodeInfo: {
        note1: {
          id: "note1",
          type: "note",
          title: "Note 1",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        note2: {
          id: "note2",
          type: "note",
          title: "Note 2",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        image1: {
          id: "image1",
          type: "image",
          title: "image.png",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        attachment1: {
          id: "attachment1",
          type: "attachment",
          title: "data.csv",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        tag1: {
          id: "tag1",
          type: "tag",
          title: "#mytag",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
        placeholder1: {
          id: "placeholder1",
          type: "placeholder",
          title: "Unresolved Link",
          neighbors: [],
          links: [],
          properties: {},
          tags: [],
        },
      },
      links: [],
    };

    const showNodesOfType = {
      note: true,
      image: false,
      attachment: false,
      tag: false,
      placeholder: false,
    };

    const visibleGraph = computeVisibleGraph(
      graphModel,
      showNodesOfType,
      [],
      null,
      "full",
    );

    expect(visibleGraph.nodes).toHaveLength(2);
    expect(visibleGraph.nodes.map((n) => n.id)).toEqual(["note1", "note2"]);
  });
});
