/**
 * The graph's one categorical palette and its legend (spec 125, P-02/P-03).
 */
import {
  assignDirectoryColors,
  buildLegend,
  directoryKeyOf,
  GRAPH_PALETTE_NAMES,
  GRAPH_PALETTE_TOKENS,
  isMissingNode,
  OTHER_DIRECTORIES_KEY,
  paletteColor,
  readGraphPalette,
  resolveNodeCategory,
  type CategoryContext,
  type GraphPalette,
} from "../../../webview/graph-panel/foam/lib/palette";
import type {
  GroupRule,
  NodeInfo,
} from "../../../webview/graph-panel/foam/protocol";

// Token names stand in for colours, so every assertion names the token used.
const palette: GraphPalette = readGraphPalette((name) => `<${name}>`);

function node(
  id: string,
  type = "note",
  properties: NodeInfo["properties"] = {},
  title = id,
): NodeInfo {
  return { id, type, title, properties, tags: [] };
}

function ctx(
  colorBy: CategoryContext["colorBy"],
  nodes: NodeInfo[] = [],
  groups: GroupRule[] = [],
): CategoryContext {
  return {
    colorBy,
    palette,
    directoryColors: assignDirectoryColors(nodes, palette),
    groups,
  };
}

describe("readGraphPalette", () => {
  it("reads every colour from a --graph-* token", () => {
    expect(palette.categorical).toEqual(
      GRAPH_PALETTE_TOKENS.map((t) => `<${t}>`),
    );
    expect(palette.missing).toBe("<--graph-missing>");
    expect(palette.labelMuted).toBe("<--graph-label-muted>");
    expect(palette.labelActive).toBe("<--graph-label-active>");
    expect(palette.labelMissing).toBe("<--graph-label-missing>");
    expect(palette.active).toBe("<--graph-accent>");
    expect(palette.backlink).toBe("<--graph-backlink>");
    expect(palette.linkActive).toBe("<--graph-link-active>");
    expect(palette.icon).toBe("<--graph-node-icon>");
    for (const value of Object.values(palette).flat()) {
      expect(String(value)).toMatch(/^<--graph-[a-z-]+>$/);
    }
  });

  it("gives folder nodes their own category and token (spec 171)", () => {
    expect(palette.folder).toBe("<--graph-folder>");
    const folder = node("folder:w::docs", "folder");
    for (const colorBy of ["type", "directory"] as const) {
      expect(resolveNodeCategory(folder, ctx(colorBy, [folder]))).toEqual({
        key: "type:folder",
        label: "Folders",
        color: "<--graph-folder>",
      });
    }
  });

  it("names one slot per palette token", () => {
    expect(GRAPH_PALETTE_NAMES).toHaveLength(GRAPH_PALETTE_TOKENS.length);
  });
});

describe("paletteColor", () => {
  it("wraps around the palette", () => {
    expect(paletteColor(palette, 0)).toBe("<--graph-palette-blue>");
    expect(paletteColor(palette, GRAPH_PALETTE_TOKENS.length)).toBe(
      "<--graph-palette-blue>",
    );
    expect(paletteColor(palette, -1)).toBe("<--graph-palette-sky>");
  });

  it("falls back to the note colour for an empty palette", () => {
    expect(paletteColor({ ...palette, categorical: [] }, 3)).toBe(palette.note);
  });
});

describe("directoryKeyOf", () => {
  it("strips the workspace prefix and the file name", () => {
    expect(directoryKeyOf("/ws::docs/a/b.md")).toBe("docs/a/");
    expect(directoryKeyOf("/ws::readme.md")).toBe("./");
    expect(directoryKeyOf("C:\\ws::docs\\x.md")).toBe("docs/");
  });
});

describe("assignDirectoryColors", () => {
  it("gives the busiest folders the first palette slots, the rest none", () => {
    const nodes = [
      node("w::small/a.md"),
      node("w::big/a.md"),
      node("w::big/b.md"),
      node("w::big/c.md"),
      node("w::mid/a.md"),
      node("w::mid/b.md"),
      node("w::#tag", "tag"),
    ];
    const colors = assignDirectoryColors(nodes, palette);
    expect([...colors.entries()]).toEqual([
      ["big/", "<--graph-palette-blue>"],
      ["mid/", "<--graph-palette-violet>"],
      ["small/", "<--graph-palette-green>"],
    ]);
  });

  it("stops after the palette is used up", () => {
    const nodes = Array.from({ length: 12 }, (_, i) => node(`w::d${i}/a.md`));
    expect(assignDirectoryColors(nodes, palette).size).toBe(
      GRAPH_PALETTE_TOKENS.length,
    );
  });
});

describe("resolveNodeCategory", () => {
  it("honours Color by: type, file type no longer overrides it", () => {
    const pdf = node("w::specs/spec.pdf", "attachment");
    const spec = node("w::specs/spec.md");
    expect(resolveNodeCategory(pdf, ctx("type")).color).toBe(
      "<--graph-attachment>",
    );
    expect(resolveNodeCategory(spec, ctx("type")).color).toBe("<--graph-node>");
    expect(resolveNodeCategory(node("w::#x", "tag"), ctx("type")).label).toBe(
      "Tags",
    );
  });

  it("honours Color by: folder for notes and attachments alike", () => {
    const nodes = [
      node("w::docs/a.md"),
      node("w::docs/report.pdf", "attachment"),
      node("w::specs/spec.md"),
    ];
    const c = ctx("directory", nodes);
    expect(resolveNodeCategory(nodes[1], c)).toEqual({
      key: "dir:docs/",
      label: "docs/",
      color: "<--graph-palette-blue>",
    });
    expect(resolveNodeCategory(nodes[2], c).color).toBe(
      "<--graph-palette-violet>",
    );
    // Tags keep their type colour in folder mode.
    expect(resolveNodeCategory(node("w::#t", "tag"), c).color).toBe(
      "<--graph-tag>",
    );
  });

  it("puts folders beyond the palette into Other folders", () => {
    const c: CategoryContext = {
      ...ctx("directory"),
      directoryColors: new Map(),
    };
    expect(resolveNodeCategory(node("w::x/a.md"), c)).toEqual({
      key: OTHER_DIRECTORIES_KEY,
      label: "Other folders",
      color: "<--graph-palette-other>",
    });
  });

  it("uses one colour for everything with Color by: nothing", () => {
    const c = ctx("none");
    expect(resolveNodeCategory(node("w::a.pdf", "attachment"), c).color).toBe(
      "<--graph-node>",
    );
  });

  it("ranks missing note over current note over group over Color by", () => {
    const group: GroupRule = {
      id: "g1",
      label: "Path: docs",
      color: "<--graph-palette-pink>",
      enabled: true,
      match: { property: "path", value: "docs" },
    };
    const c = ctx("type", [], [group]);
    expect(resolveNodeCategory(node("w::docs/a.md"), c).color).toBe(
      "<--graph-palette-pink>",
    );
    expect(
      resolveNodeCategory(node("w::docs/a.md", "note", { isActive: true }), c)
        .color,
    ).toBe("<--graph-accent>");
    expect(
      resolveNodeCategory(
        node("w::missing:note:docs", "placeholder", {
          isMissing: true,
          isActive: true,
        }),
        c,
      ).color,
    ).toBe("<--graph-missing>");
    expect(
      resolveNodeCategory(node("w::docs/a.md"), {
        ...c,
        groups: [{ ...group, enabled: false }],
      }).color,
    ).toBe("<--graph-node>");
  });
});

describe("buildLegend", () => {
  it("counts one Missing note row, last, with the canvas colour and ring (spec 130)", () => {
    const missing = node("w::missing:note:q3-plan", "placeholder", {
      isMissing: true,
    });
    const nodes = [
      node("w::a.md"),
      node("w::b.md"),
      node("w::#t", "tag"),
      node("w::missing:file:old.png", "placeholder", { isMissing: true }),
      missing,
    ];
    for (const colorBy of ["type", "directory", "none"] as const) {
      const c = ctx(colorBy, nodes);
      const legend = buildLegend(nodes, c);
      const last = legend[legend.length - 1];
      expect([last.label, last.count]).toEqual(["Missing note", 2]);
      expect(legend.filter((e) => e.key === "missing")).toHaveLength(1);
      expect(last.color).toBe(resolveNodeCategory(missing, c).color);
      expect(last.color).toBe("<--graph-missing>");
      expect(last.shape).toBe("ring");
    }
    const c = ctx("type", nodes);
    expect(buildLegend(nodes, c).map((e) => [e.label, e.count])).toEqual([
      ["Notes", 2],
      ["Tags", 1],
      ["Missing note", 2],
    ]);
    // Only the missing category is a ring.
    expect(
      buildLegend(nodes, c)
        .filter((e) => e.key !== "missing")
        .every((e) => e.shape === undefined),
    ).toBe(true);
  });

  it("treats any placeholder-typed node as a missing note", () => {
    expect(
      resolveNodeCategory(node("w::x", "placeholder"), ctx("type")).key,
    ).toBe("missing");
    expect(isMissingNode(node("w::x", "note", { isMissing: true }))).toBe(true);
    expect(isMissingNode(node("w::x", "note"))).toBe(false);
  });

  it("lists groups first in their order, other folders and current note last", () => {
    const groups: GroupRule[] = [
      {
        id: "b",
        label: "Path: b",
        color: "<--graph-palette-green>",
        enabled: true,
        match: { property: "path", value: "b/" },
      },
      {
        id: "a",
        label: "Path: a",
        color: "<--graph-palette-teal>",
        enabled: true,
        match: { property: "path", value: "a/" },
      },
    ];
    const nodes = [
      node("w::a/1.md"),
      node("w::b/1.md"),
      node("w::c/1.md"),
      node("w::c/2.md", "note", { isActive: true }),
    ];
    const c: CategoryContext = {
      ...ctx("directory", [], groups),
      directoryColors: new Map(),
    };
    expect(buildLegend(nodes, c).map((e) => e.label)).toEqual([
      "Path: b",
      "Path: a",
      "Other folders",
      "Current note",
    ]);
  });
});
