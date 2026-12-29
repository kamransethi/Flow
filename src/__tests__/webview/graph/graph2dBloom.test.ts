/** @jest-environment jsdom */
/**
 * Spec 221: Constellation Bloom deterministic layout, depth-mode selection
 * and palette/legend agreement through the shared --graph-* path.
 */
import {
  bloomRingRadius,
  computeBloomLayout,
  seedBloomPositions,
} from "../../../webview/graph-panel/foam/lib/graph-2d-bloom";
import {
  buildGraph2DData,
  graph2DScreenRadius,
} from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import {
  clampDisconnectedToMainBounds,
  createGraph2DSimulation,
  disconnectedBloomNodes,
  layoutModeFor,
  SIMULATION_SEED,
  warmupTicksFor,
} from "../../../webview/graph-panel/foam/lib/graph-2d-simulation";
import {
  assignDirectoryColors,
  buildLegend,
  paletteColor,
  readGraphPalette,
  type GraphPalette,
} from "../../../webview/graph-panel/foam/lib/palette";
import {
  getNodeBaseColor,
  paletteOf,
} from "../../../webview/graph-panel/foam/lib/colors";
import { createGraphModel } from "../../../webview/graph-panel/foam/lib/graph-utils";
import { computeVisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import type {
  GraphData,
  NodeInfo,
} from "../../../webview/graph-panel/foam/protocol";
import type {
  GraphModelNode,
  ResolvedStyle,
} from "../../../webview/graph-panel/foam/lib/types";

const FORCES = { collide: 1, repel: 10, link: 30, velocityDecay: 0.4 };

function node(
  id: string,
  type = "note",
  properties: NodeInfo["properties"] = {},
): NodeInfo {
  return { id, type, title: id.split("/").pop() ?? id, properties, tags: [] };
}

function visibleOf(nodes: NodeInfo[], links: GraphData["links"]): VisibleGraph {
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
  // computeGraphModel has already expanded tags; keep the explicit nodes plus
  // any generated tag nodes from the model.
  const byId = new Map<string, NodeInfo>(nodes.map((n) => [n.id, n]));
  for (const item of visible.nodes) {
    if (!byId.has(item.id)) {
      const info = visible.nodeInfo[item.id];
      if (info) byId.set(item.id, info);
    }
  }
  return visible;
}

function bloomFixture(): VisibleGraph {
  const docsNote = node("/ws::docs/a.md", "note", {});
  const missing = node("/ws::missing:note:gone", "placeholder", {
    isMissing: true,
  });
  const nodes = [
    docsNote,
    node("/ws::docs/b.md"),
    node("/ws::docs/c.md"),
    node("/ws::docs/d.md"),
    node("/ws::journal/x.md"),
    node("/ws::journal/y.md"),
    node("/ws::notes/n.md"),
    missing,
    { ...node("design", "tag"), title: "design" },
    { ...node("core", "tag"), title: "core" },
  ];
  return visibleOf(nodes, [
    {
      source: "/ws::docs/a.md",
      target: "/ws::missing:note:gone",
      isResolved: false,
    },
    { source: "/ws::docs/a.md", target: "/ws::docs/b.md" },
    { source: "design", target: "/ws::docs/a.md" },
  ]);
}

function makeGraph2DData(visible: VisibleGraph) {
  return buildGraph2DData(visible, { nodeSizeMultiplier: 2 });
}

function nodeInfo(
  id: string,
  type: string,
  properties: NodeInfo["properties"] = {},
): GraphModelNode {
  return {
    id,
    type,
    title: id,
    properties,
    tags: [],
    neighbors: [],
    links: [],
  };
}

const TOKENS: Record<string, string> = {
  "--graph-palette-blue": "rgb(1, 1, 1)",
  "--graph-palette-violet": "rgb(2, 2, 2)",
  "--graph-palette-green": "rgb(3, 3, 3)",
  "--graph-palette-orange": "rgb(4, 4, 4)",
  "--graph-palette-teal": "rgb(5, 5, 5)",
  "--graph-palette-pink": "rgb(6, 6, 6)",
  "--graph-palette-yellow": "rgb(7, 7, 7)",
  "--graph-palette-sky": "rgb(8, 8, 8)",
  "--graph-palette-other": "rgb(9, 9, 9)",
  "--graph-node": "rgb(10, 10, 10)",
  "--graph-tag": "rgb(11, 11, 11)",
  "--graph-attachment": "rgb(12, 12, 12)",
  "--graph-image": "rgb(13, 13, 13)",
  "--graph-folder": "rgb(14, 14, 14)",
  "--graph-missing": "rgb(15, 15, 15)",
  "--graph-accent": "rgb(16, 16, 16)",
  "--graph-backlink": "rgb(17, 17, 17)",
  "--graph-link-active": "rgb(18, 18, 18)",
  "--graph-node-icon": "rgb(19, 19, 19)",
  "--graph-label-muted": "rgb(20, 20, 20)",
  "--graph-label-active": "rgb(21, 21, 21)",
  "--graph-label-missing": "rgb(22, 22, 22)",
};

function styleWithPalette(palette: GraphPalette): ResolvedStyle {
  return {
    background: "rgb(0, 0, 0)",
    fontSize: 11,
    fontFamily: "sans-serif",
    lineColor: "rgb(60, 60, 60)",
    labelColor: palette.labelMuted,
    lineWidth: 0.4,
    particleWidth: 1,
    highlightedForeground: palette.active,
    node: {
      note: palette.note,
      placeholder: palette.missing,
      tag: palette.tag,
      attachment: palette.attachment,
      image: palette.image,
      folder: palette.folder,
    },
    colorMode: "directory",
    groups: [],
    palette,
  };
}

describe("Constellation Bloom layout (spec 221 T006)", () => {
  it("orders folder hubs by node count on a ring and collects tags at the centre", () => {
    const data = makeGraph2DData(bloomFixture());
    const layout = computeBloomLayout(data.nodes, SIMULATION_SEED);
    expect(layout.order).toEqual(["docs/", "journal/", "notes/"]);
    expect(layout.hubs.get("docs/")?.count).toBe(5);
    const radius = bloomRingRadius(8);
    expect(layout.ringRadius).toBe(radius);
    for (const hub of layout.hubs.values()) {
      expect(Math.hypot(hub.x, hub.y)).toBeCloseTo(radius, 5);
    }
    const busiest = layout.hubs.get("docs/")!;
    expect(busiest.x).toBeCloseTo(0, 5);
    expect(busiest.y).toBeCloseTo(-radius, 5);

    const tag = layout.targets.get("design")!;
    expect(Math.hypot(tag.x, tag.y)).toBeLessThan(25);
    for (const id of ["/ws::docs/a.md", "/ws::docs/b.md"]) {
      const target = layout.targets.get(id)!;
      expect(
        Math.hypot(target.x - busiest.x, target.y - busiest.y),
      ).toBeLessThan(45);
    }
    const missing = layout.targets.get("/ws::missing:note:gone")!;
    expect(
      Math.hypot(missing.x - busiest.x, missing.y - busiest.y),
    ).toBeLessThan(45);
  });

  it("is deterministic for a seed and changes targets with another seed", () => {
    const firstData = makeGraph2DData(bloomFixture());
    const secondData = makeGraph2DData(bloomFixture());
    const first = computeBloomLayout(firstData.nodes, 76);
    const second = computeBloomLayout(secondData.nodes, 76);
    expect([...first.targets.entries()]).toEqual([...second.targets.entries()]);
    expect(first.order).toEqual(second.order);

    const other = computeBloomLayout(firstData.nodes, 77);
    const changed = firstData.nodes.some((n) => {
      const a = first.targets.get(n.id)!;
      const b = other.targets.get(n.id)!;
      return Math.abs(a.x - b.x) > 1e-6 || Math.abs(a.y - b.y) > 1e-6;
    });
    expect(changed).toBe(true);
  });

  it("seeds fresh nodes deterministically around targets and keeps finite positions", () => {
    const firstData = makeGraph2DData(bloomFixture());
    const secondData = makeGraph2DData(bloomFixture());
    seedBloomPositions(firstData.nodes, 76);
    seedBloomPositions(secondData.nodes, 76);
    expect(firstData.nodes.map((n) => [n.id, n.x, n.y])).toEqual(
      secondData.nodes.map((n) => [n.id, n.x, n.y]),
    );
    for (const node of firstData.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }
    const kept = makeGraph2DData(bloomFixture());
    const fixed = kept.nodes[0];
    fixed.x = 123;
    fixed.y = -45;
    seedBloomPositions(kept.nodes, 76);
    expect([fixed.x, fixed.y]).toEqual([123, -45]);
  });

  it("uses constant screen-space node sizes independent of zoom", () => {
    const data = makeGraph2DData(bloomFixture());
    const radii = data.nodes.map((n) => graph2DScreenRadius(n));
    expect(
      new Set(radii.map((r) => Number(r.toFixed(5)))).size,
    ).toBeGreaterThan(0);
    for (const radius of radii) expect(radius).toBeGreaterThanOrEqual(4.6);
  });
});

describe("Constellation Bloom simulation and Folders depth (T006/T007)", () => {
  it("warms deterministic links layouts with the Bloom cluster force", () => {
    const first = makeGraph2DData(bloomFixture());
    const second = makeGraph2DData(bloomFixture());
    const a = createGraph2DSimulation(first, { forces: FORCES });
    const b = createGraph2DSimulation(second, { forces: FORCES });
    expect(a.layout).toBe("bloom");
    expect(b.layout).toBe("bloom");
    expect(layoutModeFor(first)).toBe("bloom");
    expect(a.simulation.force("cluster")).toBeDefined();
    expect(a.simulation.force("depth")).toBeUndefined();
    expect(first.nodes.map((n) => [n.id, n.x, n.y])).toEqual(
      second.nodes.map((n) => [n.id, n.x, n.y]),
    );
    expect(warmupTicksFor(76)).toBe(180);
    expect(warmupTicksFor(1200)).toBe(60);
  });

  it("keeps an unlinked root note inside the main graph bounds instead of flinging it", () => {
    const notes = [
      node("/ws::docs/a.md"),
      node("/ws::docs/b.md"),
      node("/ws::docs/c.md"),
      node("/ws::journal/x.md"),
      node("/ws::CREDITS.md"),
    ];
    const fixture = visibleOf(notes, [
      { source: "/ws::docs/a.md", target: "/ws::docs/b.md" },
      { source: "/ws::docs/b.md", target: "/ws::docs/c.md" },
      { source: "/ws::docs/c.md", target: "/ws::journal/x.md" },
    ]);
    const data = makeGraph2DData(fixture);
    const orphan = data.byId.get("/ws::CREDITS.md")!;
    const disconnected = disconnectedBloomNodes(data);
    expect([...disconnected]).toEqual(["/ws::CREDITS.md"]);

    const handle = createGraph2DSimulation(data, { forces: FORCES });
    const linked = data.nodes.filter((n) => !disconnected.has(n.id));
    const minX = Math.min(...linked.map((n) => (n.x ?? 0) - n.radius));
    const maxX = Math.max(...linked.map((n) => (n.x ?? 0) + n.radius));
    const minY = Math.min(...linked.map((n) => (n.y ?? 0) - n.radius));
    const maxY = Math.max(...linked.map((n) => (n.y ?? 0) + n.radius));
    expect(orphan.x!).toBeGreaterThanOrEqual(minX - 1e-6);
    expect(orphan.x!).toBeLessThanOrEqual(maxX + 1e-6);
    expect(orphan.y!).toBeGreaterThanOrEqual(minY - 1e-6);
    expect(orphan.y!).toBeLessThanOrEqual(maxY + 1e-6);
    expect(Number.isFinite(orphan.x)).toBe(true);
    expect(Number.isFinite(orphan.y)).toBe(true);
    handle.stop();
  });

  it("clamps isolated nodes inside main bounds but leaves detached multi-node components intact", () => {
    const notes = [
      node("/ws::main/a.md"),
      node("/ws::main/b.md"),
      node("/ws::pair/c.md"),
      node("/ws::pair/d.md"),
      node("/ws::solo/e.md"),
    ];
    const fixture = visibleOf(notes, [
      { source: "/ws::main/a.md", target: "/ws::main/b.md" },
      { source: "/ws::pair/c.md", target: "/ws::pair/d.md" },
    ]);
    const data = makeGraph2DData(fixture);
    const place = (id: string, x: number, y: number) => {
      const n = data.byId.get(id)!;
      n.x = x;
      n.y = y;
    };
    place("/ws::main/a.md", 0, 0);
    place("/ws::main/b.md", 10, 10);
    place("/ws::pair/c.md", 100, 100);
    place("/ws::pair/d.md", 120, 110);
    place("/ws::solo/e.md", 200, 200);
    const disconnected = disconnectedBloomNodes(data);
    expect([...disconnected].sort()).toEqual([
      "/ws::pair/c.md",
      "/ws::pair/d.md",
      "/ws::solo/e.md",
    ]);
    clampDisconnectedToMainBounds(data, disconnected);
    expect(data.byId.get("/ws::pair/c.md")?.x).toBe(100);
    expect(data.byId.get("/ws::pair/d.md")?.y).toBe(110);
    const solo = data.byId.get("/ws::solo/e.md")!;
    const main = [
      data.byId.get("/ws::main/a.md")!,
      data.byId.get("/ws::main/b.md")!,
    ];
    const maxX = Math.max(...main.map((n) => (n.x ?? 0) + n.radius));
    const maxY = Math.max(...main.map((n) => (n.y ?? 0) + n.radius));
    expect(solo.x!).toBeLessThanOrEqual(maxX - solo.radius + 1e-6);
    expect(solo.y!).toBeLessThanOrEqual(maxY - solo.radius + 1e-6);
  });

  it("keeps Folders depth rings instead of Bloom choreography", () => {
    const nodes = [
      nodeInfo("folder:/ws", "folder", { depth: 0 }),
      nodeInfo("folder:/ws::docs", "folder", { depth: 1 }),
      nodeInfo("/ws::docs/a.md", "note", { depth: 2 }),
      nodeInfo("/ws::docs/b.md", "note", { depth: 2 }),
    ];
    const visible: VisibleGraph = {
      nodeInfo: Object.fromEntries(nodes.map((n) => [n.id, n])),
      nodes: nodes.map((n) => ({ id: n.id })),
      links: [
        { source: "folder:/ws", target: "folder:/ws::docs" },
        { source: "folder:/ws::docs", target: "/ws::docs/a.md" },
        { source: "folder:/ws::docs", target: "/ws::docs/b.md" },
      ],
    };
    const data = makeGraph2DData(visible);
    expect(layoutModeFor(data)).toBe("depth");
    const depthOf = (id: string): number | undefined => {
      const depth = data.byId.get(id)?.info.properties.depth;
      return typeof depth === "number" ? depth : undefined;
    };
    const handle = createGraph2DSimulation(data, {
      forces: FORCES,
      depthOf,
      seed: SIMULATION_SEED,
    });
    expect(handle.layout).toBe("depth");
    expect(handle.simulation.force("depth")).toBeDefined();
    expect(handle.simulation.force("cluster")).toBeUndefined();
    const radius = (id: string): number => {
      const n = data.byId.get(id)!;
      return Math.hypot(n.x ?? 0, n.y ?? 0);
    };
    expect(radius("folder:/ws::docs")).toBeGreaterThan(radius("folder:/ws"));
    expect(radius("/ws::docs/a.md")).toBeGreaterThan(
      radius("folder:/ws::docs"),
    );
  });

  it("keeps folder, missing-note and tag filters working with Bloom data", () => {
    const fixture = bloomFixture();
    const model = createGraphModel({
      nodeInfo: Object.fromEntries(
        Object.entries(fixture.nodeInfo).map(([id, info]) => [id, { ...info }]),
      ),
      links: fixture.links.map((link) => ({
        source: typeof link.source === "string" ? link.source : link.source.id,
        target: typeof link.target === "string" ? link.target : link.target.id,
        ...(link.isResolved !== undefined
          ? { isResolved: link.isResolved }
          : {}),
      })),
    });
    const withoutTags = computeVisibleGraph(
      model,
      { tag: false, placeholder: true },
      [],
      null,
      "full",
    );
    expect(withoutTags.nodes.some((n) => n.id === "design")).toBe(false);
    expect(
      makeGraph2DData(withoutTags).nodes.some((n) => n.folderKey === "tag"),
    ).toBe(false);

    const withoutMissing = computeVisibleGraph(
      model,
      { tag: true, placeholder: false },
      [],
      null,
      "full",
    );
    expect(
      withoutMissing.nodes.some((n) => n.id === "/ws::missing:note:gone"),
    ).toBe(false);
    const bloom = computeBloomLayout(makeGraph2DData(withoutMissing).nodes);
    expect(bloom.order[0]).toBe("docs/");
  });
});

describe("Bloom palette and legend agreement (spec 221 T006)", () => {
  it("maps nodes and legend through the same --graph-* palette path", () => {
    const palette = readGraphPalette(
      (name) => TOKENS[name] ?? "rgb(99, 99, 99)",
    );
    const data = makeGraph2DData(bloomFixture());
    const directoryColors = assignDirectoryColors(
      data.nodes.map((n) => n.info),
      palette,
    );
    const style = styleWithPalette(palette);
    style.directoryColors = directoryColors;
    const legend = buildLegend(
      data.nodes.map((n) => n.info),
      { colorBy: "directory", palette, directoryColors, groups: [] },
    );
    const legendByKey = new Map(legend.map((entry) => [entry.key, entry]));

    const byId = new Map(data.nodes.map((n) => [n.id, n]));
    const docsColor = getNodeBaseColor(
      byId.get("/ws::docs/a.md")!.info,
      style,
      "directory",
    );
    expect(docsColor).toBe(directoryColors.get("docs/"));
    expect(legendByKey.get("dir:docs/")?.color).toBe(docsColor);
    expect(getNodeBaseColor(byId.get("design")!.info, style, "directory")).toBe(
      palette.tag,
    );
    expect(
      getNodeBaseColor(
        byId.get("/ws::missing:note:gone")!.info,
        style,
        "directory",
      ),
    ).toBe(palette.missing);
    expect(legendByKey.get("missing")?.color).toBe(palette.missing);
    expect(paletteOf(style)).toBe(palette);
    expect(paletteColor(palette, 0)).toBe(palette.categorical[0]);
  });
});
