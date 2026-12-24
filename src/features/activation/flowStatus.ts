import type { FeatureActivator } from "../../core/featureActivator";
import { registerFlowStatusBar } from "../flowStatusBar";

/**
 * The four Flow status bar items (spec 125). Features
 * publish into services/flowStatusState.ts whenever they activate, so this
 * activator's position in FEATURE_ACTIVATORS only decides when items appear.
 */
export const flowStatusActivator: FeatureActivator = {
  id: "flow-status",
  activate: ({ extensionContext }) => {
    registerFlowStatusBar(extensionContext);
  },
};
