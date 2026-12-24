/** BPMN adapter names for the engine-generic modeler sync (spec 196). */
import type {
  ModelerElementLike,
  ModelerLike,
  ModelerViewbox,
} from "../core/modelerPanelSync";
import {
  createChangeReporter,
  importInPlace,
  importInitial,
  modelerErrorText,
} from "../core/modelerPanelSync";

export type BpmnViewbox = ModelerViewbox;
export type BpmnElementLike = ModelerElementLike;
export type BpmnModelerLike = ModelerLike;
export const bpmnErrorText = modelerErrorText;
export { createChangeReporter, importInPlace, importInitial };
export type { ChangeReporter } from "../core/modelerPanelSync";
