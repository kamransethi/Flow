/**
 * RUN_HOST_COMMAND (spec 127 L4, ADR 0017): the webview asks the host to run
 * a VS Code command. Only ids on this allow-list run; the host logs and
 * ignores anything else (editor/handlers/hostCommandHandler.ts). Add an id
 * here only for a command that is safe to run with no user confirmation and
 * with any of the serialisable args below.
 */

export const HOST_COMMAND_ALLOW_LIST = [
  /** "Show all broken links": focuses the Link health view. */
  "flow.fixBrokenLinks",
  "flow.linkHealth.rescan",
  "flow.openSettingsPanel",
  /** "Edit ignore list": opens VS Code Settings at one key (a scalar arg). */
  "workbench.action.openSettings",
  "flow.knowledgeGraph.openGraph",
  /** The Flow Activity Bar container. */
  "workbench.view.extension.flow",
  // Flow status bar item clicks/flashes (shared FlowStatusbarSnapshot).
  "flow.linkHealth.showIssues",
  "flow.home.open",
  "flow.knowledgeGraph.rebuildIndex",
  "flow.knowledgeGraph.quickScan",
  "flow.knowledgeGraph.search",
  "flow.flow.showLog",
  "flow.showDetailedStats",
  "flow.spellCheck.toggle",
  "flow.openUserDictionary",
  "flow.agentMarkdown.addSkill",
  "flow.skills.openLibrary",
  "workbench.actions.view.problems",
  "flow.update.install",
  "flow.update.openReleasePage",
  "workbench.action.reloadWindow",
  "flow.logging.statusBarClick",
] as const;

export type HostCommandId = (typeof HOST_COMMAND_ALLOW_LIST)[number];

/** Command arguments are plain JSON scalars: nothing a command could treat as a URI or object. */
export type HostCommandArg = string | number | boolean | null;

export interface RunHostCommandPayload {
  command: HostCommandId;
  args?: HostCommandArg[];
}

export function isAllowedHostCommand(value: unknown): value is HostCommandId {
  return (
    typeof value === "string" &&
    (HOST_COMMAND_ALLOW_LIST as readonly string[]).includes(value)
  );
}

export function isHostCommandArgList(
  value: unknown,
): value is HostCommandArg[] {
  return (
    Array.isArray(value) &&
    value.every(
      (v) =>
        v === null ||
        typeof v === "string" ||
        typeof v === "boolean" ||
        (typeof v === "number" && Number.isFinite(v)),
    )
  );
}
