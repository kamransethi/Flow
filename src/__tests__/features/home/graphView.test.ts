import {
  buildGraphNodes,
  type GraphViewState,
} from "../../../features/home/graphView";

const ready: GraphViewState = {
  hasWorkspace: true,
  indexerEnabled: true,
  progress: { phase: "ready", indexTotal: 412, indexDone: 412 },
  noteCount: 412,
};

const ids = (state: GraphViewState) => buildGraphNodes(state).map((n) => n.id);
const status = (state: GraphViewState) =>
  buildGraphNodes(state).find((n) => n.id === "graph.status")!;

describe("buildGraphNodes", () => {
  it("is empty without a workspace so the welcome view shows", () => {
    expect(buildGraphNodes({ ...ready, hasWorkspace: false })).toEqual([]);
  });

  it("lists Open graph, index status and Show current note in graph", () => {
    expect(ids(ready)).toEqual([
      "graph.open",
      "graph.status",
      "graph.showCurrent",
    ]);
    const nodes = buildGraphNodes(ready);
    expect(nodes[0]).toMatchObject({
      label: "Open graph",
      icon: "type-hierarchy",
      command: { command: "flow.knowledgeGraph.openGraph" },
    });
    expect(nodes[2]).toMatchObject({
      label: "Show current note in graph",
      icon: "references",
      command: { command: "flow.showInGraph" },
    });
  });

  it("shows a ready index with its note count", () => {
    expect(status(ready)).toMatchObject({
      label: "Index up to date",
      description: "412 notes",
      icon: "pass",
      iconColor: "charts.green",
    });
    expect(status({ ...ready, noteCount: 1 }).description).toBe("1 note");
  });

  it("shows indexing progress with a spinner", () => {
    expect(
      status({
        ...ready,
        progress: { phase: "indexing", indexTotal: 50, indexDone: 20 },
      }),
    ).toMatchObject({
      label: "Indexing…",
      description: "20 / 50",
      icon: "loading~spin",
    });
  });

  it("offers Rebuild index when the index is empty", () => {
    expect(status({ ...ready, noteCount: 0 })).toMatchObject({
      label: "No notes indexed yet",
      command: { command: "flow.knowledgeGraph.rebuildIndex" },
    });
  });

  it("points to the Indexer settings when indexing is off", () => {
    expect(status({ ...ready, indexerEnabled: false })).toMatchObject({
      label: "Indexing is off",
      description: "412 notes",
      command: {
        command: "flow.openSettingsPanel",
        arguments: [{ page: "indexer", anchor: "indexer.enabled" }],
      },
    });
  });

  it("shows a starting state before the first scan", () => {
    expect(
      status({
        ...ready,
        progress: { phase: "idle", indexTotal: 0, indexDone: 0 },
      }),
    ).toMatchObject({ label: "Starting index…", icon: "loading~spin" });
  });
});

describe("graph.semantic row (spec 165)", () => {
  const base = {
    files: 10,
    chunks: 42,
    sizeBytes: 1000,
    model: "Xenova/all-MiniLM-L6-v2",
  };
  const row = (semantic: GraphViewState["semantic"]) =>
    buildGraphNodes({ ...ready, semantic }).find(
      (n) => n.id === "graph.semantic",
    );

  it("has no row when semantic search is off or unset", () => {
    expect(row(undefined)).toBeUndefined();
    expect(row({ ...base, phase: "off" })).toBeUndefined();
  });

  it("sits right after graph.status", () => {
    expect(ids({ ...ready, semantic: { ...base, phase: "ready" } })).toEqual([
      "graph.open",
      "graph.status",
      "graph.semantic",
      "graph.showCurrent",
    ]);
  });

  it("downloading shows MB progress and spins", () => {
    expect(
      row({
        ...base,
        phase: "downloading",
        downloadedBytes: 5 * 1024 * 1024,
        totalBytes: 23 * 1024 * 1024,
      }),
    ).toMatchObject({
      label: "Semantic search: downloading model",
      description: "5.0 / 23.0 MB",
      icon: "loading~spin",
    });
  });

  it("indexing shows n / N and spins", () => {
    expect(
      row({ ...base, phase: "indexing", indexDone: 3, indexTotal: 9 }),
    ).toMatchObject({
      label: "Semantic search: indexing",
      description: "3 / 9",
      icon: "loading~spin",
    });
  });

  it("ready shows the chunk count with a green pass icon", () => {
    expect(row({ ...base, phase: "ready" })).toMatchObject({
      label: "Semantic search ready",
      description: "42 chunks",
      icon: "pass",
      iconColor: "charts.green",
    });
  });

  it("error warns, carries the error as tooltip and opens the setting", () => {
    expect(row({ ...base, phase: "error", error: "boom" })).toMatchObject({
      label: "Semantic search failed",
      tooltip: "boom",
      icon: "warning",
      command: {
        command: "flow.openSettingsPanel",
        arguments: [{ page: "indexer", anchor: "indexer.semantic.enabled" }],
      },
    });
  });
});
