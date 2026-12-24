/**
 * Which state the graph panel shows (spec 125, P-07): loading, empty with
 * "Rebuild index", error with Retry and Rebuild index, nothing-matches-the-
 * filters, or the graph itself. Pure, so every state is unit-tested; the
 * webview renders the result with the shared PanelStatus.
 */
import type { GraphContractPayload } from "../../shared/messageTypes";

export type GraphPhase =
  | { kind: "loading" }
  | { kind: "rebuilding" }
  | { kind: "error"; message: string }
  | { kind: "ready"; payload: GraphContractPayload };

export type GraphStatusAction = "retry" | "rebuild" | "showAll";

export interface GraphStatusView {
  state: "loading" | "empty" | "error";
  title: string;
  description?: string;
  /** Buttons in order; the first is the main one. */
  actions: GraphStatusAction[];
}

export const GRAPH_ACTION_LABELS: Record<GraphStatusAction, string> = {
  retry: "Retry",
  rebuild: "Rebuild index",
  showAll: "Show all nodes",
};

/**
 * @param visibleNodes nodes left after the Filters, or null before the canvas
 *   has reported them.
 */
export function graphStatusFor(
  phase: GraphPhase,
  visibleNodes: number | null,
): GraphStatusView | null {
  switch (phase.kind) {
    case "loading":
      return { state: "loading", title: "Loading graph\u2026", actions: [] };
    case "rebuilding":
      return {
        state: "loading",
        title: "Rebuilding index\u2026",
        description: "The graph updates when the index is ready.",
        actions: [],
      };
    case "error":
      return {
        state: "error",
        title: phase.message || "The graph could not be loaded",
        description:
          "The graph could not be built from your notes. Try again, or rebuild the index.",
        actions: ["retry", "rebuild"],
      };
    case "ready": {
      const { payload } = phase;
      if (payload.graph.nodes.length === 0 && !payload.emptyState) {
        return {
          state: "empty",
          title: "No notes indexed yet",
          description:
            "Rebuild the index to add the Markdown notes in this workspace to the graph.",
          actions: ["rebuild"],
        };
      }
      if (payload.emptyState) {
        return {
          state: "empty",
          title: payload.emptyState.title,
          description: payload.emptyState.description,
          actions: ["rebuild"],
        };
      }
      if (visibleNodes === 0) {
        return {
          state: "empty",
          title: "No nodes match the filters",
          description: "Turn on more node types in Graph settings.",
          actions: ["showAll"],
        };
      }
      return null;
    }
  }
}

/** The header counts are shown only for a graph that is on screen (never "0 nodes" while loading). */
export function showsGraphCounts(
  phase: GraphPhase,
  visibleNodes: number | null,
): boolean {
  return (
    phase.kind === "ready" &&
    graphStatusFor(phase, visibleNodes) === null &&
    (visibleNodes ?? 0) > 0
  );
}
