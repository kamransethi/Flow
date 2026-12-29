/** @jest-environment jsdom */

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
  settings?: unknown;
  searchMatchIds?: ReadonlySet<string> | null;
  graphData?: {
    nodeInfo: Record<string, { type: string; properties: unknown }>;
    links: Array<{ source: string; target: string; isResolved?: boolean }>;
  };
  zoomBy: jest.Mock;
  fitView: jest.Mock;
  resetView: jest.Mock;
  exportImage: jest.Mock;
  focusNode: jest.Mock;
  selectNote: jest.Mock;
  refreshTheme: jest.Mock;
  previewGroupMatchCount: jest.Mock;
  groupValueOptions: jest.Mock;
  retry2DEngine?: jest.Mock;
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
  graph.refreshTheme = jest.fn();
  graph.retry2DEngine = jest.fn();
  graph.previewGroupMatchCount = jest.fn(() => 0);
  graph.groupValueOptions = jest.fn(() => []);
  (globalThis as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi =
    () => ({ postMessage: (m: never) => posted.push(m) });
  await jest.isolateModulesAsync(async () => {
    await import("../../../webview/graph-panel/graphWebview");
  });
  return graph;
}

const payload = (
  emptyState: unknown = null,
  nodes: Array<Record<string, unknown>> = [],
  edges: Array<Record<string, unknown>> = [],
) => ({
  reason: "panel_opened",
  graph: { nodes, edges },
  activeUri: null,
  emptyState,
});

const twoNotes = [
  {
    nodeId: "/ws::a.md",
    title: "Alpha",
    kind: "resolved",
    isActive: false,
    uri: "file:///ws/a.md",
  },
  {
    nodeId: "/ws::missing:file:gone.pdf",
    title: "gone.pdf",
    kind: "unresolved",
    isActive: false,
    workspacePath: "/ws",
    isMissing: true,
    occurrences: [
      { sourcePath: "a.md", lineNumber: 3, rawTarget: "./gone.pdf" },
    ],
  },
];

/** What foam-graph reports after it filtered and laid out the data. */
function reportVisible(
  graph: HTMLElement,
  nodes: Array<{ id: string; title: string }>,
  linkCount = 0,
): void {
  graph.dispatchEvent(
    new CustomEvent("visible-graph-change", {
      detail: {
        nodes: nodes.map((n) => ({
          ...n,
          type: "note",
          properties: {},
          tags: [],
        })),
        linkCount,
        totalNodeCount: nodes.length,
        groupCounts: {},
        legend: [
          {
            key: "type:note",
            label: "Notes",
            color: "rgb(1, 2, 3)",
            count: nodes.length,
          },
          {
            key: "missing",
            label: "Missing note",
            color: "rgb(242, 139, 130)",
            count: 1,
            shape: "ring",
          },
        ],
      },
    }),
  );
}

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const byText = (text: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      "button, [role='menuitem'], .ui-menu-item",
    ),
  ).find((e) => e.textContent?.trim() === text && !e.closest("[hidden]"));

describe("graph webview", () => {
  beforeEach(() => {
    posted.length = 0;
  });

  it("stays dark while following Flow theme preset updates", async () => {
    const graph = await loadGraphWebview();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme-preset")).toBe(
      "flow",
    );
    expect(document.documentElement.style.colorScheme).toBe("dark");

    sendToWebview({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "light",
      preset: "rose-lumiere",
    });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme-preset")).toBe(
      "rose-lumiere",
    );
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(graph.refreshTheme).toHaveBeenCalled();
  });

  it("omits the Flow theme picker and mode toggle from the graph status bar", async () => {
    await loadGraphWebview();
    expect(document.querySelector(".flow-statusbar")).not.toBeNull();
    expect(document.querySelector(".flow-status-theme")).toBeNull();
    expect(document.querySelector(".flow-status-mode-toggle")).toBeNull();
  });

  it("renders one PanelShell with search, export, settings and overflow actions in the header", async () => {
    const graph = await loadGraphWebview();
    expect(document.querySelectorAll(".ui-panel-shell")).toHaveLength(1);
    expect(document.querySelector('[data-slot="body"]')?.contains(graph)).toBe(
      true,
    );
    expect(document.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Graph",
    );
    const primary = document.querySelector('[data-slot="primary"]');
    expect(
      primary?.querySelector('input[aria-label="Find node"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-slot="export"] #graphExportPng'),
    ).not.toBeNull();
    const actions = document.querySelector('[data-slot="actions"]');
    expect(actions?.querySelector("#graphSettingsToggle")).not.toBeNull();
    expect(actions?.querySelector("#graphIssuesToggle")).not.toBeNull();
    // Group lock lives under the overflow menu.
    document
      .querySelector<HTMLButtonElement>(".ui-panel-shell-overflow button")
      ?.click();
    const item = Array.from(
      document.querySelectorAll<HTMLElement>(".ui-menu-item"),
    ).find((el) => el.textContent?.trim() === "Unlock editor group");
    expect(item).toBeDefined();
    item?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_SET_GROUP_LOCK,
      payload: { locked: false },
    });
    expect(posted.some((m) => m.type === MessageType.GRAPH_REFRESH)).toBe(true);
  });

  it("puts zoom, percentage readout, fit, reset and labelled Links/Folders and 2D/3D switches on the canvas", async () => {
    const graph = await loadGraphWebview();
    const toolbar = document.getElementById("graphToolbar");
    expect(toolbar?.getAttribute("role")).toBe("toolbar");
    for (const name of [
      "Zoom out",
      "Zoom in",
      "Fit graph to view",
      "Reset view",
    ]) {
      expect(button(name)).not.toBeNull();
    }
    expect(toolbar?.querySelector("#graphExportPng")).toBeNull();
    expect(toolbar?.querySelector("#graphSettingsToggle")).toBeNull();
    expect(toolbar?.querySelector("#graphZoomReadout")?.textContent).toContain(
      "100%",
    );
    button("Zoom in")?.click();
    expect(graph.zoomBy).toHaveBeenCalledWith(1.5);
    button("Fit graph to view")?.click();
    expect(graph.fitView).toHaveBeenCalled();
    button("Reset view")?.click();
    expect(graph.resetView).toHaveBeenCalled();
    document
      .querySelector<HTMLButtonElement>('[data-slot="export"] button')
      ?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_EXPORT_IMAGE,
      payload: { dataUrl: "data:image/png;base64,AAAA" },
    });

    const viewMode = document.querySelector(
      '#graphViewMode [role="radiogroup"]',
    );
    expect(viewMode?.getAttribute("aria-label")).toBe("Graph view: 2D or 3D");
    const [twoD, threeD] = Array.from(
      viewMode?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [],
    );
    expect(twoD.textContent).toBe("2D");
    expect(twoD.getAttribute("aria-checked")).toBe("true");
    threeD.click();
    expect((graph.settings as { viewMode: string }).viewMode).toBe("3d");
  });

  it("shows a loading state and no counts until data arrives (P-07)", async () => {
    const graph = await loadGraphWebview();
    expect(document.querySelector(".ui-panel-status-loading")).not.toBeNull();
    const counts = document.getElementById("statusLine");
    expect(counts?.hidden).toBe(true);
    expect(counts?.textContent).toBe("");

    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    expect(document.querySelector(".ui-panel-status")).toBeNull();
    reportVisible(graph, [{ id: "/ws::a.md", title: "Alpha" }], 0);
    expect(counts?.hidden).toBe(false);
    expect(counts?.textContent).toBe("1 node \u00b7 0 links");
  });

  it("shows 'No notes indexed yet' with Rebuild index for an empty index", async () => {
    await loadGraphWebview();
    sendToWebview({ type: MessageType.GRAPH_INIT, payload: payload() });
    const status = document.querySelector(".ui-panel-status-empty");
    expect(status?.textContent).toContain("No notes indexed yet");
    expect(document.getElementById("statusLine")?.hidden).toBe(true);
    posted.length = 0;
    status?.querySelector("button")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_REBUILD_INDEX,
      payload: {},
    });
    expect(
      document.querySelector(".ui-panel-status-loading")?.textContent,
    ).toContain("Rebuilding index");
  });

  it("keeps the host's empty-state message in an empty PanelStatus", async () => {
    await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(
        {
          title: "No notes in scope",
          description: "Open a folder with markdown notes.",
        },
        twoNotes,
      ),
    });
    const status = document.querySelector(".ui-panel-status-empty");
    expect(status?.textContent).toContain("No notes in scope");
    expect(status?.textContent).toContain("Open a folder with markdown notes.");
    expect(status?.textContent).toContain("Rebuild index");
  });

  it("shows errors with Retry and Rebuild index, never in the counts pill", async () => {
    await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_ERROR,
      payload: { message: "Index unavailable" },
    });
    const status = document.querySelector(".ui-panel-status-error");
    expect(status?.textContent).toContain("Index unavailable");
    expect(document.getElementById("statusLine")?.textContent).toBe("");
    const [retry, rebuild] = Array.from(
      status?.querySelectorAll("button") ?? [],
    );
    expect(retry.textContent).toBe("Retry");
    expect(rebuild.textContent).toBe("Rebuild index");
    posted.length = 0;
    retry.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "user_requested" },
    });
    expect(document.querySelector(".ui-panel-status-loading")).not.toBeNull();
  });

  it("shows lazy 2D engine load errors with Retry and retries the engine", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    const message = "The 2D graph engine could not be loaded.";
    graph.dispatchEvent(
      new CustomEvent("canvas-engine-error", { detail: { message } }),
    );
    expect(
      document.querySelector(".ui-panel-status-error")?.textContent,
    ).toContain(message);
    // A graph payload arriving after the failure must not hide the error.
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    const status = document.querySelector(".ui-panel-status-error");
    expect(status?.textContent).toContain(message);

    posted.length = 0;
    status?.querySelector("button")?.click();
    expect(graph.retry2DEngine).toHaveBeenCalled();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "user_requested" },
    });
    expect(document.querySelector(".ui-panel-status-loading")).not.toBeNull();

    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    expect(document.querySelector(".ui-panel-status-error")).toBeNull();
  });

  it("renders the colour legend from the canvas categories", async () => {
    const graph = await loadGraphWebview();
    const legend = document.getElementById("graphLegend");
    expect(legend?.hidden).toBe(true);
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    reportVisible(graph, [{ id: "/ws::a.md", title: "Alpha" }]);
    expect(legend?.hidden).toBe(false);
    const rows = Array.from(legend?.querySelectorAll("li") ?? []);
    expect(rows.map((r) => r.textContent)).toEqual(["Notes1", "Missing note1"]);
    // The missing-note swatch is a dashed ring in the canvas colour.
    const ring = rows[1].querySelector<HTMLElement>(".graph-swatch");
    expect(ring?.dataset.color).toBe("rgb(242, 139, 130)");
    expect(ring?.dataset.shape).toBe("ring");
    expect(ring?.style.borderColor).toBe("rgb(242, 139, 130)");
    expect(ring?.style.backgroundColor).toBe("");
    const dot = rows[0].querySelector<HTMLElement>(".graph-swatch");
    expect(dot?.dataset.shape).toBeUndefined();
    expect(dot?.style.backgroundColor).toBe("rgb(1, 2, 3)");
  });

  it("finds nodes, dims the rest and cycles matches with Enter", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    reportVisible(graph, [
      { id: "a", title: "Alpha notes" },
      { id: "b", title: "Beta" },
      { id: "c", title: "Notes" },
    ]);
    const input = document.getElementById("graphFindInput") as HTMLInputElement;
    expect(input.disabled).toBe(false);
    input.value = "notes";
    input.dispatchEvent(new Event("input"));
    expect([...(graph.searchMatchIds ?? [])]).toEqual(["c", "a"]);
    expect(graph.focusNode).toHaveBeenLastCalledWith("c");
    expect(document.getElementById("graphFindCount")?.textContent).toBe(
      "1 of 2",
    );

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(graph.focusNode).toHaveBeenLastCalledWith("a");
    expect(document.getElementById("graphFindCount")?.textContent).toBe(
      "2 of 2",
    );
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(graph.focusNode).toHaveBeenLastCalledWith("c");

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(input.value).toBe("");
    expect(graph.searchMatchIds).toBeNull();
  });

  it("opens and closes the settings sheet and saves it per workspace", async () => {
    jest.useFakeTimers();
    try {
      await loadGraphWebview();
      const sheet = document.getElementById("graphSettingsSheet");
      expect(sheet?.hidden).toBe(true);
      const toggle = document.getElementById("graphSettingsToggle");
      toggle?.click();
      expect(sheet?.hidden).toBe(false);
      expect(
        document
          .getElementById("graphSettingsToggle")
          ?.getAttribute("aria-expanded"),
      ).toBe("true");
      expect(
        Array.from(sheet?.querySelectorAll("h3") ?? []).map(
          (h) => h.textContent,
        ),
      ).toEqual(["Filters", "Groups", "Display"]);
      // Forces stay behind the Advanced disclosure.
      const advanced = sheet?.querySelector(".graph-sheet-advanced-body");
      expect(advanced?.hasAttribute("hidden")).toBe(true);
      expect(sheet?.querySelector(".checkbox-row")).toBeNull();
      expect(sheet?.querySelectorAll(".ui-checkbox").length).toBeGreaterThan(4);

      jest.advanceTimersByTime(400);
      const save = posted.filter(
        (m) => m.type === MessageType.GRAPH_SETTINGS_SAVE,
      );
      expect(save).toHaveLength(1);
      expect(save[0].payload).toEqual({
        settings: { ...defaultGraphSettings(), sheetOpen: true },
      });

      sheet?.querySelector<HTMLButtonElement>(".ui-side-panel-close")?.click();
      expect(sheet?.hidden).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("opens Advanced without closing the sheet or losing the view mode", async () => {
    const graph = await loadGraphWebview();
    document.getElementById("graphSettingsToggle")?.click();
    const threeD = document.querySelectorAll<HTMLButtonElement>(
      '#graphViewMode [role="radio"]',
    )[1];
    threeD.click();
    const sheet = document.getElementById("graphSettingsSheet");
    sheet?.querySelector<HTMLButtonElement>(".graph-sheet-disclosure")?.click();
    expect(sheet?.hidden).toBe(false);
    expect(
      sheet
        ?.querySelector(".graph-sheet-advanced-body")
        ?.hasAttribute("hidden"),
    ).toBe(false);
    expect(graph.settings).toMatchObject({
      viewMode: "3d",
      sheetOpen: true,
      advancedOpen: true,
    });
    expect(sheet?.textContent).toContain("Node spacing");
    expect(sheet?.textContent).not.toMatch(/Collide|Velocity/);
  });

  it("applies restored settings without saving them back", async () => {
    jest.useFakeTimers();
    try {
      const graph = await loadGraphWebview();
      sendToWebview({
        type: MessageType.GRAPH_SETTINGS_RESTORE,
        payload: {
          settings: {
            ...defaultGraphSettings(),
            viewMode: "3d",
            sheetOpen: true,
          },
        },
      });
      expect((graph.settings as { viewMode: string }).viewMode).toBe("3d");
      expect(document.getElementById("graphSettingsSheet")?.hidden).toBe(false);
      jest.advanceTimersByTime(400);
      expect(
        posted.filter((m) => m.type === MessageType.GRAPH_SETTINGS_SAVE),
      ).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows the group lock state in the overflow menu", async () => {
    await loadGraphWebview();
    const openOverflow = () =>
      document
        .querySelector<HTMLButtonElement>(".ui-panel-shell-overflow button")
        ?.click();
    const menuLabel = () =>
      Array.from(document.querySelectorAll<HTMLElement>(".ui-menu-item"))
        .map((el) => el.textContent?.trim())
        .find((label) => label?.includes("editor group"));
    openOverflow();
    expect(menuLabel()).toBe("Unlock editor group");
    // Close the menu before the host state update, then reopen it.
    openOverflow();
    sendToWebview({
      type: MessageType.GRAPH_GROUP_LOCK_STATE,
      payload: { locked: false },
    });
    openOverflow();
    expect(menuLabel()).toBe("Lock editor group");
  });

  it("passes missing notes and their dashed edges to the canvas (spec 130)", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes, [
        {
          edgeId: "e1",
          sourceNodeId: "/ws::a.md",
          targetNodeId: "/ws::missing:file:gone.pdf",
          isResolved: false,
        },
      ]),
    });
    const info = graph.graphData?.nodeInfo["/ws::missing:file:gone.pdf"];
    expect(info?.type).toBe("placeholder");
    expect(info?.properties).toEqual({ isMissing: true, isActive: false });
    expect(graph.graphData?.links).toEqual([
      {
        source: "/ws::a.md",
        target: "/ws::missing:file:gone.pdf",
        isResolved: false,
      },
    ]);
  });

  it("selects a missing note, shows its detail card and fixes the only link", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, twoNotes),
    });
    graph.dispatchEvent(
      new CustomEvent("node-click", { detail: "/ws::missing:file:gone.pdf" }),
    );
    const card = document.getElementById("graphDetailCard");
    expect(card?.hidden).toBe(false);
    expect(card?.textContent).toContain("gone.pdf (missing)");
    expect(posted.some((m) => m.type === MessageType.GRAPH_OPEN_NOTE)).toBe(
      false,
    );
    byText("Fix link")?.click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_JUMP_TO_LOCATION,
      payload: { workspacePath: "/ws", path: "a.md", lineNumber: 3 },
    });
  });

  it("lists every link to a missing note when Fix link is chosen", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_INIT,
      payload: payload(null, [
        twoNotes[0],
        {
          ...twoNotes[1],
          occurrences: [
            { sourcePath: "a.md", lineNumber: 3, rawTarget: "./gone.pdf" },
            { sourcePath: "b.md", lineNumber: 9, rawTarget: "./gone.pdf" },
          ],
        },
      ]),
    });
    graph.dispatchEvent(
      new CustomEvent("node-click", { detail: "/ws::missing:file:gone.pdf" }),
    );
    byText("Fix link")?.click();
    const menu = document.querySelector<HTMLElement>('[role="menu"]');
    expect(menu?.getAttribute("aria-label")).toBe(
      "Links to gone.pdf (missing)",
    );
    expect(menu?.textContent).toContain("Linked from 2 places");
    const items = Array.from(
      menu?.querySelectorAll<HTMLElement>(".ui-menu-item") ?? [],
    );
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      "a.md:3",
      "b.md:9",
    ]);
    items[1].click();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_JUMP_TO_LOCATION,
      payload: { workspacePath: "/ws", path: "b.md", lineNumber: 9 },
    });
  });
});
