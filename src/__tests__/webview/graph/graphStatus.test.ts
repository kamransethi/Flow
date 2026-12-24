import {
  GRAPH_ACTION_LABELS,
  graphStatusFor,
  showsGraphCounts,
  type GraphPhase,
} from "../../../webview/graph-panel/graphStatus";
import type { GraphContractPayload } from "../../../shared/messageTypes";

const payload = (
  nodes: number,
  emptyState: GraphContractPayload["emptyState"] = null,
): GraphContractPayload => ({
  reason: "panel_opened",
  graph: {
    nodes: Array.from({ length: nodes }, (_, i) => ({
      nodeId: `n${i}`,
      title: `N${i}`,
      kind: "resolved" as const,
      isActive: false,
    })),
    edges: [],
  },
  activeUri: null,
  emptyState,
});

const ready = (p: GraphContractPayload): GraphPhase => ({
  kind: "ready",
  payload: p,
});

describe("graphStatusFor", () => {
  it("shows a loading state first, and while rebuilding", () => {
    expect(graphStatusFor({ kind: "loading" }, null)).toMatchObject({
      state: "loading",
      title: "Loading graph\u2026",
      actions: [],
    });
    expect(graphStatusFor({ kind: "rebuilding" }, null)).toMatchObject({
      state: "loading",
      title: "Rebuilding index\u2026",
    });
  });

  it("offers Rebuild index when nothing is indexed", () => {
    expect(graphStatusFor(ready(payload(0)), null)).toMatchObject({
      state: "empty",
      title: "No notes indexed yet",
      actions: ["rebuild"],
    });
  });

  it("keeps the host's empty-state text and adds Rebuild index", () => {
    const view = graphStatusFor(
      ready(
        payload(2, {
          title: "No notes in scope",
          description: "Open a folder.",
        }),
      ),
      2,
    );
    expect(view).toEqual({
      state: "empty",
      title: "No notes in scope",
      description: "Open a folder.",
      actions: ["rebuild"],
    });
  });

  it("shows errors with Retry and Rebuild index", () => {
    const view = graphStatusFor(
      { kind: "error", message: "Index unavailable" },
      3,
    );
    expect(view).toMatchObject({
      state: "error",
      title: "Index unavailable",
      actions: ["retry", "rebuild"],
    });
    expect(view?.actions.map((a) => GRAPH_ACTION_LABELS[a])).toEqual([
      "Retry",
      "Rebuild index",
    ]);
  });

  it("explains when the filters hide every node", () => {
    expect(graphStatusFor(ready(payload(3)), 0)).toMatchObject({
      title: "No nodes match the filters",
      actions: ["showAll"],
    });
  });

  it("shows nothing over a graph with visible nodes", () => {
    expect(graphStatusFor(ready(payload(3)), 3)).toBeNull();
    expect(graphStatusFor(ready(payload(3)), null)).toBeNull();
  });
});

describe("showsGraphCounts", () => {
  it("never shows counts while loading, on error or when empty (P-07)", () => {
    expect(showsGraphCounts({ kind: "loading" }, null)).toBe(false);
    expect(showsGraphCounts({ kind: "rebuilding" }, 4)).toBe(false);
    expect(showsGraphCounts({ kind: "error", message: "x" }, 4)).toBe(false);
    expect(showsGraphCounts(ready(payload(0)), 0)).toBe(false);
    expect(showsGraphCounts(ready(payload(3)), null)).toBe(false);
    expect(showsGraphCounts(ready(payload(3)), 3)).toBe(true);
  });
});
