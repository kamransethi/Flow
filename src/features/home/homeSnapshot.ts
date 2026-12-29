/**
 * homeSnapshot.ts: assembles the Flow Home snapshot and its action map from
 * plain sources (spec 160). The one place the three tab models, the footer and
 * the badge meet. Pure: `homeSources.ts` reads the world and fills `HomeSources`.
 */

import type { GraphStatus, LogSeverity } from "../../services/flowStatusState";
import type {
  HomeFooter,
  HomeRow,
  HomeSnapshot,
  HomeTab,
} from "../../shared/payloads/homePayloads";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import type { LinkIssue } from "../../core/graph/linkHealthModel";
import { STATUS_COMMANDS } from "../flowStatusModel";
import { buildNoteModel, type NoteModelInput } from "./homeNoteModel";
import {
  createActionRegistry,
  registerCommand,
  type HomeCommand,
} from "./homeRows";
import { buildShareModel, type ShareModelInput } from "./homeShareModel";
import { buildSkillsModel, type SkillsModelInput } from "./homeSkillsModel";
import { buildSetupModel, type SetupModelInput } from "./homeSetupModel";
import {
  buildWorkspaceModel,
  type WorkspaceModelInput,
} from "./homeWorkspaceModel";

export interface HomeSources {
  tab: HomeTab;
  hasFolder: boolean;
  note: NoteModelInput;
  /** Null without a workspace folder. */
  workspace: Omit<WorkspaceModelInput, "graph"> | null;
  /** Null without a workspace folder. */
  share: ShareModelInput | null;
  setup: SetupModelInput & SkillsModelInput;
  /** Index phase and error, for the footer. */
  graphStatus: Pick<GraphStatus, "phase" | "errorMessage">;
  logSeverity: LogSeverity;
}

/**
 * The sidebar badge: the active note's broken and ambiguous links (not
 * placeholders; pass `[]` for an ignored file) plus its Markdown problems.
 */
export function computeHomeBadge(
  noteIssues: readonly LinkIssue[],
  markdownProblems: number,
): number {
  const links = noteIssues.filter((i) => !isPlaceholderTarget(i.target)).length;
  return links + Math.max(0, markdownProblems);
}

const notes = (n: number) => `${n} note${n === 1 ? "" : "s"}`;

function flatten(rows: HomeRow[]): HomeRow[] {
  return rows.flatMap((r) => [r, ...flatten(r.children ?? [])]);
}

/** Healthy: "Flow ready · N notes" and the connected services. Otherwise the first problem, named. */
export function buildFooter(
  sources: Pick<HomeSources, "graphStatus" | "logSeverity"> & {
    noteCount: number;
  },
  connections: HomeRow[],
): HomeFooter {
  const rows = flatten(connections);
  const bad = (tone: "danger" | "warn") => rows.find((r) => r.tone === tone);
  const describe = (r: HomeRow) =>
    `${r.label}: ${r.description ?? "needs attention"}`;
  const { graphStatus, logSeverity } = sources;
  const danger = bad("danger");
  const warn = bad("warn");

  if (graphStatus.phase === "error") {
    return {
      tone: "danger",
      text: `Index error: ${graphStatus.errorMessage ?? "see the Flow log"}`,
      services: [],
    };
  }
  if (danger) return { tone: "danger", text: describe(danger), services: [] };
  if (logSeverity === "error") {
    return { tone: "danger", text: "Errors in the Flow log", services: [] };
  }
  if (warn) return { tone: "warn", text: describe(warn), services: [] };
  if (logSeverity === "warn") {
    return { tone: "warn", text: "Warnings in the Flow log", services: [] };
  }
  return {
    tone: "ok",
    text:
      graphStatus.phase === "disabled"
        ? "Flow ready · indexing off"
        : `Flow ready · ${notes(sources.noteCount)}`,
    services: connections.filter((r) => r.tone === "ok").map((r) => r.label),
  };
}

export function buildHomeSnapshot(sources: HomeSources): {
  snapshot: HomeSnapshot;
  actions: Map<string, HomeCommand>;
} {
  const registry = createActionRegistry();
  const note = buildNoteModel(sources.note, registry);
  const workspace = sources.workspace
    ? buildWorkspaceModel(
        { ...sources.workspace, graph: sources.setup.graph },
        registry,
      )
    : null;
  const share = buildShareModel(sources.share, registry);
  const skills = buildSkillsModel(sources.setup, registry);
  const setup = buildSetupModel(sources.setup, registry);
  const inNote = sources.note.kind === "note" && !sources.note.ignored;
  const markdown =
    sources.note.kind === "note" ? sources.note.writing.markdownProblems : 0;

  const snapshot: HomeSnapshot = {
    tab: sources.tab,
    hasFolder: sources.hasFolder,
    note,
    workspace,
    share,
    skills,
    setup,
    footer: buildFooter(
      {
        graphStatus: sources.graphStatus,
        logSeverity: sources.logSeverity,
        noteCount: sources.setup.graph.noteCount,
      },
      setup.connections,
    ),
    badges: {
      note: computeHomeBadge(inNote ? sources.note.issues : [], markdown),
      workspace: share ? share.changesCount + share.updatesCount : 0,
      skillsDot: skills.attention,
      setupDot: setup.attention,
    },
    settingsActionId: registerCommand(
      registry,
      "settings",
      STATUS_COMMANDS.openSettings,
    ),
    showLogActionId: registerCommand(
      registry,
      "showLog",
      STATUS_COMMANDS.showLog,
    ),
    searchActionId: registerCommand(
      registry,
      "search",
      STATUS_COMMANDS.searchDocuments,
    ),
  };
  return { snapshot, actions: new Map(registry.entries()) };
}
