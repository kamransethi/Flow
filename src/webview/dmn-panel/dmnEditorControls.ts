/**
 * Pure toolbar state and actions for the Flow DMN panel: undo/redo, view
 * switching, zoom/fit and search through dmn-js services.
 */
import type { ModelerLike } from "../core/modelerPanelSync";
import type { DmnModelerLike } from "./dmnModeler";
import { dmnCommandStack, triggerDmnAction } from "./dmnModeler";
import type { DmnCanvasLike, DmnViewInfo } from "./dmnTypes";

export interface DmnToolbarState {
  ready: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoomPercent: number;
  hasDiagram: boolean;
  views: DmnViewInfo[];
  activeViewId: string | null;
}

export const EMPTY_DMN_TOOLBAR_STATE: DmnToolbarState = {
  ready: false,
  canUndo: false,
  canRedo: false,
  zoomPercent: 100,
  hasDiagram: false,
  views: [],
  activeViewId: null,
};

function canvasOf(modeler: ModelerLike): DmnCanvasLike {
  return modeler.get<DmnCanvasLike>("canvas");
}

export function readDmnToolbarState(
  modeler: DmnModelerLike | null,
): DmnToolbarState {
  if (!modeler) return EMPTY_DMN_TOOLBAR_STATE;
  const stack = dmnCommandStack(modeler);
  const hasDiagram = modeler.hasDiagram();
  const viewbox = hasDiagram ? canvasOf(modeler).viewbox() : undefined;
  const scale = typeof viewbox?.scale === "number" ? viewbox.scale : 1;
  return {
    ready: true,
    canUndo: stack?.canUndo() ?? false,
    canRedo: stack?.canRedo() ?? false,
    zoomPercent: Math.round(scale * 100),
    hasDiagram,
    views: modeler.getViews(),
    activeViewId: modeler.activeView()?.id ?? null,
  };
}

export function dmnViewLabel(view: DmnViewInfo, all: DmnViewInfo[]): string {
  const base =
    view.type === "drd"
      ? "Diagram"
      : view.type === "decisionTable"
        ? "Decision table"
        : view.type === "literalExpression"
          ? "Literal expression"
          : view.type === "boxedExpression"
            ? "Boxed expression"
            : view.name || view.id;
  const sameType = all.filter((entry) => entry.type === view.type).length;
  return view.type !== "drd" && sameType > 1 && view.name
    ? `${base}: ${view.name}`
    : base;
}

export function actionUndo(modeler: ModelerLike): void {
  triggerDmnAction(modeler, "undo");
}

export function actionRedo(modeler: ModelerLike): void {
  triggerDmnAction(modeler, "redo");
}

export function actionSearch(modeler: ModelerLike): void {
  triggerDmnAction(modeler, "find");
}

export function actionZoomStep(modeler: ModelerLike, direction: 1 | -1): void {
  const canvas = canvasOf(modeler);
  const scale = canvas.viewbox().scale ?? 1;
  canvas.zoom(direction > 0 ? scale * 1.25 : scale / 1.25);
}

export function actionZoomReset(modeler: ModelerLike): void {
  canvasOf(modeler).zoom(1);
}

export function actionFit(modeler: ModelerLike): void {
  canvasOf(modeler).zoom("fit-viewport");
}

export function actionOpenView(modeler: DmnModelerLike, viewId: string): void {
  void modeler.openView(viewId);
}
