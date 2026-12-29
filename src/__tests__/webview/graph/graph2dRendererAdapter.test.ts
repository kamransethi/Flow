/** @jest-environment jsdom */
import { Graph2DRenderer } from "../../../webview/graph-panel/foam/lib/graph-2d-renderer";
import type { Graph2DEngine } from "../../../webview/graph-panel/foam/lib/graph-2d-engine-contract";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";

function fakeEngine(): Graph2DEngine {
  return {
    setVisibleGraph: jest.fn(),
    setStates: jest.fn(),
    setStyle: jest.fn(),
    setForces: jest.fn(),
    setLabelOptions: jest.fn(),
    setNodeSizeMultiplier: jest.fn(),
    setLinkWidthMultiplier: jest.fn(),
    setAnimateLinks: jest.fn(),
    setReducedMotion: jest.fn(),
    setMaxFitZoom: jest.fn(),
    setHoverNode: jest.fn(),
    setKeyboardFocus: jest.fn(),
    centerOnNode: jest.fn(),
    centerOnPoint: jest.fn(),
    replayEntrance: jest.fn(),
    keyboardNodes: jest.fn(() => [{ id: "a", x: 1, y: 2 }]),
    visibleNodeIds: jest.fn(() => new Set(["a"])),
    nodeScreenPosition: jest.fn(() => ({ x: 3, y: 4 })),
    zoomToFit: jest.fn(),
    resetView: jest.fn(),
    zoom: jest.fn(),
    zoomBy: jest.fn(),
    zoomPercent: jest.fn(() => 125),
    exportImage: jest.fn(() => "data:image/png;base64,AA"),
    sparkCount: jest.fn(() => 2),
    arcCount: jest.fn(() => 1),
    dispose: jest.fn(),
  };
}

describe("Graph2DRenderer lazy-engine adapter", () => {
  it("forwards every prop and public method to the engine", () => {
    const engine = fakeEngine();
    const renderer = new Graph2DRenderer(engine);
    const visible = { nodeInfo: {}, nodes: [], links: [] } as VisibleGraph;
    const style = { background: "#000" } as never;
    const forces = { collide: 1, repel: 2, link: 3, velocityDecay: 0.4 };

    renderer.setVisibleGraph(visible);
    renderer.setStates(null);
    renderer.setStyle(style, []);
    renderer.setForces(forces);
    renderer.setLabelOptions({
      labelMode: "zoom",
      labels: { fade: 0 },
      nodeFontSizeMultiplier: 1,
    });
    renderer.setNodeSizeMultiplier(2);
    renderer.setLinkWidthMultiplier(2);
    renderer.setAnimateLinks("forward");
    renderer.setReducedMotion(true);
    renderer.setMaxFitZoom(3);
    renderer.setHoverNode("a");
    renderer.setKeyboardFocus("a");
    renderer.centerOnNode("a");
    renderer.centerOnNode("a", 2, 100, ["b"]);
    renderer.centerOnPoint(10, 20);
    renderer.replayEntrance();
    expect(renderer.keyboardNodes()).toEqual([{ id: "a", x: 1, y: 2 }]);
    expect(renderer.visibleNodeIds()).toEqual(new Set(["a"]));
    expect(renderer.nodeScreenPosition("a")).toEqual({ x: 3, y: 4 });
    renderer.zoomToFit();
    renderer.resetView(200);
    renderer.zoom(2, 100);
    renderer.zoomBy(1.5);
    expect(renderer.zoomPercent()).toBe(125);
    expect(renderer.exportImage()).toBe("data:image/png;base64,AA");
    expect(renderer.sparkCount()).toBe(2);
    expect(renderer.arcCount()).toBe(1);
    renderer.dispose();

    expect(engine.setVisibleGraph).toHaveBeenCalledWith(visible);
    expect(engine.setStates).toHaveBeenCalledWith(null);
    expect(engine.setStyle).toHaveBeenCalledWith(style, []);
    expect(engine.setForces).toHaveBeenCalledWith(forces);
    expect(engine.setLabelOptions).toHaveBeenCalledWith({
      labelMode: "zoom",
      labels: { fade: 0 },
      nodeFontSizeMultiplier: 1,
    });
    expect(engine.setNodeSizeMultiplier).toHaveBeenCalledWith(2);
    expect(engine.setLinkWidthMultiplier).toHaveBeenCalledWith(2);
    expect(engine.setAnimateLinks).toHaveBeenCalledWith("forward");
    expect(engine.setReducedMotion).toHaveBeenCalledWith(true);
    expect(engine.setMaxFitZoom).toHaveBeenCalledWith(3);
    expect(engine.setHoverNode).toHaveBeenCalledWith("a");
    expect(engine.setKeyboardFocus).toHaveBeenCalledWith("a");
    expect(engine.centerOnNode).toHaveBeenNthCalledWith(
      1,
      "a",
      undefined,
      300,
      undefined,
    );
    expect(engine.centerOnNode).toHaveBeenNthCalledWith(2, "a", 2, 100, ["b"]);
    expect(engine.centerOnPoint).toHaveBeenCalledWith(10, 20, 120);
    expect(engine.replayEntrance).toHaveBeenCalled();
    expect(engine.zoomToFit).toHaveBeenCalledWith(500);
    expect(engine.resetView).toHaveBeenCalledWith(200);
    expect(engine.zoom).toHaveBeenCalledWith(2, 100);
    expect(engine.zoomBy).toHaveBeenCalledWith(1.5, 300);
    expect(engine.dispose).toHaveBeenCalled();
  });
});
