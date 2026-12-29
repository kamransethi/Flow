/** @jest-environment jsdom */
/**
 * Spec 221 T013: 2D label layer — cached text widths, off-screen culling,
 * 64 non-focused label cap, tag priority and constant screen-space sizing.
 */
import {
  Graph2DLabelLayer,
  MAX_NON_FOCUSED_LABELS_2D,
} from "../../../webview/graph-panel/foam/lib/graph-2d-labels";
import type { Graph2DNode } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import type { ResolvedStyle } from "../../../webview/graph-panel/foam/lib/types";
import type { NodeInfo } from "../../../webview/graph-panel/foam/protocol";

function style(): ResolvedStyle {
  return {
    background: "#101010",
    fontSize: 11,
    fontFamily: "sans-serif",
    lineColor: "#606060",
    lineWidth: 0.4,
    particleWidth: 1,
    highlightedForeground: "#ffffff",
    node: {
      note: "#8fb4ff",
      placeholder: "#f28b82",
      tag: "#f9c74f",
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

function node(id: string, x: number, y: number, type = "note"): Graph2DNode {
  const info: NodeInfo = {
    id,
    type,
    title: id,
    properties: {},
    tags: [],
  };
  return {
    id,
    info: { ...info, neighbors: [], links: [] },
    degree: 1,
    radius: 5,
    folderKey: "docs/",
    x,
    y,
  };
}

function fakeCanvas() {
  const measureText = jest.fn((text: string) => ({ width: text.length * 6 }));
  const fillText = jest.fn();
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    textAlign: "center",
    textBaseline: "middle",
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    beginPath: jest.fn(),
    roundRect: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    fillText,
    strokeText: jest.fn(),
    measureText,
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx, measureText, fillText };
}

function drawInput(
  nodes: Graph2DNode[],
  labelMode: "always" | "zoom" = "always",
) {
  return {
    nodes,
    states: null,
    style: style(),
    camera: { x: 0, y: 0, zoom: 1 },
    viewport: { width: 1000, height: 800 },
    dpr: 1,
    labelMode,
    labels: { fade: 0 },
    nodeFontSizeMultiplier: 1,
    keyboardFocusId: null,
    hoverId: null,
  };
}

describe("2D label layer (spec 221 T013)", () => {
  it("caches measured text widths across frames", () => {
    const { canvas, measureText, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    const nodes = [node("alpha", 0, 0)];
    layer.draw(drawInput(nodes));
    layer.draw(drawInput(nodes));
    expect(measureText).toHaveBeenCalledTimes(1);
    expect(fillText).toHaveBeenCalledWith(
      "alpha",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("culls off-screen nodes before measuring or drawing their labels", () => {
    const { canvas, measureText, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    layer.draw(drawInput([node("visible", 0, 0), node("offscreen", 50000, 0)]));
    expect(measureText).not.toHaveBeenCalledWith("offscreen");
    expect(fillText).not.toHaveBeenCalledWith(
      "offscreen",
      expect.any(Number),
      expect.any(Number),
    );
    expect(fillText).toHaveBeenCalledWith(
      "visible",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("caps non-focused labels at 64 while ranking notes above tags and missing notes", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    const nodes: Graph2DNode[] = [];
    for (let i = 0; i < 80; i++) {
      const column = i % 10;
      const row = Math.floor(i / 10);
      const type = i < 4 ? "tag" : i < 8 ? "placeholder" : "note";
      nodes.push(
        node(
          type === "tag"
            ? `tag-${i}`
            : type === "placeholder"
              ? `missing-${i}`
              : `note-${i}`,
          (column - 5) * 90,
          (row - 4) * 40,
          type,
        ),
      );
    }
    layer.draw(drawInput(nodes));
    expect(fillText).toHaveBeenCalledTimes(MAX_NON_FOCUSED_LABELS_2D);
    const drawn = fillText.mock.calls.map((call) => call[0] as string);
    expect(drawn.every((text) => text.startsWith("note-"))).toBe(true);
  });

  it("labels the overview by default in zoom mode at the fit camera", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    layer.draw({
      ...drawInput([node("alpha", 0, 0)], "zoom"),
      camera: { x: 0, y: 0, zoom: 0.5 },
      fitZoom: 0.5,
    });
    expect(fillText).toHaveBeenCalledWith(
      "alpha",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("hides zoom-mode labels at fit when the fade setting requires zooming in", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    layer.draw({
      ...drawInput([node("alpha", 0, 0)], "zoom"),
      camera: { x: 0, y: 0, zoom: 0.5 },
      fitZoom: 0.5,
      labels: { fade: -2 },
    });
    expect(fillText).not.toHaveBeenCalled();
  });

  it("keeps a keyboard-focused label visible below the zoom threshold", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    layer.draw({
      ...drawInput([node("alpha", 0, 0)], "zoom"),
      camera: { x: 0, y: 0, zoom: 0.5 },
      fitZoom: 0.5,
      labels: { fade: -2 },
      keyboardFocusId: "alpha",
    });
    expect(fillText).toHaveBeenCalledWith(
      "alpha",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("keeps a label on screen when its primary box is clipped by the edge", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    layer.draw(drawInput([node("edge", 0, 400)]));
    expect(fillText).toHaveBeenCalledTimes(1);
    expect((fillText.mock.calls[0] as unknown[])[2]).toBeLessThan(800);
  });

  it("moves a colliding label to an alternate box around its node", () => {
    const { canvas, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    // Same screen position: the higher-degree node keeps the first box and
    // the lower-degree node is placed in a fallback box.
    const first = node("higher", 0, 0);
    first.degree = 4;
    const second = node("lower", 0, 0);
    second.degree = 1;
    layer.draw(drawInput([second, first]));
    expect(fillText).toHaveBeenCalledTimes(2);
    const highY = (fillText.mock.calls[0] as unknown[])[2] as number;
    const lowY = (fillText.mock.calls[1] as unknown[])[2] as number;
    expect(lowY).not.toBe(highY);
  });

  it("keeps constant label size regardless of zoom", () => {
    const { canvas, ctx, fillText } = fakeCanvas();
    const layer = new Graph2DLabelLayer(canvas, document.createElement("div"));
    const nodes = [node("alpha", 0, 0)];
    layer.draw({ ...drawInput(nodes), camera: { x: 0, y: 0, zoom: 0.5 } });
    const fontAtFar = ctx.font;
    layer.draw({ ...drawInput(nodes), camera: { x: 0, y: 0, zoom: 4 } });
    expect(ctx.font).toBe(fontAtFar);
    expect(fillText).toHaveBeenCalled();
  });
});
