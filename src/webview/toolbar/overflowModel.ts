/**
 * Ribbon overflow planner (spec 124). The shared measured-overflow primitive
 * lives in `src/webview/shared/overflow/rankedModel.ts`; this module keeps the
 * ribbon's public import path and behaviour unchanged.
 */
export {
  EMPTY_PLAN,
  HYSTERESIS_PX,
  planToolbar,
  rowWidth,
  samePlan,
} from "../shared/overflow/rankedModel";
export type {
  PlanItem,
  PlanMetrics,
  ToolbarPlan,
} from "../shared/overflow/rankedModel";
