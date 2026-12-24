/**
 * graphView.ts — rows of the Flow sidebar's Graph view (spec 125, review 6.5):
 * an "Open graph" row, the index status with the note count, and "Show
 * current note in graph". Rebuild index and Open graph are the header actions
 * (package.json `view/title`).
 */

import type { ProgressState } from "../flow/flowState";
import type { HomeNode } from "./homeTree";
import type { SemanticIndexStatus } from "../../shared/semanticModel";

export interface GraphViewState {
  hasWorkspace: boolean;
  /** `indexer.enabled`: the knowledge-graph indexer runs. */
  indexerEnabled: boolean;
  progress: ProgressState;
  /** Notes in the open workspace folders' link index. */
  noteCount: number;
  /** Semantic index status; set only when `indexer.semantic.enabled` (spec 165). */
  semantic?: SemanticIndexStatus;
}

const notes = (n: number) => `${n} note${n === 1 ? "" : "s"}`;

function statusNode(state: GraphViewState): HomeNode {
  const base = { id: "graph.status", contextValue: "graph.status" };
  if (!state.indexerEnabled) {
    return {
      ...base,
      label: "Indexing is off",
      description: notes(state.noteCount),
      tooltip:
        "The knowledge-graph indexer is turned off. Turn it on in Settings → Indexer to search and query your notes.",
      icon: "circle-slash",
      command: {
        command: "flow.openSettingsPanel",
        title: "Open Indexer settings",
        arguments: [{ page: "indexer", anchor: "indexer.enabled" }],
      },
    };
  }
  const { phase, indexDone, indexTotal } = state.progress;
  if (phase === "idle") {
    return {
      ...base,
      label: "Starting index…",
      icon: "loading~spin",
    };
  }
  if (phase === "indexing") {
    return {
      ...base,
      label: "Indexing…",
      description: `${indexDone} / ${indexTotal}`,
      tooltip: `Indexing workspace files: ${indexDone} of ${indexTotal}`,
      icon: "loading~spin",
    };
  }
  if (state.noteCount === 0) {
    return {
      ...base,
      label: "No notes indexed yet",
      tooltip: "Rebuild the index to scan this workspace's Markdown notes.",
      icon: "info",
      command: {
        command: "flow.knowledgeGraph.rebuildIndex",
        title: "Rebuild index",
      },
    };
  }
  return {
    ...base,
    label: "Index up to date",
    description: notes(state.noteCount),
    tooltip: `${notes(state.noteCount)} indexed`,
    icon: "pass",
    iconColor: "charts.green",
  };
}

const MB = 1024 * 1024;
const mb = (bytes: number | undefined) => ((bytes ?? 0) / MB).toFixed(1);

/** The `graph.semantic` row (spec 165), or null when semantic search is off. */
export function semanticNode(
  status: SemanticIndexStatus | undefined,
): HomeNode | null {
  if (!status) return null;
  const base = { id: "graph.semantic", contextValue: "graph.semantic" };
  switch (status.phase) {
    case "downloading":
      return {
        ...base,
        label: "Semantic search: downloading model",
        description: `${mb(status.downloadedBytes)} / ${mb(status.totalBytes)} MB`,
        icon: "loading~spin",
      };
    case "indexing":
      return {
        ...base,
        label: "Semantic search: indexing",
        description: `${status.indexDone ?? 0} / ${status.indexTotal ?? 0}`,
        icon: "loading~spin",
      };
    case "ready":
      return {
        ...base,
        label: "Semantic search ready",
        description: `${status.chunks} chunk${status.chunks === 1 ? "" : "s"}`,
        icon: "pass",
        iconColor: "charts.green",
      };
    case "error":
      return {
        ...base,
        label: "Semantic search failed",
        tooltip: status.error ?? "Semantic search failed",
        icon: "warning",
        command: {
          command: "flow.openSettingsPanel",
          title: "Open Semantic search settings",
          arguments: [{ page: "indexer", anchor: "indexer.semantic.enabled" }],
        },
      };
    default:
      return null;
  }
}

export function buildGraphNodes(state: GraphViewState): HomeNode[] {
  // No rows without a workspace: the view then shows its viewsWelcome.
  if (!state.hasWorkspace) return [];
  return [
    {
      id: "graph.open",
      label: "Open graph",
      icon: "type-hierarchy",
      command: {
        command: "flow.knowledgeGraph.openGraph",
        title: "Open graph",
      },
    },
    statusNode(state),
    ...[semanticNode(state.semantic)].filter((n): n is HomeNode => n !== null),
    {
      id: "graph.showCurrent",
      label: "Show current note in graph",
      icon: "references",
      command: {
        command: "flow.showInGraph",
        title: "Show in knowledge graph",
      },
    },
  ];
}
