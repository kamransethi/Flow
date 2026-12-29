/** @jest-environment jsdom */
/**
 * Spec 221 T011–T013: canvas engine integration — idle RAF, theme repaint,
 * spring drag via pointer input, dropped home across filter/replay, and fit
 * bounds updating on release.
 */
import { createGraph2DCanvasEngine } from "../../../webview/graph-panel/foam/lib/graph-2d-canvas-engine";
import type { Graph2DEngine } from "../../../webview/graph-panel/foam/lib/graph-2d-engine-contract";
import { computeVisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import { createGraphModel } from "../../../webview/graph-panel/foam/lib/graph-utils";
import type { Graph2DData } from "../../../webview/graph-panel/foam/lib/graph-2d-data";
import type { ResolvedStyle } from "../../../webview/graph-panel/foam/lib/types";
import type { VisibleGraph } from "../../../webview/graph-panel/foam/lib/graph-view-model";
import type { NodeInfo } from "../../../webview/graph-panel/foam/protocol";

const BASE_STYLE: ResolvedStyle = {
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
    attachment: "#f4a261",
    image: "#ce9bff",
  },
  colorMode: "type",
  groups: [],
  palette: {
    categorical: ["#8fb4ff"],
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

function styleWithNoteColor(note: string): ResolvedStyle {
  return {
    ...BASE_STYLE,
    node: { ...BASE_STYLE.node, note },
    palette: { ...BASE_STYLE.palette!, note },
  };
}

function makeCtx() {
  const fills: string[] = [];
  let fillStyle = "";
  const ctx = {
    font: "",
    strokeStyle: "",
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    textAlign: "center",
    textBaseline: "middle",
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    fillRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    setLineDash: jest.fn(),
    fillText: jest.fn(),
    strokeText: jest.fn(),
    roundRect: jest.fn(),
    measureText: jest.fn((text: string) => ({ width: text.length * 6 })),
    createRadialGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
    drawImage: jest.fn(),
  };
  Object.defineProperty(ctx, "fillStyle", {
    get: () => fillStyle,
    set: (value: string) => {
      fillStyle = value;
      fills.push(value);
    },
  });
  return { ctx, fills };
}

function node(id: string): NodeInfo {
  return { id, type: "note", title: id, properties: {}, tags: [] };
}

function visible(ids = ["/ws::a.md", "/ws::b.md", "/ws::c.md"]): VisibleGraph {
  const nodes = ids.map((id) => node(id));
  const links = ids.slice(1).map((id, index) => ({
    source: ids[index],
    target: id,
  }));
  return computeVisibleGraph(
    createGraphModel({
      nodeInfo: Object.fromEntries(nodes.map((n) => [n.id, n])),
      links,
    }),
    {},
    [],
    null,
    "full",
  );
}

type TestWindow = Window & {
  requestAnimationFrame: (cb: FrameRequestCallback) => number;
  cancelAnimationFrame: (id: number) => void;
};

describe("2D canvas engine integration (spec 221)", () => {
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }>;
  let rafSeq: number;
  let now: number;
  let originalRaf: TestWindow["requestAnimationFrame"];
  let originalCancel: TestWindow["cancelAnimationFrame"];

  beforeEach(() => {
    rafQueue = [];
    rafSeq = 0;
    now = 1000;
    const testWindow = window as TestWindow;
    originalRaf = testWindow.requestAnimationFrame;
    originalCancel = testWindow.cancelAnimationFrame;
    testWindow.requestAnimationFrame = jest.fn((cb: FrameRequestCallback) => {
      const id = ++rafSeq;
      rafQueue.push({ id, cb });
      return id;
    });
    testWindow.cancelAnimationFrame = jest.fn((id: number) => {
      rafQueue = rafQueue.filter((entry) => entry.id !== id);
    });
    jest.spyOn(performance, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    const testWindow = window as TestWindow;
    testWindow.requestAnimationFrame = originalRaf;
    testWindow.cancelAnimationFrame = originalCancel;
    jest.restoreAllMocks();
  });

  function flush(maxFrames = 100, step = 16): number {
    let frames = 0;
    while (rafQueue.length > 0 && frames < maxFrames) {
      const next = rafQueue.shift()!;
      now += step;
      next.cb(now);
      frames++;
    }
    return frames;
  }

  function mount() {
    const canvasCtx = makeCtx();
    const labelCtx = makeCtx();
    const canvas = document.createElement("canvas");
    const labelCanvas = document.createElement("canvas");
    canvas.getContext = jest.fn(() => canvasCtx.ctx) as never;
    labelCanvas.getContext = jest.fn(() => labelCtx.ctx) as never;
    (canvas as HTMLCanvasElement).getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const container = document.createElement("div");
    container.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const tooltip = document.createElement("div");
    const onHover = jest.fn();
    const onNodeClick = jest.fn();
    const onBackgroundClick = jest.fn();
    const onZoom = jest.fn();
    const engine = createGraph2DCanvasEngine({
      container,
      canvas,
      labelCanvas,
      tooltip,
      onHover,
      onNodeClick,
      onBackgroundClick,
      onZoom,
    });
    engine.setReducedMotion(true);
    engine.setStyle(BASE_STYLE);
    return {
      engine,
      canvas,
      tooltip,
      canvasCtx,
      onHover,
      onNodeClick,
      onBackgroundClick,
      onZoom,
    };
  }

  function graphData(engine: Graph2DEngine): Graph2DData {
    return (engine as unknown as { data: Graph2DData }).data;
  }

  it("idles RAF when nothing animates and repaints the canvas on theme style changes", () => {
    const { engine, canvasCtx } = mount();
    engine.setVisibleGraph(visible());
    flush();
    expect(rafQueue).toHaveLength(0);

    const before = canvasCtx.fills.length;
    engine.setStyle(styleWithNoteColor("#112233"));
    expect(rafQueue).toHaveLength(1);
    flush();
    expect(rafQueue).toHaveLength(0);
    expect(canvasCtx.fills.slice(before)).toContain("rgb(17, 34, 51)");

    const second = canvasCtx.fills.length;
    engine.setStyle(styleWithNoteColor("#445566"));
    flush();
    expect(canvasCtx.fills.slice(second)).toContain("rgb(68, 85, 102)");
    engine.dispose();
  });

  it("drags with live springs, keeps the dropped home, updates fit and survives filters/replay", () => {
    const { engine, canvas, onNodeClick, onHover } = mount();
    engine.setVisibleGraph(visible());
    flush();
    expect(rafQueue).toHaveLength(0);
    engine.setReducedMotion(false);

    const data = graphData(engine);
    const a = data.byId.get("/ws::a.md")!;
    const b = data.byId.get("/ws::b.md")!;
    const homeA = { x: a.homeX!, y: a.homeY! };
    const homeB = { x: b.homeX!, y: b.homeY! };
    const startA = engine.nodeScreenPosition("/ws::a.md")!;
    const startAZoom = engine.zoomPercent();

    const fire = (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      canvas.dispatchEvent(event);
    };

    fire("pointerdown", startA.x, startA.y);
    fire("pointermove", startA.x + 300, startA.y + 120);
    flush(8);
    expect(b.x).not.toBeCloseTo(homeB.x);
    expect(a.x).not.toBeCloseTo(homeA.x);

    fire("pointerup", startA.x + 300, startA.y + 120);
    flush(600);
    expect(rafQueue).toHaveLength(0);
    expect(onNodeClick).not.toHaveBeenCalled();
    expect(onHover).not.toHaveBeenCalled();
    expect(a.x).toBeCloseTo(a.homeX!);
    expect(a.y).toBeCloseTo(a.homeY!);
    expect(b.x).toBeCloseTo(homeB.x);
    expect(b.y).toBeCloseTo(homeB.y);
    const dropped = { x: a.x ?? 0, y: a.y ?? 0 };
    expect(
      Math.hypot(dropped.x - homeA.x, dropped.y - homeA.y),
    ).toBeGreaterThan(1);

    // Fit bounds include the dropped node after release.
    engine.zoomToFit(0);
    expect(engine.zoomPercent()).not.toBe(startAZoom);
    flush();

    const screenA = engine.nodeScreenPosition("/ws::a.md")!;
    const screenB = engine.nodeScreenPosition("/ws::b.md")!;
    // Filter out c; the dropped home of a survives the rebuild.
    engine.setVisibleGraph(visible(["/ws::a.md", "/ws::b.md"]));
    flush();
    expect(graphData(engine).byId.get("/ws::a.md")!.x).toBeCloseTo(dropped.x);
    expect(graphData(engine).byId.get("/ws::a.md")!.y).toBeCloseTo(dropped.y);
    expect(engine.nodeScreenPosition("/ws::a.md")!.x).toBeCloseTo(screenA.x);
    expect(engine.nodeScreenPosition("/ws::b.md")!.x).toBeCloseTo(screenB.x);

    // Replay snaps everything home, then returns to the current (dropped) home.
    engine.replayEntrance();
    expect(rafQueue.length).toBeGreaterThan(0);
    flush(500, 32);
    expect(rafQueue).toHaveLength(0);
    const replayedA = graphData(engine).byId.get("/ws::a.md")!;
    expect(replayedA.x ?? 0).toBeCloseTo(dropped.x);
    expect(replayedA.y ?? 0).toBeCloseTo(dropped.y);
    engine.dispose();
  });

  it("refreshes Bloom homes after a force change so a filter rebuild does not snap back", () => {
    const { engine } = mount();
    engine.setReducedMotion(true);
    engine.setVisibleGraph(visible());
    flush();
    const first = graphData(engine).byId.get("/ws::a.md")!;
    const oldHome = { x: first.homeX!, y: first.homeY! };

    engine.setForces({
      collide: 3,
      repel: 60,
      link: 60,
      velocityDecay: 0.4,
    });
    const sim = (
      engine as unknown as {
        sim: {
          simulation: { stop(): void; tick(iterations?: number): void };
        };
      }
    ).sim;
    sim.simulation.stop();
    sim.simulation.tick(40);
    const moved = { x: first.x!, y: first.y! };
    expect(
      Math.hypot(moved.x - oldHome.x, moved.y - oldHome.y),
    ).toBeGreaterThan(0.5);

    engine.setVisibleGraph(visible(["/ws::a.md", "/ws::b.md"]));
    flush();
    const after = graphData(engine).byId.get("/ws::a.md")!;
    expect(after.x).toBeCloseTo(moved.x);
    expect(after.y).toBeCloseTo(moved.y);
    expect(after.homeX).toBeCloseTo(moved.x);
    expect(after.homeY).toBeCloseTo(moved.y);

    engine.setForces({
      collide: 2,
      repel: 20,
      link: 20,
      velocityDecay: 0.4,
    });
    engine.setVisibleGraph(visible(["/ws::a.md", "/ws::b.md"]));
    flush();
    const rebuilt = graphData(engine).byId.get("/ws::a.md")!;
    expect(rebuilt.homeX).toBeCloseTo(rebuilt.x!);
    expect(rebuilt.homeY).toBeCloseTo(rebuilt.y!);
    engine.dispose();
  });

  it("dispose cancels pending frames, disconnects observers, drops listeners and is idempotent", () => {
    const observers: Array<{ observed: Element[]; disconnected: boolean }> = [];
    class FakeResizeObserver {
      readonly record = { observed: [] as Element[], disconnected: false };
      constructor(_callback: ResizeObserverCallback) {
        observers.push(this.record);
      }
      observe(target: Element) {
        this.record.observed.push(target);
      }
      disconnect() {
        this.record.disconnected = true;
      }
      unobserve() {}
    }
    const originalRO = (globalThis as { ResizeObserver?: unknown })
      .ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
      FakeResizeObserver;
    try {
      const { engine, canvas, tooltip, canvasCtx, onHover } = mount();
      engine.setReducedMotion(false);
      engine.setVisibleGraph(visible());
      flush(1, 16);
      expect(rafQueue.length).toBeGreaterThan(0);
      expect(observers).toHaveLength(1);
      expect(observers[0].observed).toHaveLength(1);

      engine.setHoverNode("/ws::b.md");
      expect(tooltip.hidden).toBe(false);
      const clearsBefore = canvasCtx.ctx.clearRect.mock.calls.length;

      engine.dispose();

      expect(rafQueue).toHaveLength(0);
      expect(observers[0].disconnected).toBe(true);
      expect(tooltip.hidden).toBe(true);
      expect(canvasCtx.ctx.clearRect.mock.calls.length).toBeGreaterThan(
        clearsBefore,
      );

      canvas.dispatchEvent(
        new MouseEvent("pointermove", {
          bubbles: true,
          clientX: 100,
          clientY: 100,
        }),
      );
      expect(onHover).not.toHaveBeenCalled();
      engine.setStyle(styleWithNoteColor("#222222"));
      expect(rafQueue).toHaveLength(0);
      expect(() => engine.dispose()).not.toThrow();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = originalRO;
    }
  });
});
