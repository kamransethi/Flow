/**
 * Pure toolbar state and actions for the Flow Form panel: undo/redo through
 * form-js editor actions and zoom through the shared header controls.
 */
import type { ModelerLike } from "../core/modelerPanelSync";
import { formCommandStack, triggerFormAction } from "./formModeler";

export interface FormToolbarState {
  ready: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export const EMPTY_FORM_TOOLBAR_STATE: FormToolbarState = {
  ready: false,
  canUndo: false,
  canRedo: false,
};

export function readFormToolbarState(
  modeler: ModelerLike | null,
): FormToolbarState {
  if (!modeler) return EMPTY_FORM_TOOLBAR_STATE;
  const stack = formCommandStack(modeler);
  return {
    ready: true,
    canUndo: stack?.canUndo() ?? false,
    canRedo: stack?.canRedo() ?? false,
  };
}

export function actionUndo(modeler: ModelerLike): void {
  triggerFormAction(modeler, "undo");
}

export function actionRedo(modeler: ModelerLike): void {
  triggerFormAction(modeler, "redo");
}

export const FORM_ZOOM_MIN = 50;
export const FORM_ZOOM_MAX = 200;
export const FORM_ZOOM_STEP = 25;

export function clampFormZoom(percent: number): number {
  return Math.min(FORM_ZOOM_MAX, Math.max(FORM_ZOOM_MIN, percent));
}

export function actionZoomStep(percent: number, direction: 1 | -1): number {
  return clampFormZoom(percent + direction * FORM_ZOOM_STEP);
}

export function applyFormZoom(percent: number): number {
  const next = clampFormZoom(percent);
  document.getElementById("form-canvas")?.style.setProperty("zoom", `${next}%`);
  return next;
}
