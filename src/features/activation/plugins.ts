import type { FeatureActivator } from "../../core/featureActivator";
import { activatePlugins } from "../plugins/index";

export const pluginsActivator: FeatureActivator = {
  id: "plugins",
  activate: ({ extensionContext }) => {
    // Plugin system (spec 110): discovers bundled + external plugins and
    // registers their Explorer/Command-Palette commands. Deliberately does
    // not touch any editor/webview surface — see FR-005.
    activatePlugins(extensionContext);
  },
};
