/**
 * Tests for pure computation functions in webview/graph/foam/lib/graph-view-model.ts.
 */

import {
  computeVisibleGraph,
  computeGroupMatchCounts,
  computeAutocompleteOptions,
  computePreviewMatchCount,
  deriveNodeTypeFilters,
} from "../../../webview/graph-panel/foam/lib/graph-view-model";
import type {
  GraphModel,
  GraphModelNode,
  ResolvedStyle,
} from "../../../webview/graph-panel/foam/lib/types";
import type { GroupRule } from "../../../webview/graph-panel/foam/protocol";

function makeNode(
  id: string,
  type = "note",
  tags: string[] = [],
): GraphModelNode {
  return {
    id,
    type,
    title: id,
    properties: {},
    tags: tags.map((label) => ({ label })),
    neighbors: [],
    links: [],
  };
}

function makeModel(nodes: GraphModelNode[], links = []): GraphModel {
  const nodeInfo: Record<string, GraphModelNode> = {};
  for (const n of nodes) nodeInfo[n.id] = n;
  return { nodeInfo, links };
}

const emptyStyle: ResolvedStyle = {
  background: "#fff",
  fontSize: 12,
  fontFamily: "sans-serif",
  lineColor: "#ccc",
  lineWidth: 1,
  particleWidth: 1,
  highlightedForeground: "#000",
  node: { note: "#blue", placeholder: "#gray", tag: "#green" },
  colorMode: "none",
  groups: [],
};

describe("computeVisibleGraph", () => {
  it("returns all nodes when showNodesOfType has no restrictions", () => {
    const model = makeModel([makeNode("n1"), makeNode("n2")]);
    const result = computeVisibleGraph(model, {}, [], null, "full");
    expect(result.nodes).toHaveLength(2);
  });

  it("hides nodes of types set to false", () => {
    const model = makeModel([makeNode("n1", "note"), makeNode("t1", "tag")]);
    const result = computeVisibleGraph(model, { tag: false }, [], null, "full");
    const ids = result.nodes.map((n) => n.id);
    expect(ids).not.toContain("t1");
    expect(ids).toContain("n1");
  });

  it("includes links between visible nodes", () => {
    const n1 = makeNode("n1");
    const n2 = makeNode("n2");
    const model: GraphModel = {
      nodeInfo: { n1, n2 },
      links: [{ source: "n1", target: "n2" }],
    };
    const result = computeVisibleGraph(model, {}, [], null, "full");
    expect(result.links).toHaveLength(1);
  });

  it("excludes links when one endpoint is hidden", () => {
    const n1 = makeNode("n1", "note");
    const n2 = makeNode("n2", "tag");
    const model: GraphModel = {
      nodeInfo: { n1, n2 },
      links: [{ source: "n1", target: "n2" }],
    };
    const result = computeVisibleGraph(model, { tag: false }, [], null, "full");
    expect(result.links).toHaveLength(0);
  });

  it("returns empty graph when all nodes hidden", () => {
    const model = makeModel([makeNode("n1", "note")]);
    const result = computeVisibleGraph(
      model,
      { note: false },
      [],
      null,
      "full",
    );
    expect(result.nodes).toHaveLength(0);
    expect(result.links).toHaveLength(0);
  });
});

describe("computeGroupMatchCounts", () => {
  it("returns 0 counts when no nodes match", () => {
    const model = makeModel([makeNode("n1")]);
    const groups: GroupRule[] = [
      {
        id: "g1",
        label: "G1",
        color: "#f00",
        enabled: true,
        match: { property: "type", value: "tag" },
      },
    ];
    const counts = computeGroupMatchCounts(model, groups);
    expect(counts["g1"]).toBe(0);
  });

  it("counts nodes matching a group", () => {
    const model = makeModel([
      makeNode("n1", "note"),
      makeNode("n2", "note"),
      makeNode("t1", "tag"),
    ]);
    const groups: GroupRule[] = [
      {
        id: "notes",
        label: "Notes",
        color: "#00f",
        enabled: true,
        match: { property: "type", value: "note" },
      },
    ];
    const counts = computeGroupMatchCounts(model, groups);
    expect(counts["notes"]).toBe(2);
  });
});

describe("computeAutocompleteOptions", () => {
  it("returns unique node types for property=type, excluding always-keep types", () => {
    const model = makeModel([
      makeNode("n1", "note"),
      makeNode("t1", "tag"),
      makeNode("c1", "custom"),
    ]);
    const options = computeAutocompleteOptions(model, "type");
    expect(options).toContain("note");
    expect(options).toContain("custom");
    expect(options).not.toContain("tag"); // tag is in ALWAYS_KEEP_TYPES
  });

  it("returns sorted unique tags for property=tag", () => {
    const model = makeModel([
      makeNode("n1", "note", ["beta", "alpha"]),
      makeNode("n2", "note", ["alpha", "gamma"]),
    ]);
    const options = computeAutocompleteOptions(model, "tag");
    expect(options).toEqual(["alpha", "beta", "gamma"]);
  });

  it("returns empty array for unknown property", () => {
    const model = makeModel([makeNode("n1")]);
    expect(computeAutocompleteOptions(model, "nonexistent" as never)).toEqual(
      [],
    );
  });
});

describe("computePreviewMatchCount", () => {
  it("returns 0 for empty value", () => {
    const model = makeModel([makeNode("n1", "note")]);
    expect(computePreviewMatchCount(model, "type", "")).toBe(0);
  });

  it("counts nodes matching the given type value", () => {
    const model = makeModel([
      makeNode("n1", "note"),
      makeNode("n2", "note"),
      makeNode("t1", "tag"),
    ]);
    expect(computePreviewMatchCount(model, "type", "note")).toBe(2);
  });
});

describe("deriveNodeTypeFilters", () => {
  it("adds new types with default visible=true for note type", () => {
    const model = makeModel([makeNode("n1", "note")]);
    const result = deriveNodeTypeFilters(model, emptyStyle, {});
    expect(result["note"]).toBe(true);
  });

  it("sets image and attachment types to false by default", () => {
    const model = makeModel([
      makeNode("i1", "image"),
      makeNode("a1", "attachment"),
    ]);
    const result = deriveNodeTypeFilters(model, emptyStyle, {});
    expect(result["image"]).toBe(false);
    expect(result["attachment"]).toBe(false);
  });

  it("preserves existing user settings", () => {
    const model = makeModel([makeNode("n1", "note")]);
    const result = deriveNodeTypeFilters(model, emptyStyle, { note: false });
    expect(result["note"]).toBe(false);
  });

  it("removes stale type keys that are not in current model or always-keep set", () => {
    const model = makeModel([makeNode("n1", "note")]);
    const result = deriveNodeTypeFilters(model, emptyStyle, { oldType: true });
    expect(result["oldType"]).toBeUndefined();
  });
});
