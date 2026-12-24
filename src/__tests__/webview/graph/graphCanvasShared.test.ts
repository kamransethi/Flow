import {
  buildAppendSelectionDetail,
  createGraphCanvasInteractionHandlers,
  motionDuration,
  nextKeyboardNode,
  particleCountFor,
  prefersReducedMotion,
  syncVisibleGraphData,
} from "../../../webview/graph-panel/foam/components/graph-canvas-shared";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";

describe("graph-canvas-shared", () => {
  it("buildAppendSelectionDetail returns append=true when shift is pressed", () => {
    const event = {
      getModifierState: (key: string) => key === "Shift",
    } as unknown as MouseEvent;

    expect(buildAppendSelectionDetail(event)).toEqual({ append: true });
  });

  it("syncVisibleGraphData updates nodes and links to match visible graph", () => {
    const data = {
      nodes: [{ id: "a" }, { id: "stale" }],
      links: [],
    };

    const visibleGraph = {
      nodeInfo: {},
      nodes: [{ id: "a" }, { id: "b" }],
      links: [
        {
          source: "a",
          target: "b",
          type: "wikilink",
          path: "notes/a.md",
        },
      ],
    } as unknown as VisibleGraph;

    syncVisibleGraphData(data, visibleGraph);

    expect(data.nodes).toEqual([{ id: "a" }, { id: "b" }]);
    expect(data.links).toHaveLength(1);
    expect((data.links[0] as any).source).toBe("a");
    expect((data.links[0] as any).target).toBe("b");
  });

  it("nextKeyboardNode picks the nearest node in the arrow direction and wraps", () => {
    const nodes = [
      { id: "center", x: 0, y: 0 },
      { id: "right", x: 100, y: 10 },
      { id: "down", x: 5, y: 80 },
      { id: "left", x: -90, y: 0 },
      { id: "hidden", x: 1, y: 1 },
    ];
    const visible = new Set(["center", "right", "down", "left"]);
    expect(nextKeyboardNode(nodes, "center", "ArrowRight", visible)).toBe(
      "right",
    );
    expect(nextKeyboardNode(nodes, "center", "ArrowDown", visible)).toBe(
      "down",
    );
    expect(nextKeyboardNode(nodes, "center", "ArrowLeft", visible)).toBe(
      "left",
    );
    expect(nextKeyboardNode(nodes, "center", "ArrowUp", visible)).toBe("right");
    expect(nextKeyboardNode(nodes, null, "Home", visible)).toBe("center");
    expect(nextKeyboardNode(nodes, null, "End", visible)).toBe("right");
    expect(nextKeyboardNode(nodes, null, "ArrowDown", visible)).toBe("center");
    expect(nextKeyboardNode(nodes, null, "ArrowDown", new Set())).toBeNull();
  });

  it("createGraphCanvasInteractionHandlers emits hover/click/background events", () => {
    const container = document.createElement("div");
    const emit = jest.fn();
    const handlers = createGraphCanvasInteractionHandlers(container, emit);

    handlers.onNodeHover({ id: "n1" });
    expect(emit).toHaveBeenCalledWith("canvas-node-hover", "n1");
    expect(container.style.cursor).toBe("pointer");

    const clickEvent = {
      getModifierState: (key: string) => key === "Shift",
    } as unknown as MouseEvent;

    handlers.onNodeClick({ id: "n1" }, clickEvent);
    expect(emit).toHaveBeenCalledWith("canvas-node-click", {
      nodeId: "n1",
      append: true,
    });

    handlers.onBackgroundClick(clickEvent);
    expect(emit).toHaveBeenCalledWith("canvas-background-click", {
      append: true,
    });

    const priorCalls = emit.mock.calls.length;
    handlers.dispose();
    container.dispatchEvent(new Event("mouseleave"));
    expect(emit.mock.calls.length).toBe(priorCalls);
  });
});

describe("motion (spec 143 AC7, AC10)", () => {
  const withReducedMotion = (reduce: boolean) => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: reduce && query.includes("prefers-reduced-motion"),
      }),
    });
  };
  afterEach(() => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it("requests no particles at rest, one on a highlighted link", () => {
    withReducedMotion(false);
    expect(particleCountFor("regular", "forward")).toBe(0);
    expect(particleCountFor("lessened", "forward")).toBe(0);
    expect(particleCountFor("highlighted", "forward")).toBe(1);
    expect(particleCountFor("highlighted", "reverse")).toBe(1);
  });

  it("honours link animation off", () => {
    withReducedMotion(false);
    expect(particleCountFor("highlighted", "off")).toBe(0);
  });

  it("requests no particles and zero-length transitions under reduced motion", () => {
    withReducedMotion(true);
    expect(particleCountFor("highlighted", "forward")).toBe(0);
    expect(motionDuration(300)).toBe(0);
    expect(prefersReducedMotion()).toBe(true);
  });

  it("keeps transition lengths otherwise", () => {
    withReducedMotion(false);
    expect(motionDuration(300)).toBe(300);
  });
});
