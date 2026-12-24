/**
 * homeSetupModel.ts: the "Setup" tab of Flow Home (spec 160): update banner,
 * get-started checklist, plugins and connections. It reuses
 * the Graph, Integrations and Plugins view builders through `toHomeRow`. Pure.
 */

import type {
  HomeRow,
  HomeSetupModel,
} from "../../shared/payloads/homePayloads";
import { ADD_SKILL_COMMAND } from "../../shared/skillCommands";
import type { PluginInstallState } from "../plugins/pythonEnv";
import type { ExternalPlugin } from "../plugins/registry";
import { STATUS_COMMANDS } from "../flowStatusModel";
import type { GraphViewState } from "./graphView";
import {
  buildIntegrationNodes,
  type IntegrationsSnapshot,
} from "./integrationsView";
import { buildPluginNodes } from "./pluginsView";
import {
  registerCommand,
  toHomeAction,
  toHomeRow,
  type ActionRegistry,
} from "./homeRows";

export const OPEN_WALKTHROUGH_COMMAND = "flow.openWalkthrough";

export type SkillState = "current" | "outdated" | "missing" | "n/a";

export interface SetupModelInput {
  hasWorkspace: boolean;
  graph: GraphViewState;
  integrations: IntegrationsSnapshot;
  plugins: readonly ExternalPlugin[];
  readPluginInstallState: (
    plugin: ExternalPlugin,
  ) => PluginInstallState | undefined;
  /** A plugin install started from Home is running. */
  installingPlugins?: boolean;
  skills: { markdown: SkillState; presentation: SkillState };
  getStarted: {
    dismissed: boolean;
    walkthroughOpened: boolean;
  };
  /** Set when a newer version is available. */
  update?: { version: string };
}

function getStarted(
  input: SetupModelInput,
  registry: ActionRegistry,
): HomeSetupModel["getStarted"] {
  const g = input.getStarted;
  const steps: NonNullable<HomeSetupModel["getStarted"]>["steps"] = [
    {
      id: "walkthrough",
      label: "Take the walkthrough",
      done: g.walkthroughOpened,
      ...(g.walkthroughOpened
        ? {}
        : {
            action: toHomeAction(
              registry,
              "start:walkthrough",
              "Open",
              OPEN_WALKTHROUGH_COMMAND,
            ),
          }),
    },
    {
      id: "skills",
      label: "Add the Markdown skill for your agent",
      done: input.skills.markdown === "current",
      ...(input.skills.markdown === "current"
        ? {}
        : {
            action: toHomeAction(
              registry,
              "start:skills",
              "Add",
              ADD_SKILL_COMMAND,
            ),
          }),
    },
  ];
  const done = steps.filter((s) => s.done).length;
  if (g.dismissed || done === steps.length) return undefined;
  return { steps, done };
}

const needsAttention = (row: HomeRow): boolean =>
  row.tone === "warn" ||
  row.tone === "danger" ||
  (row.children?.some(needsAttention) ?? false);

export function buildSetupModel(
  input: SetupModelInput,
  registry: ActionRegistry,
): HomeSetupModel {
  const connections = buildIntegrationNodes(input.integrations).map((n) =>
    toHomeRow(n, registry, "connections"),
  );
  const plugins = buildPluginNodes(
    input.plugins,
    input.readPluginInstallState,
    { installing: input.installingPlugins },
  ).map((n) => toHomeRow(n, registry, "plugins"));
  // Header buttons: the webview finds them by these exact ids.
  const header = (id: string, label: string, command: string): HomeRow => ({
    id,
    label,
    actionId: registry.register(`row:${id}`, { command }),
  });
  if (input.plugins.length > 0) {
    plugins.unshift(
      header(
        "plugins.updateAll",
        "Update all",
        "flow.plugins.installAllPlugins",
      ),
    );
  }
  plugins.unshift(header("plugins.refresh", "Refresh", "flow.plugins.refresh"));
  const model: HomeSetupModel = {
    plugins,
    pluginsEmpty: input.plugins.length === 0,
    connections,
    attention: Boolean(input.update) || connections.some(needsAttention),
  };
  const started = getStarted(input, registry);
  if (started) model.getStarted = started;
  if (input.update) {
    model.update = {
      version: input.update.version,
      installActionId: registerCommand(
        registry,
        "update:install",
        STATUS_COMMANDS.installUpdate,
      ),
      notesActionId: registerCommand(
        registry,
        "update:notes",
        STATUS_COMMANDS.openReleasePage,
      ),
    };
  }
  return model;
}
