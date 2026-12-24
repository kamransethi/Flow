/**
 * Pure toolbar state and actions for the Flow BPMN panel.
 * All persistence goes through bpmn-js services; colors live in CSS tokens.
 */
import type { BpmnModelerLike } from "./bpmnDocumentSync";
import {
  FLOW_SPACE_EVENLY_COMMAND,
  constrainBounds,
  isBpmnType,
  isExpandedBpmnElement,
  isLabelElement,
  isResizableShape,
  isShapeElement,
  resizeConstraintsFor,
  type ResizeConstraints,
  type SpaceEvenlyMove,
} from "./bpmnResize";
import {
  getElementLink,
  setElementLink,
  type BpmnElementLike,
  type BpmnModdleElementLike,
  type BpmnModdleLike,
  type LinkModelingLike,
} from "./bpmnLinks";

export const BPMN_GRID_SPACING = 10;

export interface BpmnSelectionLike {
  get(): BpmnElementLike[];
  select?(elements: BpmnElementLike[]): void;
}

export interface BpmnCommandStackLike {
  canUndo(): boolean;
  canRedo(): boolean;
  execute(command: string, context: Record<string, unknown>): void;
}

export interface BpmnEditorActionsLike {
  trigger(action: string, opts?: Record<string, unknown>): unknown;
}

export interface BpmnRulesLike {
  allowed(action: string, context?: Record<string, unknown>): unknown;
}

export interface BpmnCanvasLike {
  zoom(level?: string | number): unknown;
  viewbox(box?: { x: number; y: number; width: number; height: number }): {
    x: number;
    y: number;
    width: number;
    height: number;
    scale?: number;
  };
  getRootElement?(): BpmnElementLike;
  focus?(): void;
}

export interface BpmnGridSnappingLike {
  isActive(): boolean;
  toggleActive(): void;
}

export interface BpmnElementRegistryLike {
  get(id: string): BpmnElementLike | undefined;
  getAll?(): BpmnElementLike[];
  filter?(fn: (element: BpmnElementLike) => boolean): BpmnElementLike[];
  getGraphics?(element: BpmnElementLike): unknown;
}

export interface BpmnOverlaysLike {
  add(
    element: BpmnElementLike,
    type: string,
    attrs: {
      position: {
        top?: number;
        right?: number;
        bottom?: number;
        left?: number;
      };
      html: HTMLElement;
    },
  ): string;
  remove(id: string): void;
}

export interface BpmnModelingLike extends LinkModelingLike {
  moveElements(
    shapes: BpmnElementLike[],
    delta: { x: number; y: number },
    target?: BpmnElementLike,
  ): void;
  resizeShape(
    shape: BpmnElementLike,
    newBounds: { x: number; y: number; width: number; height: number },
  ): void;
  removeElements?(elements: BpmnElementLike[]): void;
  toggleCollapse?(element: BpmnElementLike): void;
  addLane?(element: BpmnElementLike, location: string): unknown;
  splitLane?(element: BpmnElementLike, count: number): void;
}

export interface BpmnClipboardLike {
  isEmpty?(): boolean;
  get?(): unknown;
}

export interface BpmnPopupMenuLike {
  open(
    target: BpmnElementLike,
    providerId: string,
    position: { x: number; y: number; cursor?: { x: number; y: number } },
    options?: Record<string, unknown>,
  ): void;
  isEmpty(target: BpmnElementLike, providerId: string): boolean;
}

export interface BpmnElementFactoryLike {
  createShape(
    attrs: { type: string } & Record<string, unknown>,
  ): BpmnElementLike;
}

export interface BpmnAutoPlaceLike {
  append(source: BpmnElementLike, shape: BpmnElementLike): unknown;
}

export interface BpmnReplaceServiceLike {
  replaceElement(
    element: BpmnElementLike,
    target: Record<string, unknown>,
  ): unknown;
}

export interface BpmnAppendSpec {
  type: string;
  eventDefinitionType?: string;
  options?: Record<string, unknown>;
}

export const BPMN_COLOR_TOKEN_PRESETS = [
  {
    id: "blue",
    name: "Blue",
    fill: "--bpmn-color-blue-fill",
    stroke: "--bpmn-color-blue-stroke",
  },
  {
    id: "green",
    name: "Green",
    fill: "--bpmn-color-green-fill",
    stroke: "--bpmn-color-green-stroke",
  },
  {
    id: "amber",
    name: "Amber",
    fill: "--bpmn-color-amber-fill",
    stroke: "--bpmn-color-amber-stroke",
  },
  {
    id: "red",
    name: "Red",
    fill: "--bpmn-color-red-fill",
    stroke: "--bpmn-color-red-stroke",
  },
  {
    id: "violet",
    name: "Violet",
    fill: "--bpmn-color-violet-fill",
    stroke: "--bpmn-color-violet-stroke",
  },
  {
    id: "slate",
    name: "Slate",
    fill: "--bpmn-color-slate-fill",
    stroke: "--bpmn-color-slate-stroke",
  },
] as const;

export interface BpmnColorPreset {
  id: string;
  name: string;
  fill: string;
  stroke: string;
}

export type TokenReader = (name: string) => string;

export function readCssToken(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

export function readBpmnColorPresets(
  read: TokenReader = readCssToken,
): BpmnColorPreset[] {
  return [
    { id: "default", name: "Default", fill: "", stroke: "" },
    ...BPMN_COLOR_TOKEN_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      fill: read(preset.fill).trim(),
      stroke: read(preset.stroke).trim(),
    })),
  ];
}

export function bpmnService<T>(
  modeler: BpmnModelerLike | null,
  name: string,
): T | undefined {
  if (!modeler) return undefined;
  try {
    return modeler.get<T>(name) ?? undefined;
  } catch {
    return undefined;
  }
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

function readDiColor(
  di: BpmnModdleElementLike | undefined,
  names: readonly string[],
): string {
  for (const name of names) {
    const value = readProp(di, name);
    if (typeof value === "string" && value) return value.toLowerCase();
  }
  return "";
}

export function readElementColors(element: BpmnElementLike): {
  fill: string;
  stroke: string;
} {
  const di = element.di;
  return {
    fill: readDiColor(di, [
      "background-color",
      "color:background-color",
      "bioc:fill",
      "fill",
    ]),
    stroke: readDiColor(di, [
      "border-color",
      "color:border-color",
      "bioc:stroke",
      "stroke",
    ]),
  };
}

function isConnectionLike(element: BpmnElementLike): boolean {
  return !!element.waypoints || isLabelElement(element);
}

export function matchColorPreset(
  elements: BpmnElementLike[],
  presets: BpmnColorPreset[],
): string | null {
  if (elements.length === 0) return null;
  let stroke: string | undefined;
  let fill: string | undefined;
  let hasShape = false;
  for (const element of elements) {
    const colors = readElementColors(element);
    if (stroke === undefined) stroke = colors.stroke;
    else if (stroke !== colors.stroke) return null;
    if (!isConnectionLike(element)) {
      if (!hasShape) {
        fill = colors.fill;
        hasShape = true;
      } else if (fill !== colors.fill) {
        return null;
      }
    }
  }
  if (stroke === undefined) return null;
  if (!hasShape) {
    return presets.find((preset) => preset.stroke === stroke)?.id ?? null;
  }
  return (
    presets.find(
      (preset) => preset.fill === (fill ?? "") && preset.stroke === stroke,
    )?.id ?? null
  );
}

const SPACING_EXCLUDED = [
  "bpmn:Association",
  "bpmn:BoundaryEvent",
  "bpmn:DataInputAssociation",
  "bpmn:DataOutputAssociation",
  "bpmn:Lane",
  "bpmn:MessageFlow",
  "bpmn:SequenceFlow",
  "bpmn:TextAnnotation",
] as const;

export function eligibleSpacingElements(
  elements: BpmnElementLike[],
): BpmnElementLike[] {
  const shapes = elements.filter(
    (element) =>
      isShapeElement(element) &&
      !SPACING_EXCLUDED.some((type) => isBpmnType(element, type)),
  );
  return shapes.filter(
    (element) =>
      !element.parent ||
      !shapes.some(
        (other) => other !== element && other.id === element.parent?.id,
      ),
  );
}

export function computeEqualSpacing(
  elements: BpmnElementLike[],
  orientation: "horizontal" | "vertical",
  snap: boolean,
): SpaceEvenlyMove[] {
  const eligible = eligibleSpacingElements(elements);
  if (eligible.length < 3) return [];
  const horizontal = orientation === "horizontal";
  const axis = horizontal ? "x" : "y";
  const size = horizontal ? "width" : "height";
  const sorted = [...eligible].sort((a, b) => {
    const ca = (a[axis] ?? 0) + (a[size] ?? 0) / 2;
    const cb = (b[axis] ?? 0) + (b[size] ?? 0) / 2;
    return ca - cb || a.id.localeCompare(b.id);
  });
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const middle = sorted.slice(1, -1);
  const spanStart = (first[axis] ?? 0) + (first[size] ?? 0);
  const spanEnd = last[axis] ?? 0;
  const middleSize = middle.reduce((sum, el) => sum + (el[size] ?? 0), 0);
  const gap = (spanEnd - spanStart - middleSize) / (sorted.length - 1);
  let cursor = spanStart + gap;
  const moves: SpaceEvenlyMove[] = [];
  for (const element of middle) {
    const current = element[axis] ?? 0;
    const next = snap
      ? Math.round(cursor / BPMN_GRID_SPACING) * BPMN_GRID_SPACING
      : cursor;
    const delta = next - current;
    if (Math.abs(delta) > 0.001) {
      moves.push({
        shape: element,
        delta: horizontal ? { x: delta, y: 0 } : { x: 0, y: delta },
      });
    }
    cursor += (element[size] ?? 0) + gap;
  }
  return moves;
}

export interface BpmnLinkInfo {
  element: BpmnElementLike;
  href: string;
}

export interface BpmnToolbarState {
  ready: boolean;
  selection: BpmnElementLike[];
  canAlign: boolean;
  canDistribute: boolean;
  canSpaceEvenly: boolean;
  canMoveToOrigin: boolean;
  canColor: boolean;
  currentColorId: string | null;
  canSize: boolean;
  sizeElement: BpmnElementLike | null;
  sizeConstraints: ResizeConstraints | null;
  canLink: boolean;
  linkElement: BpmnElementLike | null;
  linkHref: string;
  links: BpmnLinkInfo[];
  canUndo: boolean;
  canRedo: boolean;
  zoomPercent: number;
  gridActive: boolean;
}

export const EMPTY_TOOLBAR_STATE: BpmnToolbarState = {
  ready: false,
  selection: [],
  canAlign: false,
  canDistribute: false,
  canSpaceEvenly: false,
  canMoveToOrigin: false,
  canColor: false,
  currentColorId: null,
  canSize: false,
  sizeElement: null,
  sizeConstraints: null,
  canLink: false,
  linkElement: null,
  linkHref: "",
  links: [],
  canUndo: false,
  canRedo: false,
  zoomPercent: 100,
  gridActive: true,
};

function allElements(
  registry: BpmnElementRegistryLike | undefined,
): BpmnElementLike[] {
  if (!registry) return [];
  if (registry.getAll) return registry.getAll();
  return registry.filter ? registry.filter(() => true) : [];
}

function allowsElements(
  rules: BpmnRulesLike | undefined,
  action: string,
  elements: BpmnElementLike[],
  fallback: () => boolean,
): boolean {
  if (!rules) return fallback();
  const allowed = rules.allowed(action, { elements });
  if (Array.isArray(allowed)) return allowed.length >= 2;
  if (typeof allowed === "boolean") return allowed;
  return fallback();
}

export function readToolbarState(
  modeler: BpmnModelerLike | null,
  presets: BpmnColorPreset[] = [],
): BpmnToolbarState {
  if (!modeler) return EMPTY_TOOLBAR_STATE;
  const selection =
    bpmnService<BpmnSelectionLike>(modeler, "selection")?.get() ?? [];
  const rules = bpmnService<BpmnRulesLike>(modeler, "rules");
  const commandStack = bpmnService<BpmnCommandStackLike>(
    modeler,
    "commandStack",
  );
  const canvas = bpmnService<BpmnCanvasLike>(modeler, "canvas");
  const gridSnapping = bpmnService<BpmnGridSnappingLike>(
    modeler,
    "gridSnapping",
  );
  const registry = bpmnService<BpmnElementRegistryLike>(
    modeler,
    "elementRegistry",
  );

  const alignElements = selection.filter(
    (element) => !isBpmnType(element, "bpmn:Lane"),
  );
  const canAlign = allowsElements(
    rules,
    "elements.align",
    alignElements,
    () =>
      alignElements.filter(
        (element) =>
          !element.waypoints && !element.host && !element.labelTarget,
      ).length >= 2,
  );
  const canDistribute = allowsElements(
    rules,
    "elements.distribute",
    selection,
    () => eligibleSpacingElements(selection).length >= 3,
  );
  const canSpaceEvenly = eligibleSpacingElements(selection).length >= 3;

  const root = canvas?.getRootElement?.();
  const all = allElements(registry);
  const movable = all.filter(
    (element) =>
      element !== root &&
      !isLabelElement(element) &&
      (root ? element.parent === root : true),
  );
  const canMoveToOrigin = movable.length > 0;

  const single = selection.length === 1 ? selection[0] : null;
  const canSize = !!single && isResizableShape(single);
  const canLink =
    !!single && !isLabelElement(single) && !!single.businessObject;
  const links = all
    .filter((element) => !isLabelElement(element))
    .map((element) => ({ element, href: getElementLink(element) }))
    .filter((entry) => entry.href.length > 0);

  const viewbox = canvas?.viewbox?.();
  const scale = typeof viewbox?.scale === "number" ? viewbox.scale : 1;
  return {
    ...EMPTY_TOOLBAR_STATE,
    ready: true,
    selection,
    canAlign,
    canDistribute,
    canSpaceEvenly,
    canMoveToOrigin,
    canColor: selection.length > 0,
    currentColorId: matchColorPreset(selection, presets),
    canSize,
    sizeElement: canSize ? single : null,
    sizeConstraints: canSize ? resizeConstraintsFor(single) : null,
    canLink,
    linkElement: canLink ? single : null,
    linkHref: canLink ? getElementLink(single) : "",
    links,
    canUndo: commandStack?.canUndo() ?? false,
    canRedo: commandStack?.canRedo() ?? false,
    zoomPercent: Math.round(scale * 100),
    gridActive: gridSnapping?.isActive() ?? true,
  };
}

function editorActions(
  modeler: BpmnModelerLike,
): BpmnEditorActionsLike | undefined {
  return bpmnService<BpmnEditorActionsLike>(modeler, "editorActions");
}

export function actionAlign(
  modeler: BpmnModelerLike,
  type: "left" | "center" | "right" | "top" | "middle" | "bottom",
): void {
  editorActions(modeler)?.trigger("alignElements", { type });
}

export function actionDistribute(
  modeler: BpmnModelerLike,
  type: "horizontal" | "vertical",
): void {
  editorActions(modeler)?.trigger("distributeElements", { type });
}

export function actionMoveToOrigin(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("moveToOrigin");
}

export function actionColor(
  modeler: BpmnModelerLike,
  preset: BpmnColorPreset,
): void {
  editorActions(modeler)?.trigger("setColor", {
    fill: preset.fill || undefined,
    stroke: preset.stroke || undefined,
  });
}

export function actionSpaceEvenly(
  modeler: BpmnModelerLike,
  orientation: "horizontal" | "vertical",
  snap: boolean,
): number {
  const selection =
    bpmnService<BpmnSelectionLike>(modeler, "selection")?.get() ?? [];
  const moves = computeEqualSpacing(selection, orientation, snap);
  if (moves.length === 0) return 0;
  bpmnService<BpmnCommandStackLike>(modeler, "commandStack")?.execute(
    FLOW_SPACE_EVENLY_COMMAND,
    { moves },
  );
  return moves.length;
}

export function actionResize(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  width: number,
  height: number,
): void {
  const constraints = resizeConstraintsFor(element);
  let nextWidth = Math.max(width, constraints.minWidth);
  let nextHeight = Math.max(height, constraints.minHeight);
  if (constraints.square) {
    const side = Math.max(nextWidth, nextHeight);
    nextWidth = side;
    nextHeight = side;
  }
  const bounds = constrainBounds(
    element,
    {
      x: element.x ?? 0,
      y: element.y ?? 0,
      width: nextWidth,
      height: nextHeight,
    },
    "",
    constraints,
  );
  bpmnService<BpmnModelingLike>(modeler, "modeling")?.resizeShape(
    element,
    bounds,
  );
}

export function actionLink(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  href: string,
): void {
  const modeling = bpmnService<BpmnModelingLike>(modeler, "modeling");
  const moddle = bpmnService<BpmnModdleLike>(modeler, "moddle");
  if (!modeling || !moddle) return;
  setElementLink(modeling, moddle, element, href);
}

export function actionUndo(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("undo");
}

export function actionRedo(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("redo");
}

export function actionZoomStep(
  modeler: BpmnModelerLike,
  direction: 1 | -1,
): void {
  editorActions(modeler)?.trigger("stepZoom", { value: direction });
}

export function actionZoomReset(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("zoom", { value: 1 });
}

export function actionFit(modeler: BpmnModelerLike): void {
  bpmnService<BpmnCanvasLike>(modeler, "canvas")?.zoom("fit-viewport");
}

export function actionToggleGrid(modeler: BpmnModelerLike): void {
  bpmnService<BpmnGridSnappingLike>(modeler, "gridSnapping")?.toggleActive();
}

export function actionSearch(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("find");
}

export function actionClipboard(
  modeler: BpmnModelerLike,
  action: "cut" | "copy" | "paste" | "duplicate",
): void {
  editorActions(modeler)?.trigger(action);
}

export function actionDirectEdit(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("directEditing");
}

export function actionSelectAll(modeler: BpmnModelerLike): void {
  editorActions(modeler)?.trigger("selectElements");
}

export function canPasteFromClipboard(modeler: BpmnModelerLike): boolean {
  const clipboard = bpmnService<BpmnClipboardLike>(modeler, "clipboard");
  if (!clipboard) return false;
  if (typeof clipboard.isEmpty === "function") return !clipboard.isEmpty();
  return !!clipboard.get?.();
}

/** Elements bpmn-js rules allow deleting; a subset for mixed selections. */
export function deletableElements(
  modeler: BpmnModelerLike,
  elements: BpmnElementLike[],
): BpmnElementLike[] {
  if (elements.length === 0) return [];
  const rules = bpmnService<BpmnRulesLike>(modeler, "rules");
  if (!rules) return elements;
  const allowed = rules.allowed("elements.delete", { elements });
  if (allowed === false) return [];
  if (Array.isArray(allowed)) return allowed as BpmnElementLike[];
  return elements;
}

export function actionDelete(
  modeler: BpmnModelerLike,
  elements: BpmnElementLike[],
): boolean {
  const removable = deletableElements(modeler, elements);
  if (removable.length === 0) return false;
  const modeling = bpmnService<BpmnModelingLike>(modeler, "modeling");
  if (!modeling?.removeElements) return false;
  modeling.removeElements(removable.slice());
  return true;
}

/** Collapse/expand sub-processes with bpmn-js; pools replace their DI. */
export function actionCollapse(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
): boolean {
  if (isBpmnType(element, "bpmn:Participant")) {
    const replace = bpmnService<BpmnReplaceServiceLike>(modeler, "bpmnReplace");
    if (!replace) return false;
    replace.replaceElement(element, {
      type: "bpmn:Participant",
      isExpanded: !isExpandedBpmnElement(element),
    });
    return true;
  }
  const modeling = bpmnService<BpmnModelingLike>(modeler, "modeling");
  if (!modeling?.toggleCollapse) return false;
  modeling.toggleCollapse(element);
  return true;
}

export function actionAddLane(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  location: "top" | "bottom",
): boolean {
  const modeling = bpmnService<BpmnModelingLike>(modeler, "modeling");
  if (!modeling?.addLane) return false;
  modeling.addLane(element, location);
  return true;
}

export function actionSplitLane(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  count: number,
): boolean {
  const modeling = bpmnService<BpmnModelingLike>(modeler, "modeling");
  if (!modeling?.splitLane) return false;
  modeling.splitLane(element, count);
  return true;
}

export function actionAppend(
  modeler: BpmnModelerLike,
  source: BpmnElementLike,
  spec: BpmnAppendSpec,
): boolean {
  const factory = bpmnService<BpmnElementFactoryLike>(
    modeler,
    "elementFactory",
  );
  const autoPlace = bpmnService<BpmnAutoPlaceLike>(modeler, "autoPlace");
  if (!factory || !autoPlace) return false;
  const attrs: { type: string } & Record<string, unknown> = { type: spec.type };
  if (spec.eventDefinitionType) {
    attrs.eventDefinitionType = spec.eventDefinitionType;
  }
  Object.assign(attrs, spec.options ?? {});
  const shape = factory.createShape(attrs);
  autoPlace.append(source, shape);
  return true;
}

export function canChangeType(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
): boolean {
  const popupMenu = bpmnService<BpmnPopupMenuLike>(modeler, "popupMenu");
  if (!popupMenu) return false;
  try {
    return !popupMenu.isEmpty(element, "bpmn-replace");
  } catch {
    return false;
  }
}

export function actionOpenReplacePopup(
  modeler: BpmnModelerLike,
  element: BpmnElementLike,
  point: { x: number; y: number },
): boolean {
  const popupMenu = bpmnService<BpmnPopupMenuLike>(modeler, "popupMenu");
  if (!popupMenu || !canChangeType(modeler, element)) return false;
  popupMenu.open(
    element,
    "bpmn-replace",
    { x: point.x, y: point.y, cursor: { x: point.x, y: point.y } },
    {
      title: "Change element",
      width: 300,
      search: true,
    },
  );
  return true;
}
