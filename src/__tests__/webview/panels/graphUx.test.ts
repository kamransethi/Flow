/** @jest-environment jsdom */
/**
 * Spec 182 graph frame: header search with result list, selected-note detail
 * card, issues tray and active-note updates.
 */
import { MessageType } from "../../../shared/messageTypes";
import { defaultGraphSettings } from "../../../webview/graph-panel/graphSettings";

const posted: Array<{ type: string; payload?: unknown }> = [];

jest.mock("../../../webview/graph-panel/foam/foam-graph", () => ({}));
for (const css of [
  "@vscode/codicons/dist/codicon.css",
  "../../../webview/shared/fonts.css",
  "../../../webview/graph-panel/graphWebview.generated.css",
]) {
  jest.mock(css, () => ({}), { virtual: true });
}

type FakeGraph = HTMLElement & {
  updateComplete?: Promise<void>;
  settings?: Record<string, unknown>;
  searchMatchIds?: ReadonlySet<string> | null;
  zoomBy: jest.Mock;
  fitView: jest.Mock;
  resetView: jest.Mock;
  exportImage: jest.Mock;
  focusNode: jest.Mock;
  selectNote: jest.Mock;
  setActiveNode: jest.Mock;
  zoomPercent: jest.Mock;
  previewGroupMatchCount: jest.Mock;
  groupValueOptions: jest.Mock;
};

function sendToWebview(data: unknown): void {
  window.dispatchEvent(new MessageEvent("message", { data }));
}

async function loadGraphWebview(): Promise<FakeGraph> {
  document.documentElement.removeAttribute("data-theme");
  document.body.removeAttribute("data-theme");
  document.body.innerHTML =
    '<div class="graph-shell" id="graphRoot"><foam-graph></foam-graph></div>';
  const graph = document.querySelector("foam-graph") as unknown as FakeGraph;
  graph.updateComplete = Promise.resolve();
  graph.zoomBy = jest.fn();
  graph.fitView = jest.fn();
  graph.resetView = jest.fn();
  graph.exportImage = jest.fn(() => "data:image/png;base64,AAAA");
  graph.focusNode = jest.fn();
  graph.selectNote = jest.fn();
  graph.setActiveNode = jest.fn();
  graph.zoomPercent = jest.fn(() => 100);
  graph.previewGroupMatchCount = jest.fn(() => 0);
  graph.groupValueOptions = jest.fn(() => []);
  (globalThis as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi =
    () => ({ postMessage: (m: never) => posted.push(m) });
  await jest.isolateModulesAsync(async () => {
    await import("../../../webview/graph-panel/graphWebview");
  });
  return graph;
}

const A = "/ws::docs/a.md";
const B = "/ws::docs/b.md";
const MISSING = "/ws::missing:note:q3-plan";
const ORPHAN = "/ws::orphan.md";

const nodes = [
  {
    nodeId: A,
    title: "Alpha",
    kind: "resolved",
    isActive: false,
    uri: "file:///ws/docs/a.md",
    workspacePath: "/ws",
    relativePath: "docs/a.md",
    properties: { status: "draft" },
    tags: [{ label: "project" }],
  },
  {
    nodeId: B,
    title: "Beta",
    kind: "resolved",
    isActive: false,
    uri: "file:///ws/docs/b.md",
    workspacePath: "/ws",
    relativePath: "docs/b.md",
    tags: [{ label: "project" }],
  },
  {
    nodeId: ORPHAN,
    title: "Lonely",
    kind: "resolved",
    isActive: false,
    uri: "file:///ws/orphan.md",
    workspacePath: "/ws",
  },
  {
    nodeId: MISSING,
    title: "q3-plan",
    kind: "unresolved",
    isActive: false,
    workspacePath: "/ws",
    isMissing: true,
    occurrences: [
      {
        sourcePath: "docs/a.md",
        lineNumber: 3,
        rawTarget: "q3-plan",
        context: "See [[q3-plan]]",
      },
    ],
  },
];

const edges = [
  {
    edgeId: `${A}->${B}`,
    sourceNodeId: A,
    targetNodeId: B,
    isResolved: true,
    linkType: "wikilink" as const,
    lineNumber: 4,
    context: "See the launch checklist in [[Beta]]",
  },
  {
    edgeId: `${A}->${MISSING}`,
    sourceNodeId: A,
    targetNodeId: MISSING,
    isResolved: false,
    linkType: "wikilink" as const,
    lineNumber: 3,
    context: "See [[q3-plan]]",
  },
];

function init(): void {
  sendToWebview({
    type: MessageType.GRAPH_INIT,
    payload: {
      reason: "panel_opened",
      graph: { nodes, edges },
      activeUri: null,
      emptyState: null,
    },
  });
}

function reportVisible(
  graph: FakeGraph,
  visibleNodes = nodes.map((n) => ({ id: n.nodeId, title: n.title })),
  linkCount = edges.length,
): void {
  graph.dispatchEvent(
    new CustomEvent("visible-graph-change", {
      detail: {
        nodes: visibleNodes.map((n) => ({
          ...n,
          type: "note",
          properties: {},
          tags: [],
        })),
        linkCount,
        totalNodeCount: visibleNodes.length,
        groupCounts: {},
        legend: [
          {
            key: "type:note",
            label: "Notes",
            color: "rgb(1, 2, 3)",
            count: visibleNodes.length,
          },
        ],
      },
    }),
  );
}

function byText(root: ParentNode, text: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>("button")).find(
    (el) => el.textContent?.trim() === text,
  );
}

beforeEach(() => {
  posted.length = 0;
});

describe("graph search box (spec 182 item 1)", () => {
  it("matches title, tag, folder and link text with a result list and clear", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    const input = document.getElementById("graphFindInput") as HTMLInputElement;
    input.value = "launch";
    input.dispatchEvent(new Event("input"));
    expect([...(graph.searchMatchIds ?? [])]).toEqual([A]);
    expect(document.getElementById("graphFindCount")?.textContent).toBe(
      "1 of 1",
    );
    const results = document.getElementById("graphFindResults");
    expect(results?.hidden).toBe(false);
    expect(results?.querySelector('[role="option"]')?.textContent).toContain(
      "Alpha",
    );

    input.value = "docs";
    input.dispatchEvent(new Event("input"));
    expect([...(graph.searchMatchIds ?? [])]).toEqual(
      expect.arrayContaining([A, B]),
    );
    input.value = "project";
    input.dispatchEvent(new Event("input"));
    expect([...(graph.searchMatchIds ?? [])]).toEqual(
      expect.arrayContaining([A, B]),
    );

    document.getElementById("graphFindClear")?.click();
    expect(input.value).toBe("");
    expect(graph.searchMatchIds).toBeNull();
    expect(document.getElementById("graphFindResults")?.hidden).toBe(true);
  });

  it("focuses the search input on Ctrl/Cmd+F", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    const input = document.getElementById("graphFindInput") as HTMLInputElement;
    expect(input.disabled).toBe(false);
    expect(document.activeElement).not.toBe(input);
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "f", ctrlKey: true }),
    );
    expect(document.activeElement).toBe(input);
  });
});

describe("graph chrome at scale", () => {
  it("does not render a folder checkbox list for a 1000-folder workspace", async () => {
    const graph = await loadGraphWebview();
    const manyNodes = Array.from({ length: 1000 }, (_, i) => ({
      nodeId: `/ws::folder-${i}/note.md`,
      title: `Note ${i}`,
      kind: "resolved" as const,
      isActive: false,
      workspacePath: "/ws",
      relativePath: `folder-${i}/note.md`,
    }));
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: {
        reason: "panel_opened",
        graph: { nodes: manyNodes, edges: [] },
        activeUri: null,
        emptyState: null,
      },
    });
    reportVisible(
      graph,
      manyNodes.map((n) => ({ id: n.nodeId, title: n.title })),
    );
    expect(document.getElementById("graphFilters")).toBeNull();
    expect(
      document.querySelectorAll('[data-focus-key^="folder:"]'),
    ).toHaveLength(0);
    expect(
      document.getElementById("graphFindInput")?.getAttribute("aria-label"),
    ).toBe("Find node");
  });
});

describe("selected-note detail card (spec 182 item 3)", () => {
  it("shows folder, tags, properties, links and actions; opens the note", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    graph.dispatchEvent(new CustomEvent("node-click", { detail: A }));
    const card = document.getElementById("graphDetailCard") as HTMLElement;
    expect(card.hidden).toBe(false);
    expect(card.textContent).toContain("Alpha");
    expect(card.textContent).toContain("docs");
    expect(card.textContent).toContain("#project");
    expect(card.textContent).toContain("status: draft");
    expect(card.textContent).toContain("2 outgoing");
    expect(card.textContent).toContain("launch checklist");

    byText(card, "Open note")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_OPEN_NOTE,
      payload: { uri: "file:///ws/docs/a.md" },
    });
    byText(card, "Local graph")?.click();
    expect(
      (graph.settings as { display?: { localGraph?: boolean } }).display
        ?.localGraph,
    ).toBe(true);
    expect(graph.focusNode).toHaveBeenCalledWith(A);
    byText(card, "Show issues")?.click();
    expect(document.getElementById("graphIssuesTray")?.hidden).toBe(false);
  });

  it("refocuses a linked node from a detail-card link row (spec 221)", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    graph.dispatchEvent(new CustomEvent("node-click", { detail: A }));
    const card = document.getElementById("graphDetailCard") as HTMLElement;
    const row = Array.from(card.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Beta"),
    );
    expect(row).toBeDefined();
    row?.click();
    expect(graph.focusNode).toHaveBeenCalledWith(B);
  });

  it("offers Fix link and Create note on a missing node", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    graph.dispatchEvent(new CustomEvent("node-click", { detail: MISSING }));
    const card = document.getElementById("graphDetailCard") as HTMLElement;
    expect(card.textContent).toContain("q3-plan (missing)");
    expect(byText(card, "Open note")).toBeUndefined();
    byText(card, "Create note")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_CREATE_NOTE,
      payload: { workspacePath: "/ws", target: "q3-plan" },
    });
    byText(card, "Fix link")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_JUMP_TO_LOCATION,
      payload: { workspacePath: "/ws", path: "docs/a.md", lineNumber: 3 },
    });
  });
});

describe("link-health issues tray (spec 182 item 4)", () => {
  it("lists broken links and orphans with actions and focuses a node", async () => {
    const graph = await loadGraphWebview();
    init();
    reportVisible(graph);
    const toggle = document.getElementById("graphIssuesToggle") as HTMLElement;
    expect(toggle.getAttribute("aria-label")).toContain("Link health issues");
    toggle.click();
    const tray = document.getElementById("graphIssuesTray") as HTMLElement;
    expect(tray.hidden).toBe(false);
    expect(tray.textContent).toContain("q3-plan");
    expect(tray.textContent).toContain("Lonely");
    expect(tray.textContent).toContain("Orphan");

    const focusRow = Array.from(
      tray.querySelectorAll<HTMLButtonElement>("button"),
    ).find((btn) => btn.textContent?.includes("docs/a.md:3"));
    focusRow?.click();
    expect(graph.focusNode).toHaveBeenCalledWith(MISSING);

    byText(tray, "Create note")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_CREATE_NOTE,
      payload: { workspacePath: "/ws", target: "q3-plan" },
    });
    byText(tray, "Open source")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_JUMP_TO_LOCATION,
      payload: { workspacePath: "/ws", path: "docs/a.md", lineNumber: 3 },
    });
    byText(tray, "Open all issues")?.click();
    expect(posted).toContainEqual({ type: MessageType.GRAPH_OPEN_ISSUES });
  });
});

describe("active note updates (phase 0)", () => {
  it("updates selection and active flag without saving settings", async () => {
    const graph = await loadGraphWebview();
    init();
    sendToWebview({
      type: MessageType.GRAPH_ACTIVE_CHANGED,
      payload: { activeUri: "file:///ws/docs/b.md" },
    });
    expect(graph.setActiveNode).toHaveBeenCalledWith(B);
    await Promise.resolve();
    expect(graph.selectNote).toHaveBeenCalledWith(B);
    expect(defaultGraphSettings().show.missingNotes).toBe(true);
    expect(posted.some((m) => m.type === MessageType.GRAPH_SETTINGS_SAVE)).toBe(
      false,
    );
  });
});
