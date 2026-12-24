import type { FeatureActivator } from "../../core/featureActivator";
import { registerFlowHome } from "../home/flowHome";
import { registerSkillsHomeCommands } from "../skillsHomeCommands";
import { registerSkillsLibrary } from "../skillsLibraryPanel";

/**
 * Flow sidebar (spec 125 WP-A1): the Graph, Integrations, Plugins and Get
 * started views and their commands, plus the Skills Library panel the Get
 * started and Writing views open (spec 157). Runs after the knowledge graph
 * and plugin activators so the views read initialised state on first render.
 */
export const flowHomeActivator: FeatureActivator = {
  id: "flow-home",
  activate: ({ extensionContext }) => {
    registerFlowHome(extensionContext);
    registerSkillsLibrary(extensionContext);
    registerSkillsHomeCommands(extensionContext);
  },
};
