/**
 * flowStatusModel.ts — pure state → presentation model for the three Flow
 * status bar items (spec 125, review 6.6, P-14 to P-16).
 *
 * No VS Code API here: colours are theme-colour ids, tooltips are Markdown
 * text with `command:` links. `flowStatusBar.ts` turns them into
 * `ThemeColor`/`MarkdownString`. Warning and error states always use a
 * background colour, never a text colour (P-15).
 */

import { SHOW_LOG_COMMAND } from "../core/successFlash";
import { PRODUCT } from "../shared/productIdentity";
import type {
  FlowStatusItemId,
  StatusBackground,
  StatusCommand,
  StatusItemPresentation,
} from "../shared/flowStatusbar";
import type {
  FlowStatusState,
  GraphStatus,
  PipelineStatus,
  UpdatesStatus,
  WritingStatus,
} from "../services/flowStatusState";

export type {
  FlowStatusItemId,
  StatusBackground,
  StatusCommand,
  StatusItemPresentation,
} from "../shared/flowStatusbar";

export interface FlowStatusItemSpec {
  id: FlowStatusItemId;
  /** Shown in the status bar context menu, where users hide items. */
  name: string;
  /** Left-aligned; a higher priority sits further left. */
  priority: number;
}

/** Fixed order, left to right. */
export const FLOW_STATUS_ITEMS: readonly FlowStatusItemSpec[] = [
  {
    id: "flow.status.graph",
    name: `${PRODUCT.shortName}: Graph`,
    priority: 104,
  },
  {
    id: "flow.status.writing",
    name: `${PRODUCT.shortName}: Writing`,
    priority: 103,
  },
  {
    id: "flow.status.updates",
    name: `${PRODUCT.shortName}: Updates`,
    priority: 101,
  },
];

/** Commands the items and their tooltips run. */
export const STATUS_COMMANDS = {
  showLinkIssues: "flow.linkHealth.showIssues",
  openHome: "flow.home.open",
  openGraph: "flow.knowledgeGraph.openGraph",
  rebuildIndex: "flow.knowledgeGraph.rebuildIndex",
  quickScan: "flow.knowledgeGraph.quickScan",
  searchDocuments: "flow.knowledgeGraph.search",
  openSettings: "flow.openSettingsPanel",
  /** Internal; registered by flowStatusBar.ts. */
  showLog: SHOW_LOG_COMMAND,
  showDetailedStats: "flow.showDetailedStats",
  toggleSpellCheck: "flow.spellCheck.toggle",
  openUserDictionary: "flow.openUserDictionary",
  addSkill: "flow.agentMarkdown.addSkill",
  openSkillsLibrary: "flow.skills.openLibrary",
  showProblems: "workbench.actions.view.problems",
  installUpdate: "flow.update.install",
  openReleasePage: "flow.update.openReleasePage",
  reloadWindow: "workbench.action.reloadWindow",
  /** Internal; registered by loggingStatusBar.ts (shows the log, clears the badge). */
  openLogAndClear: "flow.logging.statusBarClick",
} as const;

const HIDDEN: StatusItemPresentation = {
  visible: false,
  text: "",
  tooltip: "",
};

/** `[label](command:id?args)` — a command link for a trusted MarkdownString. */
export function commandLink(
  label: string,
  command: string,
  args?: unknown[],
): string {
  const query = args ? `?${encodeURIComponent(JSON.stringify(args))}` : "";
  return `[${label}](command:${command}${query})`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function actions(links: string[]): string {
  return links.join(" · ");
}

function tooltip(lines: string[], links: string[]): string {
  return [...lines.filter((l) => l.length > 0), actions(links)].join("\n\n");
}

// ── Graph ────────────────────────────────────────────────────────────────

function pipelineStatusLine(pipeline: PipelineStatus): string {
  const label =
    pipeline.phase === "planning"
      ? "Checking links"
      : pipeline.phase === "applying"
        ? "Fixing links"
        : "Re-indexing links";
  return `${label} ${pipeline.done}/${pipeline.total}`;
}

export interface FlowStatusModelOptions {
  /** Flow Home feature flag; false hides Home links and opens the graph instead. */
  homeEnabled?: boolean;
}

export function computeGraphItem(
  graph: GraphStatus,
  options: FlowStatusModelOptions = {},
): StatusItemPresentation {
  const homeEnabled = options.homeEnabled ?? true;
  const hasLinkProblems = graph.brokenLinks > 0 || graph.ambiguousLinks > 0;
  if (graph.phase === "disabled" && !hasLinkProblems) return HIDDEN;

  const linkLine = hasLinkProblems
    ? [
        graph.brokenLinks > 0 ? plural(graph.brokenLinks, "broken link") : "",
        graph.ambiguousLinks > 0
          ? `${plural(graph.ambiguousLinks, "ambiguous wikilink")} matching several notes`
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "No broken links";

  let statusLine: string;
  switch (graph.phase) {
    case "idle":
      statusLine = "Index starting…";
      break;
    case "indexing":
      statusLine = `Indexing ${graph.indexDone.toLocaleString("en-US")} of ${graph.indexTotal.toLocaleString("en-US")} files…`;
      break;
    case "ready":
      statusLine = `${plural(graph.docCount, "note")} indexed`;
      break;
    case "error":
      statusLine = `Indexing failed${graph.errorMessage ? `: ${graph.errorMessage}` : ""}`;
      break;
    case "disabled":
      statusLine = "Knowledge graph index is off";
      break;
  }
  const building =
    graph.building === true &&
    graph.phase !== "error" &&
    graph.phase !== "disabled";
  if (building) statusLine = "Building index…";

  const links: string[] = [];
  if (hasLinkProblems) {
    links.push(
      commandLink("Show link problems", STATUS_COMMANDS.showLinkIssues),
    );
  }
  if (graph.phase !== "disabled") {
    links.push(
      commandLink("Open graph", STATUS_COMMANDS.openGraph),
      commandLink("Quick scan", STATUS_COMMANDS.quickScan),
      commandLink("Rebuild index", STATUS_COMMANDS.rebuildIndex),
      commandLink("Search", STATUS_COMMANDS.searchDocuments),
    );
  }
  if (graph.phase === "error") {
    links.push(commandLink("Open log", STATUS_COMMANDS.showLog));
  }
  links.push(
    commandLink("Settings", STATUS_COMMANDS.openSettings, [
      { page: "indexer" },
    ]),
  );

  // The broken-link count stays readable in every state (indexing, error).
  const brokenSuffix =
    graph.brokenLinks > 0
      ? ` · $(warning) ${plural(graph.brokenLinks, "broken link")}`
      : "";
  const clickCommand: StatusCommand = hasLinkProblems
    ? { command: STATUS_COMMANDS.showLinkIssues }
    : homeEnabled
      ? { command: STATUS_COMMANDS.openHome, arguments: ["workspace"] }
      : { command: STATUS_COMMANDS.openGraph };

  const tip = tooltip(
    [
      "**Graph**",
      statusLine,
      graph.pipeline
        ? `Link integrity: ${pipelineStatusLine(graph.pipeline)}`
        : "",
      linkLine,
    ],
    links,
  );

  if (graph.phase === "error") {
    return {
      visible: true,
      text: `$(error) Graph${brokenSuffix}`,
      tooltip: tip,
      command: hasLinkProblems
        ? clickCommand
        : { command: STATUS_COMMANDS.showLog },
      background: "statusBarItem.errorBackground",
    };
  }
  if (graph.pipeline) {
    return {
      visible: true,
      text: `$(loading~spin) ${pipelineStatusLine(graph.pipeline)}${brokenSuffix}`,
      tooltip: tip,
      command: clickCommand,
    };
  }
  if (building) {
    return {
      visible: true,
      text: `$(loading~spin) Graph${brokenSuffix}`,
      tooltip: tip,
      command: clickCommand,
    };
  }
  if (graph.phase === "idle" || graph.phase === "indexing") {
    const progress =
      graph.phase === "indexing" && graph.indexTotal > 0
        ? ` ${graph.indexDone}/${graph.indexTotal}`
        : "";
    return {
      visible: true,
      text: `$(loading~spin) Graph${progress}${brokenSuffix}`,
      tooltip: tip,
      command: clickCommand,
    };
  }
  if (graph.brokenLinks > 0) {
    return {
      visible: true,
      text: `$(warning) ${plural(graph.brokenLinks, "broken link")}`,
      tooltip: tip,
      command: clickCommand,
    };
  }
  return {
    visible: true,
    text: "$(type-hierarchy) Graph",
    tooltip: tip,
    command: clickCommand,
  };
}

// ── Writing ──────────────────────────────────────────────────────────────

/** "Add Markdown skill" / "Update Presentation skill" for the recommended skill (spec 159). */
export function skillActionLabel(writing: WritingStatus): string | undefined {
  if (writing.skill === "missing") return `Add ${writing.skillLabel}`;
  if (writing.skill === "outdated") return `Update ${writing.skillLabel}`;
  return undefined;
}

export function computeWritingItem(
  writing: WritingStatus,
  options: FlowStatusModelOptions = {},
): StatusItemPresentation {
  const homeEnabled = options.homeEnabled ?? true;
  const note = writing.note;
  if (!note) return HIDDEN;

  const words =
    note.selectedWords !== undefined
      ? `${plural(note.selectedWords, "word")} selected`
      : plural(note.words, "word");
  const parts = [`$(pencil) ${words}`];
  if (writing.markdownValidationEnabled && writing.markdownProblems > 0) {
    parts.push(`$(warning) ${writing.markdownProblems}`);
  }
  if (!writing.spellCheckEnabled) parts.push("$(circle-slash) Spelling");
  const skillAction = skillActionLabel(writing);
  if (skillAction) parts.push("$(sparkle)");

  const lines = [
    `**Writing** · ${note.fileName}`,
    `${plural(note.words, "word")} · ${plural(note.characters, "character")} · ~${note.readingTime} min read`,
    writing.spellCheckEnabled
      ? `Spell check: on (${writing.spellCheckLanguage}) · ${plural(writing.userDictionaryCount, "dictionary word")}`
      : "Spell check: off",
    writing.markdownValidationEnabled
      ? `Markdown syntax: ${writing.markdownProblems > 0 ? plural(writing.markdownProblems, "problem") : "no problems"}`
      : "Markdown syntax checks: off",
    skillAction ? `Agent skill: ${writing.skill}` : "",
  ];

  const links = [
    commandLink("Detailed stats", STATUS_COMMANDS.showDetailedStats),
    commandLink(
      writing.spellCheckEnabled
        ? "Turn spell check off"
        : "Turn spell check on",
      STATUS_COMMANDS.toggleSpellCheck,
    ),
    commandLink("Open user dictionary", STATUS_COMMANDS.openUserDictionary),
  ];
  if (writing.markdownValidationEnabled && writing.markdownProblems > 0) {
    links.push(commandLink("Show problems", STATUS_COMMANDS.showProblems));
  }
  if (skillAction)
    links.push(
      commandLink(skillAction, STATUS_COMMANDS.addSkill, [writing.skillName]),
    );
  if (homeEnabled) {
    links.push(
      commandLink("Open Flow Home", STATUS_COMMANDS.openHome, ["note"]),
    );
  }

  return {
    visible: true,
    text: parts.join(" "),
    tooltip: tooltip(lines, links),
    command: { command: STATUS_COMMANDS.showDetailedStats },
  };
}

// ── Updates ──────────────────────────────────────────────────────────────

function logPart(updates: UpdatesStatus):
  | {
      icon: string;
      line: string;
      background?: StatusBackground;
    }
  | undefined {
  switch (updates.logSeverity) {
    case "none":
      return undefined;
    case "warn":
      return {
        icon: "$(warning)",
        line: `${PRODUCT.shortName} logged a warning.`,
        background: "statusBarItem.warningBackground",
      };
    case "error":
      return {
        icon: "$(error)",
        line: `${PRODUCT.shortName} logged an error.`,
        background: "statusBarItem.errorBackground",
      };
  }
}

export function computeUpdatesItem(
  updates: UpdatesStatus,
): StatusItemPresentation {
  const log = logPart(updates);
  const logLink = commandLink(
    `Open ${PRODUCT.outputChannel} log`,
    STATUS_COMMANDS.openLogAndClear,
  );
  const { checker, installer } = updates;

  let update:
    | {
        text: string;
        line: string;
        command?: StatusCommand;
        links: string[];
        background?: StatusBackground;
      }
    | undefined;
  if (installer.state === "installing") {
    update = {
      text: "$(sync~spin) Installing update…",
      line: `Installing the latest ${PRODUCT.name} release…`,
      links: [],
    };
  } else if (installer.state === "installed") {
    const notes = installer.releaseUrl
      ? [`[Release notes](${installer.releaseUrl})`]
      : [];
    update = {
      text: `$(check) ${PRODUCT.shortName} ${installer.version} installed — reload`,
      line: `**${PRODUCT.shortName} ${installer.version} installed.** Reload to finish updating.`,
      command: { command: STATUS_COMMANDS.reloadWindow },
      links: [commandLink("Reload", STATUS_COMMANDS.reloadWindow), ...notes],
      background: "statusBarItem.remoteBackground",
    };
  } else if (checker.state === "available") {
    // Installer idle (about to install) or failed: clicking re-runs the install.
    update = {
      text: `$(cloud-download) Update ${checker.version}`,
      line: `**${PRODUCT.shortName} ${checker.version} available.**${installer.state === "error" ? ` Automatic install failed: ${installer.message}` : ""}`,
      command: { command: STATUS_COMMANDS.installUpdate },
      links: [
        commandLink("Install update", STATUS_COMMANDS.installUpdate),
        commandLink("Release page", STATUS_COMMANDS.openReleasePage),
      ],
      background: "statusBarItem.warningBackground",
    };
  }

  if (!update) {
    if (!log) return HIDDEN;
    return {
      visible: true,
      text: `${log.icon} ${PRODUCT.shortName}`,
      tooltip: tooltip(["**Updates and log**", log.line], [logLink]),
      command: { command: STATUS_COMMANDS.openLogAndClear },
      background: log.background,
    };
  }

  // An update is shown; a logged error outranks the update's own colour.
  const u = update;
  const background =
    log?.background === "statusBarItem.errorBackground"
      ? log.background
      : (u.background ?? log?.background);
  return {
    visible: true,
    text: log ? `${u.text} ${log.icon}` : u.text,
    tooltip: tooltip(
      ["**Updates and log**", u.line, log?.line ?? ""],
      log ? [...u.links, logLink] : u.links,
    ),
    command:
      u.command ??
      (log ? { command: STATUS_COMMANDS.openLogAndClear } : undefined),
    background,
  };
}

/** Presentation of every item, in the fixed order of FLOW_STATUS_ITEMS. */
export function computeFlowStatusItems(
  state: FlowStatusState,
  options: FlowStatusModelOptions = {},
): Record<FlowStatusItemId, StatusItemPresentation> {
  return {
    "flow.status.graph": computeGraphItem(state.graph, options),
    "flow.status.writing": computeWritingItem(state.writing, options),
    "flow.status.updates": computeUpdatesItem(state.updates),
  };
}
