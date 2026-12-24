/**
 * Flow bpmn-js additions:
 *  - task/call-activity/sub-process and event resize rules with minimums;
 *  - the single-command equal-spacing handler;
 *  - explicit BPMN DI colors marked so dark theme overrides leave them alone.
 */
import type { BpmnElementLike, BpmnModdleElementLike } from "./bpmnLinks";

export const FLOW_SPACE_EVENLY_COMMAND = "elements.flowSpaceEvenly";

export interface ResizeConstraints {
  minWidth: number;
  minHeight: number;
  square: boolean;
}

interface EventBusLike {
  on(
    events: string | string[],
    priorityOrCallback: number | ((event: EventLike) => unknown),
    callback?: (event: EventLike) => unknown,
  ): void;
}

interface EventLike {
  element?: BpmnElementLike;
  elements?: BpmnElementLike[];
  context?: {
    shape?: BpmnElementLike;
    newBounds?: BoundsLike;
    direction?: string;
    minDimensions?: { width: number; height: number };
  };
}

interface BoundsLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ElementRegistryLike {
  getAll?(): BpmnElementLike[];
  filter?(fn: (element: BpmnElementLike) => boolean): BpmnElementLike[];
  getGraphics?(
    element: BpmnElementLike,
  ): { classList?: { add(t: string): void; remove(t: string): void } } | null;
}

interface CommandStackLike {
  register(
    command: string,
    handler: { postExecute?(context: { moves?: SpaceEvenlyMove[] }): void },
  ): void;
}

interface ModelingMoveLike {
  moveElements(
    shapes: BpmnElementLike[],
    delta: { x: number; y: number },
    target?: BpmnElementLike,
  ): void;
}

export interface SpaceEvenlyMove {
  shape: BpmnElementLike;
  delta: { x: number; y: number };
}

export function isBpmnType(element: BpmnElementLike, type: string): boolean {
  const bo = element.businessObject;
  if (bo && typeof bo.$instanceOf === "function") {
    return bo.$instanceOf(type);
  }
  const own = bo?.$type ?? element.type;
  if (!own) return false;
  if (own === type) return true;
  if (type === "bpmn:Task") {
    return /Task$/.test(own) && own !== "bpmn:CallActivity";
  }
  if (type === "bpmn:Event") {
    return /Event$/.test(own);
  }
  return false;
}

export function hasBpmnEventDefinition(
  element: BpmnElementLike,
  definitionType: string,
): boolean {
  const defs = readProp(element.businessObject, "eventDefinitions");
  if (!Array.isArray(defs)) return false;
  return defs.some((def) => {
    if (!def || typeof def !== "object") return false;
    const record = def as {
      $instanceOf?: (type: string) => boolean;
      $type?: string;
    };
    if (typeof record.$instanceOf === "function") {
      return record.$instanceOf(definitionType);
    }
    return record.$type === definitionType;
  });
}

/** Mirrors bpmn-js DiUtil.isExpanded for sub-processes and participants. */
export function isExpandedBpmnElement(element: BpmnElementLike): boolean {
  if (isBpmnType(element, "bpmn:CallActivity")) return false;
  if (isBpmnType(element, "bpmn:SubProcess")) {
    const di = element.di;
    if (di && readProp(di, "$type") === "bpmndi:BPMNPlane") return true;
    return !!readProp(di, "isExpanded");
  }
  if (isBpmnType(element, "bpmn:Participant")) {
    return !!readProp(element.businessObject, "processRef");
  }
  return true;
}

/** Mirrors bpmn-js DiUtil.isHorizontal (participants and lanes). */
export function isHorizontalBpmnElement(element: BpmnElementLike): boolean {
  const value = readProp(element.di, "isHorizontal");
  return value === undefined ? true : !!value;
}

export function getChildLaneElements(
  element: BpmnElementLike,
): BpmnElementLike[] {
  return (element.children ?? []).filter((child) =>
    isBpmnType(child, "bpmn:Lane"),
  );
}

export function isEventSubProcessElement(element: BpmnElementLike): boolean {
  return !!readProp(element.businessObject, "triggeredByEvent");
}

export function isLabelElement(element: BpmnElementLike): boolean {
  return element.type === "label" || !!element.labelTarget;
}

export function isShapeElement(element: BpmnElementLike): boolean {
  return (
    !element.waypoints &&
    !isLabelElement(element) &&
    typeof element.width === "number" &&
    typeof element.height === "number" &&
    typeof element.x === "number" &&
    typeof element.y === "number"
  );
}

export function isFlowResizable(element: BpmnElementLike): boolean {
  return (
    isBpmnType(element, "bpmn:Task") ||
    isBpmnType(element, "bpmn:CallActivity") ||
    isBpmnType(element, "bpmn:SubProcess") ||
    isBpmnType(element, "bpmn:Event")
  );
}

export function isStockResizable(element: BpmnElementLike): boolean {
  return (
    isBpmnType(element, "bpmn:Lane") ||
    isBpmnType(element, "bpmn:Participant") ||
    isBpmnType(element, "bpmn:TextAnnotation") ||
    isBpmnType(element, "bpmn:Group")
  );
}

export function isResizableShape(element: BpmnElementLike): boolean {
  return (
    isShapeElement(element) &&
    (isFlowResizable(element) || isStockResizable(element))
  );
}

export function resizeConstraintsFor(
  element: BpmnElementLike,
): ResizeConstraints {
  if (isBpmnType(element, "bpmn:Event")) {
    return { minWidth: 36, minHeight: 36, square: true };
  }
  if (
    isBpmnType(element, "bpmn:Task") ||
    isBpmnType(element, "bpmn:CallActivity") ||
    isBpmnType(element, "bpmn:SubProcess")
  ) {
    return { minWidth: 100, minHeight: 80, square: false };
  }
  if (isBpmnType(element, "bpmn:TextAnnotation")) {
    return { minWidth: 100, minHeight: 40, square: false };
  }
  return { minWidth: 10, minHeight: 10, square: false };
}

/** Clamp bounds to the shape constraints, keeping the anchored edges fixed. */
export function constrainBounds(
  shape: BpmnElementLike,
  bounds: BoundsLike,
  direction: string,
  constraints: ResizeConstraints,
): BoundsLike {
  const shapeX = shape.x ?? bounds.x;
  const shapeY = shape.y ?? bounds.y;
  const shapeWidth = shape.width ?? bounds.width;
  const shapeHeight = shape.height ?? bounds.height;
  const next = { ...bounds };

  if (constraints.square) {
    const side = Math.max(
      bounds.width,
      bounds.height,
      constraints.minWidth,
      constraints.minHeight,
    );
    next.width = side;
    next.height = side;
    if (direction.includes("w")) next.x = shapeX + shapeWidth - side;
    else next.x = bounds.x;
    if (direction.includes("n")) next.y = shapeY + shapeHeight - side;
    else next.y = bounds.y;
    return next;
  }

  if (next.width < constraints.minWidth) {
    next.width = constraints.minWidth;
    if (direction.includes("w")) next.x = shapeX + shapeWidth - next.width;
  }
  if (next.height < constraints.minHeight) {
    next.height = constraints.minHeight;
    if (direction.includes("n")) next.y = shapeY + shapeHeight - next.height;
  }
  return next;
}

function readProp(obj: unknown, name: string): unknown {
  if (!obj || typeof obj !== "object") return undefined;
  const record = obj as Record<string, unknown>;
  if (typeof record.get === "function") {
    const value = (record.get as (key: string) => unknown).call(obj, name);
    if (value !== undefined) return value;
  }
  return record[name];
}

function hasColorValue(di: BpmnModdleElementLike | undefined): boolean {
  if (!di) return false;
  const names = [
    "fill",
    "stroke",
    "background-color",
    "border-color",
    "color:background-color",
    "color:border-color",
    "bioc:fill",
    "bioc:stroke",
  ];
  return names.some((name) => {
    const value = readProp(di, name);
    return typeof value === "string" && value.length > 0;
  });
}

export function elementHasExplicitColor(element: BpmnElementLike): boolean {
  const di = element.di;
  if (hasColorValue(di)) return true;
  const label = readProp(di, "label");
  if (label && readProp(label, "color")) return true;
  if (element.labelTarget) {
    const target = element.labelTarget as BpmnElementLike;
    if (elementHasExplicitColor(target)) return true;
  }
  return false;
}

export function FlowResizeRules(eventBus: EventBusLike): void {
  eventBus.on("resize.start", 2000, (event) => {
    const context = event.context;
    const shape = context?.shape;
    if (!shape || !isFlowResizable(shape)) return;
    const constraints = resizeConstraintsFor(shape);
    context.minDimensions = {
      width: constraints.minWidth,
      height: constraints.minHeight,
    };
  });

  eventBus.on("commandStack.shape.resize.canExecute", 1500, (event) => {
    const context = event.context;
    const shape = context?.shape;
    if (!shape || !isFlowResizable(shape)) return undefined;
    if (context.newBounds) {
      const constrained = constrainBounds(
        shape,
        context.newBounds,
        context.direction ?? "",
        resizeConstraintsFor(shape),
      );
      Object.assign(context.newBounds, constrained);
    }
    return true;
  });
}
(FlowResizeRules as unknown as { $inject: string[] }).$inject = ["eventBus"];

export function FlowSpaceEvenlyService(
  commandStack: CommandStackLike,
  modeling: ModelingMoveLike,
): void {
  commandStack.register(FLOW_SPACE_EVENLY_COMMAND, {
    postExecute(context) {
      const moves = context.moves ?? [];
      for (const move of moves) {
        modeling.moveElements([move.shape], move.delta, move.shape.parent);
      }
    },
  });
}
(FlowSpaceEvenlyService as unknown as { $inject: string[] }).$inject = [
  "commandStack",
  "modeling",
];

export function FlowColorMarkerService(
  eventBus: EventBusLike,
  elementRegistry: ElementRegistryLike,
): void {
  const mark = (element: BpmnElementLike): void => {
    const gfx = elementRegistry.getGraphics?.(element);
    const classList = gfx?.classList;
    if (!classList) return;
    if (elementHasExplicitColor(element)) classList.add("flow-bpmn-colored");
    else classList.remove("flow-bpmn-colored");
  };
  const markAll = (): void => {
    const elements =
      elementRegistry.getAll?.() ?? elementRegistry.filter?.(() => true) ?? [];
    for (const element of elements) mark(element);
  };
  eventBus.on("element.changed", (event) => {
    if (event.element) mark(event.element);
  });
  eventBus.on("elements.changed", (event) => {
    for (const element of event.elements ?? []) mark(element);
  });
  eventBus.on("import.done", () => markAll());
}
(FlowColorMarkerService as unknown as { $inject: string[] }).$inject = [
  "eventBus",
  "elementRegistry",
];

export const flowBpmnModule = {
  __init__: ["flowResizeRules", "flowSpaceEvenly", "flowColorMarker"],
  flowResizeRules: ["type", FlowResizeRules],
  flowSpaceEvenly: ["type", FlowSpaceEvenlyService],
  flowColorMarker: ["type", FlowColorMarkerService],
};
