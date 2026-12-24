/** @jest-environment jsdom */
/**
 * Spec 184 pure renderer helpers: camera fit/projection, deterministic layout
 * seeding, data conversion and focus arc planning/backlink colours.
 */
import {
  clampCameraZoom,
  computeFitCamera,
  easeInOutCubic,
  graphToScreen,
  Graph2DCamera,
  screenToGraph,
  zoomAroundScreen,
} from "../../../webview/graph-panel/foam/lib/graph-2d-camera";
import {
  arcControlFor,
  focusArcStyle,
  MAX_FOCUS_ARCS,
  planFocusArcs,
  quadraticPoint,
} from "../../../webview/graph-panel/foam/lib/graph-2d-focus";
import {
  buildGraph2DData,
  graph2DNodeRadius,
} from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import { nodeTypeSizeScale } from "../../../webview/graph-panel/foam/lib/graph-node-size";
import {
  seedGraphPositions,
  warmupTicksFor,
} from "../../../webview/graph-panel/foam/lib/graph-2d-simulation";
import type {
  GraphModelNode,
  ResolvedStyle,
} from "../../../webview/graph-panel/foam/lib/types";
import type { Graph2DNode } from "../../../webview/graph-panel/foam/lib/graph-2d-data";

function styleWithDistinctHighlight(): ResolvedStyle {
  return {
    background: "#141414",
    fontSize: 11,
    fontFamily: "sans-serif",
    lineColor: "#8c8c8c",
    lineWidth: 0.4,
    particleWidth: 1,
    highlightedForeground: "#ffffff",
    node: {
      note: "#8fb4ff",
      placeholder: "#f28b82",
      tag: "#f9c74f",
      attachment: "#f4a261",
      image: "#ce9bff",
      folder: "#d4b483",
    },
    colorMode: "type",
    groups: [],
    palette: {
      categorical: [],
      other: "#9da7b3",
      note: "#8fb4ff",
      tag: "#f9c74f",
      attachment: "#f4a261",
      image: "#ce9bff",
      folder: "#d4b483",
      missing: "#f28b82",
      active: "#ffffff",
      backlink: "#ffd200",
      linkActive: "#2e9cff",
      icon: "#141414",
      labelMuted: "#b8b1a6",
      labelActive: "#ffffff",
      labelMissing: "#f28b82",
    },
  };
}

function modelNode(
  id: string,
  type = "note",
  neighbors: string[] = [],
): GraphModelNode {
  return {
    id,
    type,
    title: id,
    properties: {},
    tags: [],
    neighbors,
    links: [],
  };
}

describe("graph 2D camera", () => {
  it("fits bounds inside the padded viewport and clamps max zoom", () => {
    const fit = computeFitCamera(
      { minX: -100, maxX: 100, minY: -50, maxY: 50 },
      { width: 1000, height: 600 },
      { x: 50, y: 50 },
    );
    expect(fit.x).toBe(0);
    expect(fit.y).toBe(0);
    expect(fit.zoom).toBeCloseTo(4.5);
    expect(
      computeFitCamera(
        { minX: 0, maxX: 10, minY: 0, maxY: 10 },
        { width: 1000, height: 600 },
        { x: 50, y: 50 },
        2,
      ).zoom,
    ).toBe(2);
    expect(clampCameraZoom(100)).toBeLessThanOrEqual(8);
    expect(clampCameraZoom(0)).toBeGreaterThanOrEqual(0.06);
  });

  it("round-trips screen and graph points and zooms around an anchor", () => {
    const viewport = { width: 800, height: 600 };
    const camera = { x: 40, y: -20, zoom: 2 };
    const screen = graphToScreen(camera, { x: 100, y: 80 }, viewport);
    expect(screen).toEqual({ x: 520, y: 500 });
    expect(screenToGraph(camera, screen, viewport)).toEqual({ x: 100, y: 80 });

    const anchor = { x: 250, y: 180 };
    const before = screenToGraph(camera, anchor, viewport);
    const next = zoomAroundScreen(camera, anchor, viewport, 1.5);
    expect(next.zoom).toBeCloseTo(3);
    const after = screenToGraph(next, anchor, viewport);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("flies with cubic easing and snaps under reduced motion", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);

    const states: Array<{ x: number; y: number; zoom: number }> = [];
    const camera = new Graph2DCamera((state) => states.push({ ...state }));
    camera.flyTo({ x: 100, y: 50, zoom: 2 }, 100, 0);
    expect(camera.isAnimating()).toBe(true);
    expect(camera.step(50)).toBe(true);
    expect(camera.state.x).toBeCloseTo(50);
    expect(camera.state.zoom).toBeCloseTo(1.5);
    expect(camera.step(100)).toBe(false);
    expect(camera.state).toEqual({ x: 100, y: 50, zoom: 2 });
    expect(states.length).toBeGreaterThan(0);

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
    }) as unknown as typeof window.matchMedia;
    try {
      camera.flyTo({ x: 0, y: 0, zoom: 4 }, 500, 0);
      expect(camera.isAnimating()).toBe(false);
      expect(camera.state).toEqual({ x: 0, y: 0, zoom: 4 });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe("graph 2D focus arcs", () => {
  it("marks links into highlighted nodes as amber backlinks", () => {
    const style = styleWithDistinctHighlight();
    const plan = planFocusArcs(
      [
        { key: "a->b", sourceId: "a", targetId: "b" },
        { key: "b->a", sourceId: "b", targetId: "a" },
        { key: "c->d", sourceId: "c", targetId: "d" },
      ],
      new Map([
        ["a->b", "highlighted"],
        ["b->a", "highlighted"],
        ["c->d", "regular"],
      ]),
      new Map([
        ["a", "highlighted"],
        ["b", "regular"],
        ["c", "lessened"],
        ["d", "lessened"],
      ]),
      style,
    );
    expect(plan.arcs.map((arc) => arc.key)).toEqual(["a->b", "b->a"]);
    expect(plan.arcs[0]).toMatchObject({ isBacklink: false, color: "#2e9cff" });
    expect(plan.arcs[1]).toMatchObject({ isBacklink: true, color: "#ffd200" });
    expect(plan.arcKeys.has("c->d")).toBe(false);
  });

  it("samples dense focuses and scales arc stroke", () => {
    const links = Array.from({ length: 400 }, (_, i) => ({
      key: `s->${i}`,
      sourceId: "s",
      targetId: `t${i}`,
    }));
    const plan = planFocusArcs(
      links,
      new Map(links.map((link) => [link.key, "highlighted" as const])),
      new Map([["s", "highlighted" as const]]),
      styleWithDistinctHighlight(),
    );
    expect(plan.arcs).toHaveLength(MAX_FOCUS_ARCS);
    expect(new Set(plan.arcs.map((arc) => arc.key)).size).toBe(MAX_FOCUS_ARCS);
    expect(plan.sparkCountPerArc).toBe(1);
    expect(plan.coreWidth).toBeLessThan(2.3);
    expect(focusArcStyle(2).sparkCountPerArc).toBe(3);
  });

  it("bends reciprocal links to opposite sides and leaves a core gap", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 200, y: 0 };
    const forward = arcControlFor(a, b, "a", "b", 6, 2);
    const reverse = arcControlFor(a, b, "b", "a", 6, 2);
    expect(Math.sign(forward.cy)).toBe(-Math.sign(reverse.cy));
    expect(forward.startT).toBeGreaterThanOrEqual(0.06);
    expect(forward.startT).toBeLessThanOrEqual(0.44);
    expect(quadraticPoint(a, { x: forward.cx, y: forward.cy }, b, 0)).toEqual(
      a,
    );
    expect(quadraticPoint(a, { x: forward.cx, y: forward.cy }, b, 1)).toEqual(
      b,
    );
  });
});

describe("graph 2D data and deterministic seeding", () => {
  it("builds nodes/links with folder keys, tag edges and missing placement", () => {
    const a = modelNode("/ws::docs/a.md", "note", ["/ws::missing:note:q3"]);
    const missing = modelNode("/ws::missing:note:q3", "placeholder", [
      "/ws::docs/a.md",
    ]);
    missing.properties = { isMissing: true };
    const tag = modelNode("design", "tag", ["/ws::docs/a.md"]);
    const visibleGraph = {
      nodes: [{ id: a.id }, { id: missing.id }, { id: tag.id }],
      nodeInfo: {
        [a.id]: a,
        [missing.id]: missing,
        [tag.id]: tag,
      },
      links: [
        { source: a.id, target: missing.id, isResolved: false },
        { source: tag.id, target: a.id },
      ],
    };
    const data = buildGraph2DData(visibleGraph, { nodeSizeMultiplier: 2 });
    expect(data.nodes).toHaveLength(3);
    expect(data.byId.get(a.id)?.folderKey).toBe("docs/");
    expect(data.byId.get(missing.id)?.folderKey).toBe("docs/");
    expect(data.byId.get(tag.id)?.folderKey).toBe("tag");
    expect(data.byId.get(a.id)?.radius).toBe(
      graph2DNodeRadius(a.neighbors.length, 2, nodeTypeSizeScale(a)),
    );
    expect(data.links[0]).toMatchObject({
      key: `${a.id}->${missing.id}`,
      isTagEdge: false,
      isMissing: true,
    });
    expect(data.links[1].isTagEdge).toBe(true);
  });

  it("seeds folder clusters deterministically and keeps folder rings fast", () => {
    const makeNodes = (): Graph2DNode[] =>
      ["docs/a", "docs/b", "docs/c", "journal/x"].map((id, index) => ({
        id,
        info: modelNode(id),
        degree: 1,
        radius: 5,
        folderKey: id.startsWith("docs")
          ? "docs/"
          : id.startsWith("journal")
            ? "journal/"
            : "tag",
        index,
      }));
    const first = makeNodes();
    const second = makeNodes();
    seedGraphPositions(first, 76);
    seedGraphPositions(second, 76);
    expect(first.map((n) => [n.id, n.x, n.y])).toEqual(
      second.map((n) => [n.id, n.x, n.y]),
    );
    for (const node of first) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    expect(warmupTicksFor(76)).toBe(180);
    expect(warmupTicksFor(2400)).toBe(24);
  });
});
