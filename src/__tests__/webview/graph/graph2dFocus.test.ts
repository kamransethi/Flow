/**
 * Spec 221 T010: Foam-style focus model — selected + hovered union into one
 * focus set, unrelated nodes dim, incident links become curved blue outbound /
 * amber backlink arcs, labels focus on the neighbourhood and leaving clears.
 */
import {
  createGraphModel,
  computeGraphStates,
} from "../../../webview/graph-panel/foam/lib/graph-utils";
import {
  arcControlFor,
  planFocusArcs,
} from "../../../webview/graph-panel/foam/lib/graph-2d-focus";
import { labelFocusSets } from "../../../webview/graph-panel/foam/lib/label-selection";
import { focusFrameCamera } from "../../../webview/graph-panel/foam/lib/graph-2d-framing";
import { readGraphPalette } from "../../../webview/graph-panel/foam/lib/palette";
import type { ResolvedStyle } from "../../../webview/graph-panel/foam/lib/types";
import type { Graph2DNode } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import type { GraphModelNode } from "../../../webview/graph-panel/foam/lib/types";
import type {
  GraphData,
  NodeInfo,
} from "../../../webview/graph-panel/foam/protocol";

function node(id: string): NodeInfo {
  return { id, type: "note", title: id, properties: {}, tags: [] };
}

function modelNode(id: string): GraphModelNode {
  return { ...node(id), neighbors: [], links: [] };
}

function fixture(): GraphData {
  const ids = ["s", "h", "a", "b", "c", "d"];
  const nodeInfo: GraphData["nodeInfo"] = {};
  for (const id of ids) nodeInfo[id] = node(id);
  return {
    nodeInfo,
    links: [
      { source: "s", target: "a" },
      { source: "b", target: "h" },
      { source: "a", target: "c" },
      { source: "c", target: "d" },
    ],
  };
}

const palette = readGraphPalette((name) => {
  const values: Record<string, string> = {
    "--graph-node": "rgb(10, 10, 10)",
    "--graph-tag": "rgb(20, 20, 20)",
    "--graph-link-active": "rgb(0, 120, 255)",
    "--graph-backlink": "rgb(255, 180, 0)",
    "--graph-label-active": "rgb(255, 255, 255)",
    "--graph-label-muted": "rgb(180, 180, 180)",
  };
  return values[name] ?? "rgb(99, 99, 99)";
});

const style: ResolvedStyle = {
  background: "rgb(0, 0, 0)",
  fontSize: 11,
  fontFamily: "sans-serif",
  lineColor: "rgb(60, 60, 60)",
  lineWidth: 0.4,
  particleWidth: 1,
  highlightedForeground: palette.active,
  node: {
    note: palette.note,
    placeholder: palette.missing,
    tag: palette.tag,
  },
  colorMode: "type",
  groups: [],
  palette,
};

describe("Foam focus model (spec 221 T010)", () => {
  it("unions selection and hover focus sets and dims unrelated nodes", () => {
    const model = createGraphModel(fixture());
    const states = computeGraphStates(model, new Set(["s"]), "h", 1);
    expect(states.nodeStates.get("s")).toBe("highlighted");
    expect(states.nodeStates.get("h")).toBe("highlighted");
    expect(states.nodeStates.get("a")).toBe("regular");
    expect(states.nodeStates.get("b")).toBe("regular");
    expect(states.nodeStates.get("c")).toBe("lessened");
    expect(states.nodeStates.get("d")).toBe("lessened");

    expect(states.linkStates.get("s->a")).toBe("highlighted");
    expect(states.linkStates.get("b->h")).toBe("highlighted");
    expect(states.linkStates.get("a->c")).toBe("lessened");
    expect(states.linkStates.get("c->d")).toBe("lessened");

    const labels = labelFocusSets(states);
    expect([...labels.focusIds].sort()).toEqual(["h", "s"]);
    expect([...labels.neighborIds].sort()).toEqual(["a", "b"]);
  });

  it("plans curved blue outbound and amber backlink arcs with particles", () => {
    const model = createGraphModel(fixture());
    const states = computeGraphStates(model, new Set(["s"]), "h", 1);
    const plan = planFocusArcs(
      [
        { key: "s->a", sourceId: "s", targetId: "a" },
        { key: "b->h", sourceId: "b", targetId: "h" },
      ],
      states.linkStates,
      states.nodeStates,
      style,
    );
    expect(plan.arcs.map((arc) => arc.key)).toEqual(["s->a", "b->h"]);
    expect(plan.arcs[0]).toMatchObject({
      isBacklink: false,
      color: palette.linkActive,
    });
    expect(plan.arcs[1]).toMatchObject({
      isBacklink: true,
      color: palette.backlink,
    });
    expect(plan.sparkCountPerArc).toBeGreaterThan(0);
    const control = arcControlFor(
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      "s",
      "a",
      6,
      1,
    );
    expect(Math.abs(control.cy)).toBeGreaterThan(0);
  });

  it("clears focus when hover leaves and with no selection", () => {
    const model = createGraphModel(fixture());
    const states = computeGraphStates(model, new Set(), null, 1);
    for (const state of states.nodeStates.values()) {
      expect(state).toBe("regular");
    }
    for (const state of states.linkStates.values()) {
      expect(state).toBe("regular");
    }
  });

  it("frames the selected neighbourhood inside the left stage area", () => {
    const nodes: Graph2DNode[] = [
      {
        id: "s",
        info: modelNode("s"),
        degree: 2,
        radius: 8,
        folderKey: "docs/",
        x: 100,
        y: 100,
      },
      {
        id: "a",
        info: modelNode("a"),
        degree: 2,
        radius: 8,
        folderKey: "docs/",
        x: 140,
        y: 120,
      },
      {
        id: "far",
        info: modelNode("far"),
        degree: 1,
        radius: 8,
        folderKey: "docs/",
        x: -2000,
        y: 1500,
      },
    ];
    const camera = focusFrameCamera(nodes, "s", ["a"], {
      width: 1000,
      height: 640,
    });
    expect(camera).not.toBeNull();
    expect(camera!.zoom).toBeLessThanOrEqual(2.5);
    expect(camera!.x).toBeGreaterThan(60);
    expect(camera!.x).toBeLessThan(200);
    expect(camera!.y).toBeLessThan(200);
  });
});
