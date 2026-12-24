/**
 * homeWorkspaceModel.ts: the "Workspace" tab of Flow Home (spec 160): what
 * needs attention across the scoped notes, plus recent notes. Pure.
 */

import type {
  HomeAttentionGroup,
  HomeNoteRef,
  HomeProblem,
  HomeWorkspaceModel,
} from "../../shared/payloads/homePayloads";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import { STATUS_COMMANDS } from "../flowStatusModel";
import { LINK_HEALTH_COMMANDS } from "../flow/linkGuardian/linkHealthCommands";
import type { LinkIssue } from "../../core/graph/linkHealthModel";
import { toHomeProblem, type NoteLink } from "./homeNoteModel";
import { buildGraphNodes, type GraphViewState } from "./graphView";
import {
  registerCommand,
  toHomeRow,
  toNoteRef,
  type ActionRegistry,
  type HomeCommand,
} from "./homeRows";

export const MAX_RECENT = 8;

export interface WorkspaceModelInput {
  /** Null when the index is off or has not run. */
  totals: { notes: number; links: number; orphans: number } | null;
  scopeLabel: string;
  /** Broken, ambiguous and placeholder links in scope (Link Health). */
  issues: LinkIssue[];
  /** Notes linking to a file, by `<workspacePath>\0<file>`; the impact of its broken links. */
  backlinkCounts: Record<string, number>;
  /** Fix candidates per issue, by `issueKey`; missing counts as 0. */
  candidateCounts?: Record<string, number>;
  /** Notes with no links in or out (`GraphSnapshot.orphans`). */
  orphans: NoteLink[];
  /** Newest first. */
  recent: NoteLink[];
  /** Command of the "New from template" button, when the host has one. */
  newFromTemplate?: HomeCommand;
  /** Index state, for the Index section. */
  graph: GraphViewState;
}

export const fileKey = (workspacePath: string, file: string) =>
  `${workspacePath}\u0000${file}`;

type ProblemItem = HomeProblem & { file: string; impact: number };

function byImpact(a: ProblemItem, b: ProblemItem): number {
  return b.impact - a.impact || a.file.localeCompare(b.file) || a.line - b.line;
}

function problemGroup(
  kind: "broken" | "ambiguous",
  issues: LinkIssue[],
  input: WorkspaceModelInput,
  registry: ActionRegistry,
): HomeAttentionGroup | null {
  const own = issues.filter((i) => i.kind === kind);
  if (own.length === 0) return null;
  const items: ProblemItem[] = own.map((i) => ({
    ...toHomeProblem(i, input.candidateCounts, registry),
    file: i.file,
    impact: input.backlinkCounts[fileKey(i.workspacePath, i.file)] ?? 0,
  }));
  items.sort(byImpact);
  return {
    kind,
    count: items.length,
    items,
    fixAllable: items.filter((i) => i.candidates === 1).length,
  };
}

function placeholderGroup(
  placeholders: LinkIssue[],
  registry: ActionRegistry,
): HomeAttentionGroup | null {
  if (placeholders.length === 0) return null;
  const files = new Map<string, HomeNoteRef>();
  for (const i of placeholders) {
    const key = fileKey(i.workspacePath, i.file);
    if (!files.has(key)) {
      files.set(
        key,
        toNoteRef(registry, {
          workspacePath: i.workspacePath,
          path: i.file,
          title: i.file,
        }),
      );
    }
  }
  return {
    kind: "placeholder",
    count: placeholders.length,
    items: [...files.values()],
    fixAllable: 0,
  };
}

export function buildWorkspaceModel(
  input: WorkspaceModelInput,
  registry: ActionRegistry,
): HomeWorkspaceModel {
  const placeholders = input.issues.filter((i) =>
    isPlaceholderTarget(i.target),
  );
  const real = input.issues.filter((i) => !isPlaceholderTarget(i.target));
  const groups: HomeAttentionGroup[] = [
    problemGroup("broken", real, input, registry),
    problemGroup("ambiguous", real, input, registry),
    input.orphans.length
      ? {
          kind: "orphan" as const,
          count: input.orphans.length,
          items: input.orphans.map((o) => toNoteRef(registry, o)),
          fixAllable: 0,
        }
      : null,
    placeholderGroup(placeholders, registry),
  ].filter((g): g is HomeAttentionGroup => g !== null);

  const attentionCount = groups
    .filter((g) => g.kind !== "placeholder")
    .reduce((n, g) => n + g.count, 0);
  const model: HomeWorkspaceModel = {
    totals: input.totals,
    scopeLabel: input.scopeLabel,
    groups,
    attentionCount,
    rescanActionId: registerCommand(
      registry,
      "rescan",
      LINK_HEALTH_COMMANDS.rescan,
    ),
    recent: input.recent
      .slice(0, MAX_RECENT)
      .map((r) => toNoteRef(registry, r)),
    index: {
      rows: buildGraphNodes(input.graph).map((n) =>
        toHomeRow(n, registry, "index"),
      ),
      quickScanActionId: registerCommand(
        registry,
        "quickScan",
        STATUS_COMMANDS.quickScan,
      ),
      rebuildActionId: registerCommand(
        registry,
        "rebuild",
        STATUS_COMMANDS.rebuildIndex,
      ),
    },
  };
  if (input.newFromTemplate) {
    model.newFromTemplateActionId = registry.register(
      "newFromTemplate",
      input.newFromTemplate,
    );
  }
  return model;
}
