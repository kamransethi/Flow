/**
 * homeLeftPanelModel.ts: the Flow Home stewardship cockpit left panel
 * (spec 246 one column, spec 267 slice 1). Fixed order: header, share, Inbox
 * (tier 1 only), Pipeline, Docs mini sheet, Continue, This note. Pure; every
 * click is an action id.
 */

import type { GraphStatus } from "../../services/flowStatusState";
import { pathStyleFor } from "../../core/graph/pathStyle";
import {
  HOME_COMPACT_LIMIT,
  type HomeInboxItem,
  type HomeLeftPanel,
  type HomeNoteModel,
  type HomePanelState,
  type HomePipelineModel,
  type HomeShareModel,
  type HomeWorkspaceModel,
} from "../../shared/payloads/homePayloads";
import { OPEN_SKILLS_LIBRARY_COMMAND } from "../../shared/skillCommands";
import { buildPipelineModel, type HomeDocInput } from "./homePipelineModel";
import { registerCommand, type ActionRegistry } from "./homeRows";

export interface HomeCommentInput {
  file: string;
  count: number;
}

export interface LeftPanelInput {
  hasFolder: boolean;
  restricted: boolean;
  graphStatus: Pick<GraphStatus, "phase" | "errorMessage">;
  note: HomeNoteModel;
  workspace: HomeWorkspaceModel | null;
  share: HomeShareModel | null;
  skillsMarketplaceEnabled: boolean;
  settingsActionId: string;
  showLogActionId: string;
  workspacePath?: string;
  docs?: readonly HomeDocInput[];
  comments?: readonly HomeCommentInput[];
}

type LinkProblem = {
  key: string;
  openActionId: string;
  file: string;
  impact: number;
};

function brokenLinkInbox(
  workspace: HomeWorkspaceModel | null,
): HomeInboxItem[] {
  if (!workspace) return [];
  const out: HomeInboxItem[] = [];
  for (const kind of ["broken"] as const) {
    const group = workspace.groups.find((g) => g.kind === kind);
    if (!group) continue;
    const byFile = new Map<
      string,
      { count: number; first: LinkProblem; impact: number }
    >();
    for (const raw of group.items as LinkProblem[]) {
      const prev = byFile.get(raw.file);
      if (prev) {
        prev.count += 1;
        prev.impact = Math.max(prev.impact, raw.impact);
      } else {
        byFile.set(raw.file, {
          count: 1,
          first: raw,
          impact: raw.impact,
        });
      }
    }
    const rows = [...byFile.entries()].sort(
      (a, b) => b[1].impact - a[1].impact || a[0].localeCompare(b[0]),
    );
    for (const [file, row] of rows) {
      out.push({
        id: `link:broken:${file}`,
        kind: "broken-link",
        problem: `${row.count} broken link${row.count === 1 ? "" : "s"} in ${file}`,
        actionLabel: "Open note",
        actionId: row.first.openActionId,
      });
    }
  }
  return out;
}

function commentInbox(
  input: LeftPanelInput,
  registry: ActionRegistry,
): HomeInboxItem[] {
  if (!input.comments?.length) return [];
  const workspacePath = input.workspacePath ?? "";
  return [...input.comments]
    .sort((a, b) => a.file.localeCompare(b.file))
    .map((comment) => ({
      id: `comment:${comment.file}`,
      kind: "comment" as const,
      problem: `${comment.count} unresolved comment${comment.count === 1 ? "" : "s"} in ${comment.file}`,
      actionLabel: "Open note",
      actionId: registerCommand(
        registry,
        `openComment:${comment.file}`,
        "vscode.open",
        pathStyleFor(workspacePath, comment.file).join(
          workspacePath,
          comment.file,
        ),
      ),
    }));
}

function panelState(
  input: LeftPanelInput,
  newNoteActionId: string,
  openFolderActionId: string,
  manageTrustActionId: string,
): HomePanelState | undefined {
  const { note, workspace, graphStatus } = input;
  if (!input.hasFolder) {
    return {
      kind: "noFolder",
      text: "Open a folder to see your notes.",
      actionLabel: "Open folder",
      actionId: openFolderActionId,
    };
  }
  if (input.restricted) {
    return {
      kind: "restricted",
      text: "Restricted mode: workspace links and skills stay limited.",
      actionLabel: "Manage trust",
      actionId: manageTrustActionId,
    };
  }
  if (workspace?.totals && workspace.totals.notes === 0) {
    return {
      kind: "emptyFolder",
      text: "No Markdown notes here yet.",
      actionLabel: "New note",
      actionId: newNoteActionId,
    };
  }
  if (note.kind === "outside") {
    return {
      kind: "outside",
      text: "This note is outside your workspace.",
    };
  }
  if (graphStatus.phase === "error") {
    return {
      kind: "indexError",
      text: "The link index couldn't finish.",
      actionLabel: "Show log",
      actionId: input.showLogActionId,
    };
  }
  if (graphStatus.phase === "indexing") {
    return { kind: "indexing", text: "Indexing your notes…" };
  }
  return undefined;
}

/** Tier-1 badge only: unresolved comment files + broken-link files. */
export function computeHomeBadge(inboxTotal: number): {
  count: number;
  tooltip?: string;
} {
  if (!Number.isFinite(inboxTotal) || inboxTotal <= 0) return { count: 0 };
  return {
    count: inboxTotal,
    tooltip: `${inboxTotal} Inbox item${inboxTotal === 1 ? "" : "s"} ${inboxTotal === 1 ? "needs" : "need"} attention`,
  };
}

export function buildLeftPanelModel(
  input: LeftPanelInput,
  registry: ActionRegistry,
): HomeLeftPanel {
  const newNoteActionId = registerCommand(
    registry,
    "newNote",
    "flow.home.newNote",
  );
  const openFolderActionId = registerCommand(
    registry,
    "openFolder",
    "workbench.action.files.openFolder",
  );
  const manageTrustActionId = registerCommand(
    registry,
    "manageTrust",
    "workbench.trust.manage",
  );
  const openSheetActionId = registerCommand(
    registry,
    "openSheets",
    "flow.openSheets",
  );

  const overflow: HomeLeftPanel["header"]["overflow"] = [
    ...(input.skillsMarketplaceEnabled
      ? [
          {
            actionId: registerCommand(
              registry,
              "skillsLibrary",
              OPEN_SKILLS_LIBRARY_COMMAND,
            ),
            label: "Skills library",
          },
        ]
      : []),
    { actionId: input.settingsActionId, label: "Settings" },
    { actionId: input.showLogActionId, label: "Show log" },
  ];

  const inbox: HomeInboxItem[] = [
    ...commentInbox(input, registry),
    ...brokenLinkInbox(input.workspace),
  ];
  const pipeline: HomePipelineModel = buildPipelineModel(
    {
      workspacePath: input.workspacePath ?? "",
      docs: input.docs ?? [],
      openSheetActionId,
    },
    registry,
  );

  const badge = computeHomeBadge(inbox.length);
  const state = panelState(
    input,
    newNoteActionId,
    openFolderActionId,
    manageTrustActionId,
  );
  const left: HomeLeftPanel = {
    header: { newNoteActionId, overflow },
    inbox,
    inboxTotal: inbox.length,
    pipeline,
    recent: (input.workspace?.recent ?? []).slice(0, HOME_COMPACT_LIMIT),
    badge: badge.count,
  };
  if (state) left.state = state;
  if (input.note.kind === "note") {
    left.thisNote = {
      title: input.note.title ?? "Note",
      linkedFrom: input.note.linkedFrom,
      linksTo: input.note.linksTo,
      openGraphActionId: input.note.openGraphActionId,
      ...(input.note.showInGraphActionId
        ? { showInGraphActionId: input.note.showInGraphActionId }
        : {}),
    };
  }
  if (badge.tooltip) left.badgeTooltip = badge.tooltip;
  return left;
}
