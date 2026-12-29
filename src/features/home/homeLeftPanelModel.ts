/**
 * homeLeftPanelModel.ts: the one-column Flow Home left panel (Spec 246).
 * Composes the existing note, workspace, share and setup models into fixed
 * sections: header, share, attention, get started, continue, this note,
 * create, health. Pure; every click is an action id.
 */

import type { GraphStatus } from "../../services/flowStatusState";
import {
  HOME_COMPACT_LIMIT,
  type HomeAttentionItem,
  type HomeLeftPanel,
  type HomeNoteModel,
  type HomePanelState,
  type HomeRow,
  type HomeSetupModel,
  type HomeShareModel,
  type HomeWorkspaceModel,
} from "../../shared/payloads/homePayloads";
import { OPEN_SKILLS_LIBRARY_COMMAND } from "../../shared/skillCommands";
import { registerCommand, type ActionRegistry } from "./homeRows";

export interface LeftPanelInput {
  hasFolder: boolean;
  restricted: boolean;
  graphStatus: Pick<GraphStatus, "phase" | "errorMessage">;
  note: HomeNoteModel;
  workspace: HomeWorkspaceModel | null;
  share: HomeShareModel | null;
  setup: HomeSetupModel;
  settingsActionId: string;
  showLogActionId: string;
}

type LinkProblem = {
  key: string;
  openActionId: string;
  file: string;
  impact: number;
};

function linkAttention(
  workspace: HomeWorkspaceModel | null,
): HomeAttentionItem[] {
  if (!workspace) return [];
  const out: HomeAttentionItem[] = [];
  for (const kind of ["broken", "ambiguous"] as const) {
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
      const word = kind === "broken" ? "broken link" : "ambiguous link";
      out.push({
        id: `link:${kind}:${file}`,
        problem: `${row.count} ${word}${row.count === 1 ? "" : "s"} in ${file}`,
        actionLabel: "Open note",
        actionId: row.first.openActionId,
      });
    }
  }
  return out;
}

function setupBlocker(
  setup: HomeSetupModel,
  settingsActionId: string,
): HomeAttentionItem | null {
  const row = setup.connections.find(
    (r: HomeRow) => r.tone === "danger" || r.tone === "warn",
  );
  if (!row) return null;
  return {
    id: `setup:${row.id}`,
    problem: `${row.label}: ${row.description ?? "needs attention"}`,
    actionLabel: "Open",
    actionId: row.actionId ?? settingsActionId,
  };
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

export interface HomeBadgeFlags {
  decision: boolean;
  offline: boolean;
  indexError: boolean;
}

/** Interrupt-worthy badge: decision/conflict, failed share, index error only. */
export function computeHomeBadgeFlags(flags: HomeBadgeFlags): {
  count: number;
  tooltip?: string;
} {
  const reasons: string[] = [];
  if (flags.decision) reasons.push("Sharing needs your decision");
  if (flags.offline) reasons.push("Couldn't reach your team");
  if (flags.indexError) reasons.push("Link index error");
  return reasons.length
    ? { count: reasons.length, tooltip: reasons.join(" · ") }
    : { count: 0 };
}

export function computeHomeBadge(
  share: HomeShareModel | null,
  graphStatus: Pick<GraphStatus, "phase">,
): { count: number; tooltip?: string } {
  return computeHomeBadgeFlags({
    decision: share?.kind === "decision",
    offline: share?.offline === true,
    indexError: graphStatus.phase === "error",
  });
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
  const fromTemplateActionId = registerCommand(
    registry,
    "fromTemplate",
    "flow.home.newFromTemplate",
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
  const retryShareActionId = registerCommand(
    registry,
    "retryShare",
    "flow.home.retryShare",
  );

  const overflow: HomeLeftPanel["header"]["overflow"] = [
    {
      actionId: registerCommand(
        registry,
        "skillsLibrary",
        OPEN_SKILLS_LIBRARY_COMMAND,
      ),
      label: "Skills library",
    },
    {
      actionId: registerCommand(
        registry,
        "showGetStarted",
        "flow.home.showGetStarted",
      ),
      label: "Get started",
    },
    { actionId: input.settingsActionId, label: "Settings" },
    { actionId: input.showLogActionId, label: "Show log" },
  ];

  const attention: HomeAttentionItem[] = [];
  if (input.share?.kind === "decision" && input.share.resolveActionId) {
    attention.push({
      id: "share:decision",
      problem: "Some changes need your choice before they can be shared.",
      actionLabel: "Resolve",
      actionId: input.share.resolveActionId,
    });
  }
  if (input.share?.offline) {
    attention.push({
      id: "share:offline",
      problem: "Couldn't reach your team right now.",
      actionLabel: "Try again",
      actionId: retryShareActionId,
    });
  }
  if (input.graphStatus.phase === "error") {
    attention.push({
      id: "index:error",
      problem: "The link index couldn't finish.",
      actionLabel: "Show log",
      actionId: input.showLogActionId,
    });
  }
  const blocker = setupBlocker(input.setup, input.settingsActionId);
  if (blocker) attention.push(blocker);
  attention.push(...linkAttention(input.workspace));

  const badge = computeHomeBadge(input.share, input.graphStatus);
  const state = panelState(
    input,
    newNoteActionId,
    openFolderActionId,
    manageTrustActionId,
  );
  const left: HomeLeftPanel = {
    header: { newNoteActionId, overflow },
    attention,
    attentionTotal: attention.length,
    recent: (input.workspace?.recent ?? []).slice(0, HOME_COMPACT_LIMIT),
    create: { newNoteActionId, fromTemplateActionId },
    health: input.workspace
      ? {
          totals: input.workspace.totals,
          rows: input.workspace.index.rows,
          quickScanActionId: input.workspace.index.quickScanActionId,
          rebuildActionId: input.workspace.index.rebuildActionId,
        }
      : null,
    badge: badge.count,
  };
  if (state) left.state = state;
  if (input.setup.getStarted) left.getStarted = input.setup.getStarted;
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
