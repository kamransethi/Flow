/**
 * Node, label and link colours (spec 125, P-01..P-03): everything comes from
 * the --graph-* palette and honours "Color by"; no file-type colour table.
 */
import {
  getHighlightedLinkColor,
  getLinkColor,
  getNodeBaseColor,
  getNodeFillAndBorder,
  getNodeLabelColor,
  getNodeLabelText,
  getNodeTypeColor,
  isMissingLink,
  LESSENED_NODE_OPACITY,
  paletteOf,
} from "../../../webview/graph-panel/foam/lib/colors";
import { readGraphPalette } from "../../../webview/graph-panel/foam/lib/palette";
import type { ResolvedStyle } from "../../../webview/graph-panel/foam/lib/types";
import type { NodeInfo } from "../../../webview/graph-panel/foam/protocol";

// Real d3-color, so colours are parsed; tokens resolve to distinct test colours.
const TOKENS: Record<string, string> = {
  "--graph-node": "rgb(10, 10, 10)",
  "--graph-tag": "rgb(20, 20, 20)",
  "--graph-attachment": "rgb(30, 30, 30)",
  "--graph-image": "rgb(40, 40, 40)",
  "--graph-missing": "rgb(242, 139, 130)",
  "--graph-label-muted": "rgb(184, 177, 166)",
  "--graph-label-active": "rgb(255, 255, 255)",
  "--graph-label-missing": "rgb(242, 139, 130)",
  "--graph-accent": "rgb(250, 200, 0)",
  "--graph-backlink": "rgb(255, 210, 0)",
  "--graph-link-active": "rgb(0, 150, 255)",
  "--graph-palette-blue": "rgb(1, 2, 3)",
};
const palette = readGraphPalette((t) => TOKENS[t] ?? "rgb(99, 99, 99)");

const style: ResolvedStyle = {
  background: "rgb(0, 0, 0)",
  fontSize: 12,
  fontFamily: "sans-serif",
  lineColor: "rgb(60, 60, 60)",
  labelColor: "rgb(230, 230, 230)",
  lineWidth: 1,
  particleWidth: 1,
  highlightedForeground: "rgb(250, 200, 0)",
  node: {
    note: palette.note,
    tag: palette.tag,
    placeholder: palette.missing,
  },
  colorMode: "type",
  groups: [],
  palette,
  directoryColors: new Map([["specs/", palette.categorical[0]]]),
};

function node(
  id: string,
  type: string,
  properties: NodeInfo["properties"] = {},
): NodeInfo {
  return { id, type, title: id, properties, tags: [] };
}

describe("getNodeTypeColor", () => {
  it("returns the colour for a known type and falls back to notes", () => {
    expect(getNodeTypeColor("tag", style)).toBe(palette.tag);
    expect(getNodeTypeColor("unknown", style)).toBe(palette.note);
  });
});

describe("getNodeBaseColor", () => {
  it("no longer gives spec-kit files or PDFs their own Material colour", () => {
    expect(
      getNodeBaseColor(node("w::specs/spec.md", "note"), style, "type"),
    ).toBe(palette.note);
    expect(
      getNodeBaseColor(node("w::a/report.pdf", "attachment"), style, "type"),
    ).toBe(palette.attachment);
  });

  it("follows Color by: folder for every file type", () => {
    expect(
      getNodeBaseColor(node("w::specs/spec.md", "note"), style, "directory"),
    ).toBe(palette.categorical[0]);
    expect(
      getNodeBaseColor(
        node("w::specs/x.pdf", "attachment"),
        style,
        "directory",
      ),
    ).toBe(palette.categorical[0]);
  });

  it("paints missing notes with the missing token in every Color by", () => {
    for (const mode of ["none", "type", "directory"] as const) {
      expect(
        getNodeBaseColor(
          node("w::missing:note:q3-plan", "placeholder", { isMissing: true }),
          style,
          mode,
        ),
      ).toBe(palette.missing);
    }
  });

  it("derives a palette from node colours for styles without one", () => {
    const legacy: ResolvedStyle = { ...style, palette: undefined };
    expect(paletteOf(legacy).note).toBe(palette.note);
    expect(getNodeBaseColor(node("w::a.md", "note"), legacy, "type")).toBe(
      palette.note,
    );
  });
});

describe("getNodeFillAndBorder", () => {
  it("fills regular nodes with the category colour", () => {
    const { fill } = getNodeFillAndBorder(
      node("w::a/b.pdf", "attachment"),
      "regular",
      style,
      "type",
    );
    expect(fill.toString()).toBe(palette.attachment);
  });

  it("keeps the group fill on hover and adds a bright ring; dims lessened to 0.2", () => {
    const n = node("w::a.md", "note");
    const hi = getNodeFillAndBorder(n, "highlighted", style, "type");
    expect(hi.fill.toString()).toBe(palette.note);
    expect(hi.focusRing?.toString()).toBe("rgb(255, 255, 255)");
    expect(hi.dashed).toBe(false);
    const regular = getNodeFillAndBorder(n, "regular", style, "type");
    expect(regular.focusRing).toBeNull();
    const lessened = getNodeFillAndBorder(n, "lessened", style, "type");
    expect(lessened.fill.opacity).toBe(LESSENED_NODE_OPACITY);
    expect(LESSENED_NODE_OPACITY).toBe(0.2);
  });

  it("draws a missing note as a dashed ring in the missing colour", () => {
    const m = node("w::missing:note:q3", "placeholder", { isMissing: true });
    const paint = getNodeFillAndBorder(m, "regular", style, "type");
    expect(paint.dashed).toBe(true);
    expect(paint.fill.toString()).toBe(palette.missing);
  });
});

describe("getNodeLabelColor", () => {
  it("is muted when unfocused and bright when focused", () => {
    expect(getNodeLabelColor("regular", 0.5, style).formatRgb()).toBe(
      "rgba(184, 177, 166, 0.5)",
    );
    expect(getNodeLabelColor("highlighted", 0.2, style).formatRgb()).toBe(
      "rgb(255, 255, 255)",
    );
  });

  it("is coral for a missing note, focused or not", () => {
    expect(getNodeLabelColor("regular", 1, style, true).formatRgb()).toBe(
      "rgb(242, 139, 130)",
    );
    expect(getNodeLabelColor("highlighted", 1, style, true).formatRgb()).toBe(
      "rgb(242, 139, 130)",
    );
  });
});

describe("getNodeLabelText", () => {
  it("adds (missing) to a missing note only", () => {
    expect(
      getNodeLabelText({
        ...node("w::missing:note:q3-plan", "placeholder", { isMissing: true }),
        title: "q3-plan",
      }),
    ).toBe("q3-plan (missing)");
    expect(getNodeLabelText({ ...node("w::a.md", "note"), title: "A" })).toBe(
      "A",
    );
  });
});

describe("missing links", () => {
  const missing = node("w::missing:note:q3", "placeholder", {
    isMissing: true,
  });

  it("are unresolved links into a missing note", () => {
    expect(isMissingLink({ isResolved: false }, missing)).toBe(true);
    expect(isMissingLink({ isResolved: true }, missing)).toBe(false);
    expect(
      isMissingLink({ isResolved: false }, node("w::a.png", "image")),
    ).toBe(false);
    expect(isMissingLink({ isResolved: false }, undefined)).toBe(false);
  });

  it("are faded coral when regular and keep the highlight colour when focused", () => {
    expect(getLinkColor("regular", "note", "placeholder", style, true)).toBe(
      "rgba(242, 139, 130, 0.55)",
    );
    expect(
      getLinkColor("highlighted", "note", "placeholder", style, true),
    ).toBe(palette.linkActive);
  });
});

describe("getHighlightedLinkColor", () => {
  it("uses the backlink and active-link tokens", () => {
    expect(getHighlightedLinkColor(true, style)).toBe(palette.backlink);
    expect(getHighlightedLinkColor(false, style)).toBe(palette.linkActive);
  });
});
