/**
 * Folders view (spec 171): the folder tree derived from the Links payload,
 * and the radial force that rings it by depth.
 */
import {
  buildFolderGraph,
  createDepthForce,
  FOLDER_NODE_TYPE,
} from "../../../webview/graph-panel/foam/lib/folder-graph";
import type { GraphContractNode } from "../../../shared/messageTypes";
import type {
  GraphData,
  NodeInfo,
} from "../../../webview/graph-panel/foam/protocol";

function note(ws: string, rel: string): GraphContractNode {
  return {
    nodeId: `${ws}::${rel}`,
    title: rel.split(/[\\/]/).pop()!.replace(/\.md$/, ""),
    kind: "resolved",
    isActive: false,
    uri: `file://${ws}/${rel}`,
    workspacePath: ws,
  };
}

function infoFor(nodes: GraphContractNode[]): GraphData["nodeInfo"] {
  const out: GraphData["nodeInfo"] = {};
  for (const n of nodes) {
    const missing = n.kind === "unresolved";
    out[n.nodeId] = {
      id: n.nodeId,
      type: missing ? "placeholder" : n.kind === "asset" ? "image" : "note",
      title: n.title,
      properties: { isMissing: missing, isActive: n.isActive },
      tags: [{ label: "keep" }],
    };
  }
  return out;
}

function build(nodes: GraphContractNode[]): GraphData {
  return buildFolderGraph(nodes, infoFor(nodes));
}

const edges = (g: GraphData): string[] =>
  g.links.map((l) => `${String(l.source)} > ${String(l.target)}`).sort();

describe("buildFolderGraph", () => {
  it("nests folders under the root and hangs each note off its folder", () => {
    const g = build([
      note("/ws", "docs/adr/0001.md"),
      note("/ws", "docs/guide.md"),
      note("/ws", "README.md"),
    ]);
    expect(edges(g)).toEqual(
      [
        "folder:/ws > /ws::README.md",
        "folder:/ws > folder:/ws::docs",
        "folder:/ws::docs > /ws::docs/guide.md",
        "folder:/ws::docs > folder:/ws::docs/adr",
        "folder:/ws::docs/adr > /ws::docs/adr/0001.md",
      ].sort(),
    );
    const root = g.nodeInfo["folder:/ws"];
    expect(root.type).toBe(FOLDER_NODE_TYPE);
    expect(root.title).toBe("ws");
    expect(root.properties.depth).toBe(0);
    expect(g.nodeInfo["folder:/ws::docs/adr"].title).toBe("adr");
    expect(g.nodeInfo["folder:/ws::docs/adr"].properties.depth).toBe(2);
    expect(g.nodeInfo["/ws::docs/adr/0001.md"].properties.depth).toBe(3);
    expect(g.nodeInfo["/ws::README.md"].properties.depth).toBe(1);
  });

  it("keeps note info (tags, current note) so groups and colours still apply", () => {
    const n = { ...note("/ws", "a.md"), isActive: true };
    const g = build([n]);
    const info = g.nodeInfo["/ws::a.md"] as NodeInfo;
    expect(info.type).toBe("note");
    expect(info.tags).toEqual([{ label: "keep" }]);
    expect(info.properties.isActive).toBe(true);
  });

  it("gives each workspace folder its own root, not joined to the others", () => {
    const g = build([note("/one", "a.md"), note("/two", "sub/b.md")]);
    expect(g.nodeInfo["folder:/one"].title).toBe("one");
    expect(g.nodeInfo["folder:/two"].title).toBe("two");
    expect(
      g.links.some(
        (l) =>
          String(l.source).startsWith("folder:/one") &&
          String(l.target).startsWith("folder:/two"),
      ),
    ).toBe(false);
    expect(edges(g)).toHaveLength(3);
  });

  it("drops missing notes, assets and link edges; no empty folders", () => {
    const missing: GraphContractNode = {
      nodeId: "/ws::missing:note:gone",
      title: "gone",
      kind: "unresolved",
      isActive: false,
      workspacePath: "/ws",
      isMissing: true,
    };
    const image: GraphContractNode = {
      ...note("/ws", "img/pic.png"),
      kind: "asset",
    };
    const g = build([note("/ws", "a.md"), missing, image]);
    expect(Object.keys(g.nodeInfo).sort()).toEqual(["/ws::a.md", "folder:/ws"]);
    expect(edges(g)).toEqual(["folder:/ws > /ws::a.md"]);
  });

  it("builds the same tree from Windows paths", () => {
    const ws = "C:\\Users\\me\\repo";
    const g = build([note(ws, "docs\\adr\\0001.md")]);
    expect(g.nodeInfo[`folder:${ws}`].title).toBe("repo");
    expect(g.nodeInfo[`folder:${ws}::docs/adr`].title).toBe("adr");
    expect(edges(g)).toContain(
      `folder:${ws}::docs/adr > ${ws}::docs\\adr\\0001.md`,
    );
  });

  it("returns an empty graph when there are no notes", () => {
    expect(build([])).toEqual({ nodeInfo: {}, links: [] });
  });
});

describe("createDepthForce", () => {
  it("pulls nodes with a depth towards their ring and ignores the rest", () => {
    const depths: Record<string, number | undefined> = {
      a: 0,
      b: 2,
      c: undefined,
    };
    const force = createDepthForce((id) => depths[id], 50);
    const nodes = [
      { id: "a", x: 30, y: 40, vx: 0, vy: 0 },
      { id: "b", x: 30, y: 40, vx: 0, vy: 0, z: 0, vz: 0 },
      { id: "c", x: 30, y: 40, vx: 0, vy: 0 },
    ];
    force.initialize(nodes);
    force(1);
    // a (target radius 0) is pulled inwards, b (target 100) pushed outwards.
    expect(nodes[0].vx).toBeLessThan(0);
    expect(nodes[0].vy).toBeLessThan(0);
    expect(nodes[1].vx).toBeGreaterThan(0);
    expect(nodes[1].vy).toBeGreaterThan(0);
    expect(nodes[2].vx).toBe(0);
    expect(nodes[2].vy).toBe(0);
  });
});
