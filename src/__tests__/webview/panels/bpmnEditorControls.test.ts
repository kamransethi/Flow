/** @jest-environment jsdom */
import type { BpmnModelerLike } from "../../../webview/bpmn-panel/bpmnDocumentSync";
import {
  BPMN_COLOR_TOKEN_PRESETS,
  EMPTY_TOOLBAR_STATE,
  actionAlign,
  actionColor,
  actionDistribute,
  actionFit,
  actionLink,
  actionMoveToOrigin,
  actionRedo,
  actionResize,
  actionSearch,
  actionSpaceEvenly,
  actionToggleGrid,
  actionUndo,
  actionZoomReset,
  actionZoomStep,
  bpmnService,
  computeEqualSpacing,
  eligibleSpacingElements,
  matchColorPreset,
  readBpmnColorPresets,
  readToolbarState,
  type BpmnColorPreset,
} from "../../../webview/bpmn-panel/bpmnEditorControls";
import {
  FLOW_SPACE_EVENLY_COMMAND,
  FlowColorMarkerService,
  FlowResizeRules,
  FlowSpaceEvenlyService,
  constrainBounds,
  isResizableShape,
  resizeConstraintsFor,
  type SpaceEvenlyMove,
} from "../../../webview/bpmn-panel/bpmnResize";
import type { BpmnElementLike } from "../../../webview/bpmn-panel/bpmnLinks";

type Handler = (event: {
  element?: BpmnElementLike;
  elements?: BpmnElementLike[];
  context?: Record<string, unknown>;
}) => unknown;

function fakeEventBus() {
  const handlers = new Map<
    string,
    Array<{ priority: number; handler: Handler }>
  >();
  const on = jest.fn(
    (
      events: string | string[],
      priorityOrHandler: number | Handler,
      handler?: Handler,
    ) => {
      const priority =
        typeof priorityOrHandler === "number" ? priorityOrHandler : 1000;
      const fn =
        typeof priorityOrHandler === "number" ? handler! : priorityOrHandler;
      for (const event of Array.isArray(events) ? events : [events]) {
        handlers.set(event, [
          ...(handlers.get(event) ?? []),
          { priority, handler: fn },
        ]);
      }
    },
  );
  const fire = (
    event: string,
    payload: {
      element?: BpmnElementLike;
      elements?: BpmnElementLike[];
      context?: Record<string, unknown>;
    } = {},
  ) => {
    const list = [...(handlers.get(event) ?? [])].sort(
      (a, b) => b.priority - a.priority,
    );
    let result: unknown;
    for (const entry of list) {
      const value = entry.handler(payload);
      if (value !== undefined) {
        result = value;
        break;
      }
    }
    return result;
  };
  return { on, fire };
}

function task(
  id: string,
  x: number,
  y: number,
  width = 100,
  height = 80,
  extra: Partial<BpmnElementLike> = {},
): BpmnElementLike {
  return {
    id,
    type: "bpmn:Task",
    x,
    y,
    width,
    height,
    businessObject: {
      $type: "bpmn:Task",
      $instanceOf: (type: string) => type === "bpmn:Task",
    },
    ...extra,
  };
}

function eventElement(
  id: string,
  x: number,
  y: number,
  width = 36,
  height = 36,
): BpmnElementLike {
  return {
    id,
    type: "bpmn:StartEvent",
    x,
    y,
    width,
    height,
    businessObject: {
      $type: "bpmn:StartEvent",
      $instanceOf: (type: string) =>
        type === "bpmn:Event" || type === "bpmn:StartEvent",
    },
  };
}

function fakeModeler(services: Record<string, unknown>): BpmnModelerLike {
  return {
    importXML: jest.fn(async () => undefined),
    saveXML: jest.fn(async () => ({ xml: "" })),
    saveSVG: jest.fn(async () => ({ svg: "" })),
    destroy: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
    get: jest.fn((name: string) => {
      if (!(name in services)) throw new Error(`missing ${name}`);
      return services[name];
    }),
  } as unknown as BpmnModelerLike;
}

const PRESETS: BpmnColorPreset[] = [
  { id: "default", name: "Default", fill: "", stroke: "" },
  { id: "blue", name: "Blue", fill: "#dbeafe", stroke: "#1d4ed8" },
  { id: "red", name: "Red", fill: "#fee2e2", stroke: "#b91c1c" },
];

describe("color presets", () => {
  it("reads fixed token presets with a Default reset", () => {
    const values: Record<string, string> = {
      "--bpmn-color-blue-fill": "#DBEAFE",
      "--bpmn-color-blue-stroke": "#1D4ED8",
      "--bpmn-color-green-fill": "#DCFCE7",
      "--bpmn-color-green-stroke": "#15803D",
      "--bpmn-color-amber-fill": "#FEF3C7",
      "--bpmn-color-amber-stroke": "#B45309",
      "--bpmn-color-red-fill": "#FEE2E2",
      "--bpmn-color-red-stroke": "#B91C1C",
      "--bpmn-color-violet-fill": "#EDE9FE",
      "--bpmn-color-violet-stroke": "#6D28D9",
      "--bpmn-color-slate-fill": "#F1F5F9",
      "--bpmn-color-slate-stroke": "#475569",
    };
    const presets = readBpmnColorPresets((name) => values[name] ?? "");
    expect(presets).toHaveLength(7);
    expect(presets[0]).toEqual({
      id: "default",
      name: "Default",
      fill: "",
      stroke: "",
    });
    expect(presets[1]).toEqual({
      id: "blue",
      name: "Blue",
      fill: "#DBEAFE",
      stroke: "#1D4ED8",
    });
    expect(BPMN_COLOR_TOKEN_PRESETS.map((p) => p.name)).toEqual([
      "Blue",
      "Green",
      "Amber",
      "Red",
      "Violet",
      "Slate",
    ]);
  });

  it("matches presets for shapes, connections, mixed and colored selections", () => {
    const blue = task("A", 0, 0, 100, 80, {
      di: { "background-color": "#DBEAFE", "border-color": "#1D4ED8" },
    });
    const blue2 = { ...blue, id: "B" };
    const red = task("C", 0, 0, 100, 80, {
      di: { "background-color": "#FEE2E2", "border-color": "#B91C1C" },
    });
    const connection: BpmnElementLike = {
      id: "Flow_1",
      type: "bpmn:SequenceFlow",
      waypoints: [],
      di: { "border-color": "#1D4ED8" },
    };
    const uncolored = task("D", 0, 0);

    expect(matchColorPreset([], PRESETS)).toBeNull();
    expect(matchColorPreset([uncolored], PRESETS)).toBe("default");
    expect(matchColorPreset([blue, blue2], PRESETS)).toBe("blue");
    expect(matchColorPreset([connection], PRESETS)).toBe("blue");
    expect(matchColorPreset([blue, connection], PRESETS)).toBe("blue");
    expect(matchColorPreset([blue, red], PRESETS)).toBeNull();
    expect(matchColorPreset([blue, uncolored], PRESETS)).toBeNull();
  });
});

describe("equal spacing", () => {
  const a = task("A", 130, 110);
  const b = task("B", 310, 150);
  const c = task("C", 500, 180);

  it("spaces three shapes evenly between fixed outer shapes", () => {
    const moves = computeEqualSpacing([a, b, c], "horizontal", false);
    expect(moves).toHaveLength(1);
    expect(moves[0].shape.id).toBe("B");
    expect(moves[0].delta.x).toBeCloseTo(5);
    expect(moves[0].delta.y).toBe(0);
  });

  it("snaps intermediate positions to the 10px grid when enabled", () => {
    const moves = computeEqualSpacing([a, b, c], "horizontal", true);
    expect(moves[0].delta.x).toBe(10);
  });

  it("spaces vertically and keeps the outer shapes fixed", () => {
    const top = task("Top", 0, 100, 100, 50);
    const middle = task("Middle", 0, 260, 100, 50);
    const bottom = task("Bottom", 0, 500, 100, 50);
    const moves = computeEqualSpacing([top, middle, bottom], "vertical", false);
    expect(moves).toEqual([{ shape: middle, delta: { x: 0, y: 40 } }]);
  });

  it("ignores excluded element types and selections under three shapes", () => {
    const lane = task("Lane", 0, 0, 100, 100, {
      type: "bpmn:Lane",
      businessObject: {
        $type: "bpmn:Lane",
        $instanceOf: (type) => type === "bpmn:Lane",
      },
    });
    const annotation = {
      ...task("Note", 200, 0),
      type: "bpmn:TextAnnotation",
      businessObject: {
        $type: "bpmn:TextAnnotation",
        $instanceOf: (type: string) => type === "bpmn:TextAnnotation",
      },
    };
    const connection: BpmnElementLike = {
      id: "Flow_1",
      type: "bpmn:SequenceFlow",
      waypoints: [],
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    };
    expect(eligibleSpacingElements([a, lane, annotation, connection])).toEqual([
      a,
    ]);
    expect(computeEqualSpacing([a, b], "horizontal", false)).toEqual([]);
  });

  it("drops a child whose parent is also selected", () => {
    const parent = task("Parent", 0, 0, 200, 120);
    const child = task("Child", 10, 10, 50, 40, { parent });
    expect(eligibleSpacingElements([parent, child])).toEqual([parent]);
  });
});

describe("resize constraints", () => {
  it("uses activity, event and annotation minimums and supports stock shapes", () => {
    expect(resizeConstraintsFor(task("A", 0, 0))).toEqual({
      minWidth: 100,
      minHeight: 80,
      square: false,
    });
    expect(resizeConstraintsFor(eventElement("E", 0, 0))).toEqual({
      minWidth: 36,
      minHeight: 36,
      square: true,
    });
    expect(isResizableShape(task("A", 0, 0))).toBe(true);
    expect(isResizableShape(eventElement("E", 0, 0))).toBe(true);
    expect(isResizableShape({ id: "Flow", waypoints: [] })).toBe(false);
  });

  it("clamps width and height while keeping the anchored edge fixed", () => {
    const shape = task("A", 100, 100, 100, 80);
    expect(
      constrainBounds(
        shape,
        { x: 80, y: 90, width: 20, height: 20 },
        "nw",
        resizeConstraintsFor(shape),
      ),
    ).toEqual({ x: 100, y: 100, width: 100, height: 80 });
  });

  it("keeps events square and applies the 36px minimum", () => {
    const shape = eventElement("E", 40, 132, 36, 36);
    expect(
      constrainBounds(
        shape,
        { x: 40, y: 132, width: 80, height: 40 },
        "e",
        resizeConstraintsFor(shape),
      ),
    ).toEqual({ x: 40, y: 132, width: 80, height: 80 });
    expect(
      constrainBounds(
        shape,
        { x: 20, y: 20, width: 10, height: 10 },
        "nw",
        resizeConstraintsFor(shape),
      ),
    ).toEqual({ x: 40, y: 132, width: 36, height: 36 });
  });
});

describe("Flow bpmn-js module services", () => {
  it("registers activity and event resize rules", () => {
    const bus = fakeEventBus();
    FlowResizeRules(bus as never);
    expect(
      (FlowResizeRules as unknown as { $inject: string[] }).$inject,
    ).toEqual(["eventBus"]);

    const startContext: Record<string, unknown> = {
      shape: task("A", 0, 0),
    };
    bus.fire("resize.start", { context: startContext });
    expect(startContext.minDimensions).toEqual({ width: 100, height: 80 });

    const eventContext: Record<string, unknown> = {
      shape: eventElement("E", 40, 132),
      newBounds: { x: 40, y: 132, width: 80, height: 40 },
      direction: "e",
    };
    expect(
      bus.fire("commandStack.shape.resize.canExecute", {
        context: eventContext,
      }),
    ).toBe(true);
    expect(eventContext.newBounds).toEqual({
      x: 40,
      y: 132,
      width: 80,
      height: 80,
    });

    const lane = task("L", 0, 0, 100, 100, {
      type: "bpmn:Lane",
      businessObject: {
        $type: "bpmn:Lane",
        $instanceOf: (type) => type === "bpmn:Lane",
      },
    });
    expect(
      bus.fire("commandStack.shape.resize.canExecute", {
        context: { shape: lane },
      }),
    ).toBeUndefined();
  });

  it("moves spaced shapes through one registered command handler", () => {
    let registered = "";
    let handler: {
      postExecute?(context: { moves?: SpaceEvenlyMove[] }): void;
    } = {};
    const commandStack = {
      register: jest.fn(
        (
          command: string,
          next: { postExecute?(context: { moves?: SpaceEvenlyMove[] }): void },
        ) => {
          registered = command;
          handler = next;
        },
      ),
    };
    const modeling = { moveElements: jest.fn() };
    FlowSpaceEvenlyService(commandStack as never, modeling as never);
    expect(registered).toBe(FLOW_SPACE_EVENLY_COMMAND);
    const middle = task("B", 0, 0);
    handler.postExecute?.({
      moves: [{ shape: middle, delta: { x: 5, y: 0 } }],
    });
    expect(modeling.moveElements).toHaveBeenCalledWith(
      [middle],
      { x: 5, y: 0 },
      middle.parent,
    );
  });

  it("marks explicitly colored elements for dark-theme CSS", () => {
    const bus = fakeEventBus();
    const classList = { add: jest.fn(), remove: jest.fn() };
    const registry = {
      getAll: () => [colored, plain],
      getGraphics: jest.fn(() => ({ classList })),
    };
    const colored = task("Colored", 0, 0, 100, 80, {
      di: { "background-color": "#DBEAFE" },
    });
    const plain = task("Plain", 0, 0);
    FlowColorMarkerService(bus as never, registry as never);
    bus.fire("element.changed", { element: colored });
    expect(classList.add).toHaveBeenCalledWith("flow-bpmn-colored");
    bus.fire("element.changed", { element: plain });
    expect(classList.remove).toHaveBeenCalledWith("flow-bpmn-colored");
    bus.fire("import.done");
    expect(registry.getGraphics).toHaveBeenCalledTimes(4);
  });
});

describe("toolbar state and actions", () => {
  it("returns an empty state without a modeler", () => {
    expect(readToolbarState(null, PRESETS)).toEqual(EMPTY_TOOLBAR_STATE);
  });

  it("derives enablement, colors, size, link, history and zoom state", () => {
    const a = task("Task_1", 130, 110);
    const b = task("Task_2", 310, 150);
    const c = task("Task_3", 500, 180);
    const root: BpmnElementLike = { id: "Process_1", type: "bpmn:Process" };
    a.parent = root;
    b.parent = root;
    c.parent = root;
    const linked = {
      ...a,
      businessObject: {
        ...a.businessObject,
        extensionElements: {
          values: [{ $type: "flow:Link", href: "https://example.com/review" }],
        },
      },
    };
    const rules = { allowed: jest.fn(() => true) };
    const modeler = fakeModeler({
      selection: { get: () => [linked, b, c] },
      rules,
      commandStack: {
        canUndo: () => true,
        canRedo: () => false,
        execute: jest.fn(),
      },
      canvas: {
        zoom: jest.fn(),
        viewbox: () => ({ x: 0, y: 0, width: 100, height: 100, scale: 0.75 }),
        getRootElement: () => root,
      },
      gridSnapping: { isActive: () => false, toggleActive: jest.fn() },
      elementRegistry: {
        get: () => undefined,
        getAll: () => [root, linked, b, c],
      },
    });
    const state = readToolbarState(modeler, PRESETS);
    expect(state.ready).toBe(true);
    expect(state.canAlign).toBe(true);
    expect(state.canDistribute).toBe(true);
    expect(state.canSpaceEvenly).toBe(true);
    expect(state.canMoveToOrigin).toBe(true);
    expect(state.canColor).toBe(true);
    expect(state.currentColorId).toBe("default");
    expect(state.canSize).toBe(false);
    expect(state.canLink).toBe(false);
    expect(state.links).toEqual([
      { element: linked, href: "https://example.com/review" },
    ]);
    expect(state.canUndo).toBe(true);
    expect(state.canRedo).toBe(false);
    expect(state.zoomPercent).toBe(75);
    expect(state.gridActive).toBe(false);
    expect(rules.allowed).toHaveBeenCalledWith("elements.align", {
      elements: [linked, b, c],
    });
  });

  it("enables size and link for one shape and validates fallbacks", () => {
    const single = task("Task_1", 130, 110);
    const modeler = fakeModeler({
      selection: { get: () => [single] },
      canvas: {
        zoom: jest.fn(),
        viewbox: () => ({ x: 0, y: 0, width: 100, height: 100 }),
      },
      elementRegistry: { get: () => undefined, getAll: () => [single] },
    });
    const state = readToolbarState(modeler, PRESETS);
    expect(state.canAlign).toBe(false);
    expect(state.canDistribute).toBe(false);
    expect(state.canSpaceEvenly).toBe(false);
    expect(state.canSize).toBe(true);
    expect(state.sizeElement).toBe(single);
    expect(state.sizeConstraints).toEqual({
      minWidth: 100,
      minHeight: 80,
      square: false,
    });
    expect(state.canLink).toBe(true);
    expect(state.linkHref).toBe("");
    expect(state.canMoveToOrigin).toBe(true);
    expect(state.zoomPercent).toBe(100);
    expect(state.gridActive).toBe(true);

    const fallback = fakeModeler({
      selection: { get: () => [task("A", 0, 0), task("B", 200, 0)] },
    });
    expect(readToolbarState(fallback, PRESETS).canAlign).toBe(true);
  });

  it("routes editor actions and commands through bpmn-js services", () => {
    const editorActions = { trigger: jest.fn() };
    const commandStack = {
      canUndo: () => true,
      canRedo: () => true,
      execute: jest.fn(),
    };
    const canvas = {
      zoom: jest.fn(),
      viewbox: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    };
    const gridSnapping = { isActive: () => true, toggleActive: jest.fn() };
    const modeling = {
      updateProperties: jest.fn(),
      updateModdleProperties: jest.fn(),
      moveElements: jest.fn(),
      resizeShape: jest.fn(),
    };
    const moddle = {
      create: jest.fn((type: string, attrs?: Record<string, unknown>) => ({
        $type: type,
        ...(attrs ?? {}),
      })),
    };
    const tasks = [task("A", 130, 0), task("B", 310, 0), task("C", 500, 0)];
    const modeler = fakeModeler({
      editorActions,
      commandStack,
      canvas,
      gridSnapping,
      modeling,
      moddle,
      selection: { get: () => tasks },
    });

    actionAlign(modeler, "left");
    expect(editorActions.trigger).toHaveBeenCalledWith("alignElements", {
      type: "left",
    });
    actionDistribute(modeler, "horizontal");
    expect(editorActions.trigger).toHaveBeenCalledWith("distributeElements", {
      type: "horizontal",
    });
    actionMoveToOrigin(modeler);
    expect(editorActions.trigger).toHaveBeenCalledWith("moveToOrigin");
    actionColor(modeler, PRESETS[1]);
    expect(editorActions.trigger).toHaveBeenCalledWith("setColor", {
      fill: "#dbeafe",
      stroke: "#1d4ed8",
    });
    actionColor(modeler, PRESETS[0]);
    expect(editorActions.trigger).toHaveBeenCalledWith("setColor", {
      fill: undefined,
      stroke: undefined,
    });
    actionUndo(modeler);
    actionRedo(modeler);
    actionZoomStep(modeler, 1);
    actionZoomStep(modeler, -1);
    actionZoomReset(modeler);
    actionSearch(modeler);
    expect(editorActions.trigger).toHaveBeenCalledWith("undo");
    expect(editorActions.trigger).toHaveBeenCalledWith("redo");
    expect(editorActions.trigger).toHaveBeenCalledWith("stepZoom", {
      value: 1,
    });
    expect(editorActions.trigger).toHaveBeenCalledWith("stepZoom", {
      value: -1,
    });
    expect(editorActions.trigger).toHaveBeenCalledWith("zoom", { value: 1 });
    expect(editorActions.trigger).toHaveBeenCalledWith("find");

    actionFit(modeler);
    expect(canvas.zoom).toHaveBeenCalledWith("fit-viewport");
    actionToggleGrid(modeler);
    expect(gridSnapping.toggleActive).toHaveBeenCalled();

    expect(actionSpaceEvenly(modeler, "horizontal", false)).toBe(1);
    expect(commandStack.execute).toHaveBeenCalledWith(
      FLOW_SPACE_EVENLY_COMMAND,
      {
        moves: [{ shape: tasks[1], delta: { x: 5, y: 0 } }],
      },
    );

    actionResize(modeler, tasks[0], 50, 30);
    expect(modeling.resizeShape).toHaveBeenCalledWith(tasks[0], {
      x: 130,
      y: 0,
      width: 100,
      height: 80,
    });

    actionLink(modeler, tasks[0], "https://example.com");
    expect(modeling.updateProperties).toHaveBeenCalledWith(tasks[0], {
      extensionElements: expect.objectContaining({
        $type: "bpmn:ExtensionElements",
      }),
    });
  });

  it("returns undefined for missing services instead of throwing", () => {
    const modeler = fakeModeler({});
    expect(bpmnService(modeler, "missing")).toBeUndefined();
  });
});
