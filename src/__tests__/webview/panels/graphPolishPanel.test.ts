/** @jest-environment jsdom */
/**
 * Spec 143 in the graph webview chrome (jsdom): Labels control (AC4), one
 * floating toolbar (AC6), Create note on a missing node (AC11).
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
  settings?: { labels?: string } & Record<string, unknown>;
  zoomBy: jest.Mock;
  fitView: jest.Mock;
  resetView: jest.Mock;
  replayEntrance: jest.Mock;
  refreshTheme: jest.Mock;
  exportImage: jest.Mock;
  focusNode: jest.Mock;
  selectNote: jest.Mock;
  previewGroupMatchCount: jest.Mock;
  groupValueOptions: jest.Mock;
  hoveredNodeId: jest.Mock;
  selectedIds: jest.Mock;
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
  graph.replayEntrance = jest.fn();
  graph.refreshTheme = jest.fn();
  graph.exportImage = jest.fn(() => "data:image/png;base64,AAAA");
  graph.focusNode = jest.fn();
  graph.selectNote = jest.fn();
  graph.previewGroupMatchCount = jest.fn(() => 0);
  graph.groupValueOptions = jest.fn(() => []);
  graph.hoveredNodeId = jest.fn(() => null);
  graph.selectedIds = jest.fn(() => []);
  (globalThis as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi =
    () => ({ postMessage: (m: never) => posted.push(m) });
  await jest.isolateModulesAsync(async () => {
    await import("../../../webview/graph-panel/graphWebview");
  });
  return graph;
}

const MISSING_ID = "/ws::missing:note:q3-plan";
const nodes = (
  occurrences: Array<{ sourcePath: string; lineNumber: number }>,
) => [
  {
    nodeId: "/ws::a.md",
    title: "Alpha",
    kind: "resolved",
    isActive: false,
    uri: "file:///ws/a.md",
    workspacePath: "/ws",
  },
  {
    nodeId: MISSING_ID,
    title: "q3-plan",
    kind: "unresolved",
    isActive: false,
    workspacePath: "/ws",
    isMissing: true,
    occurrences: occurrences.map((o) => ({ ...o, rawTarget: "q3-plan" })),
  },
];

const init = (n: unknown[]) =>
  sendToWebview({
    type: MessageType.GRAPH_INIT,
    payload: {
      reason: "panel_opened",
      graph: { nodes: n, edges: [] },
      activeUri: null,
      emptyState: null,
    },
  });

const byText = (text: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      "button, [role='menuitem'], .ui-menu-item",
    ),
  ).find((e) => e.textContent?.trim() === text && !e.closest("[hidden]"));

const labelsGroup = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      '#graphSettingsSheet [role="radiogroup"]',
    ),
  ).find((g) => /labels/i.test(g.getAttribute("aria-label") ?? ""));

beforeEach(() => {
  posted.length = 0;
});

describe("labels control", () => {
  it("is a Hover | Zoom | Always segmented control in the sheet, Zoom by default", async () => {
    await loadGraphWebview();
    document.getElementById("graphSettingsToggle")?.click();
    const group = labelsGroup();
    expect(group).toBeDefined();
    const radios = Array.from(
      group!.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );
    expect(radios.map((r) => r.textContent)).toEqual([
      "Hover",
      "Zoom",
      "Always",
    ]);
    expect(radios[1].getAttribute("aria-checked")).toBe("true");
  });

  it("choosing Always applies to the canvas and saves per workspace", async () => {
    jest.useFakeTimers();
    try {
      const graph = await loadGraphWebview();
      document.getElementById("graphSettingsToggle")?.click();
      const always = Array.from(
        labelsGroup()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ??
          [],
      ).find((r) => r.textContent === "Always");
      always?.click();
      expect(graph.settings?.labels).toBe("always");
      jest.advanceTimersByTime(400);
      const saves = posted.filter(
        (m) => m.type === MessageType.GRAPH_SETTINGS_SAVE,
      );
      expect(
        (saves[saves.length - 1].payload as { settings: { labels: string } })
          .settings.labels,
      ).toBe("always");
    } finally {
      jest.useRealTimers();
    }
  });

  it("restores a saved labels mode", async () => {
    const graph = await loadGraphWebview();
    sendToWebview({
      type: MessageType.GRAPH_SETTINGS_RESTORE,
      payload: { settings: { ...defaultGraphSettings(), labels: "hover" } },
    });
    expect(graph.settings?.labels).toBe("hover");
    document.getElementById("graphSettingsToggle")?.click();
    const checked = Array.from(
      labelsGroup()?.querySelectorAll('[role="radio"][aria-checked="true"]') ??
        [],
    );
    expect(checked.map((r) => r.textContent)).toEqual(["Hover"]);
  });
});

describe("one floating toolbar", () => {
  it("holds zoom, percentage readout, Fit, Reset and the Links/Folders and 2D/3D switches", async () => {
    await loadGraphWebview();
    const toolbars = document.querySelectorAll('[role="toolbar"]');
    expect(toolbars).toHaveLength(1);
    const bar = toolbars[0];
    const labels = Array.from(bar.querySelectorAll("button")).map((b) =>
      b.getAttribute("aria-label"),
    );
    for (const name of [
      "Zoom out",
      "Zoom in",
      "Fit graph to view",
      "Reset view",
    ]) {
      expect(labels).toContain(name);
    }
    expect(bar.querySelector("#graphZoomReadout")).not.toBeNull();
    expect(bar.querySelector("#graphExportPng")).toBeNull();
    expect(bar.querySelector("#graphSettingsToggle")).toBeNull();
    expect(
      bar.querySelector(
        '[role="radiogroup"][aria-label="Graph view: 2D or 3D"]',
      ),
    ).not.toBeNull();
  });

  it("drops the separate View pill", async () => {
    await loadGraphWebview();
    expect(document.querySelector(".graph-view-mode-label")).toBeNull();
    expect(
      document
        .querySelector('[role="radiogroup"][aria-label="Graph view: 2D or 3D"]')
        ?.closest('[role="toolbar"]') ?? null,
    ).not.toBeNull();
  });

  it("the header Settings button toggles the sheet", async () => {
    await loadGraphWebview();
    document.getElementById("graphSettingsToggle")?.click();
    expect(document.getElementById("graphSettingsSheet")?.hidden).toBe(false);
  });
});

describe("Reduced motion and Refresh (spec 221)", () => {
  it("offers the persisted Reduced motion checkbox in the settings sheet", async () => {
    const graph = await loadGraphWebview();
    document.getElementById("graphSettingsToggle")?.click();
    const label = Array.from(
      document.querySelectorAll<HTMLElement>("#graphSettingsSheet label"),
    ).find((el) => el.textContent?.trim() === "Reduced motion");
    expect(label).toBeDefined();
    const input = label?.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(input?.checked).toBe(false);
    input!.checked = true;
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(
      (graph.settings as { display?: { reducedMotion?: boolean } }).display
        ?.reducedMotion,
    ).toBe(true);
  });

  it("shows Refresh in 2D only and triggers replayEntrance", async () => {
    const graph = await loadGraphWebview();
    const replay = document.getElementById("graphReplayEntrance");
    expect(replay).not.toBeNull();
    expect(replay?.textContent?.trim()).toBe("Refresh");
    expect(replay?.getAttribute("title")).toBe("Refresh the graph");
    expect(replay?.hidden).toBe(false);
    replay?.click();
    expect(graph.replayEntrance).toHaveBeenCalled();
    const threeD = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[role="radiogroup"][aria-label="Graph view: 2D or 3D"] [role="radio"]',
      ),
    ).find((el) => el.textContent?.trim() === "3D");
    threeD?.click();
    expect(replay?.hidden).toBe(true);
  });

  it("maps the Link spark flow control onto linkFlow and keeps Folders/2D/3D without prototype toasts", async () => {
    const graph = await loadGraphWebview();
    document.getElementById("graphSettingsToggle")?.click();
    const label = Array.from(
      document.querySelectorAll<HTMLElement>("#graphSettingsSheet label"),
    ).find((el) => el.textContent?.trim() === "Link spark flow");
    expect(label).toBeDefined();
    const select =
      label?.parentElement?.querySelector<HTMLSelectElement>("select");
    expect(select).not.toBeNull();
    expect(Array.from(select!.options).map((option) => option.value)).toEqual([
      "forward",
      "reverse",
      "off",
    ]);
    select!.value = "off";
    select!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(
      (graph.settings as { display?: { linkFlow?: string } } | undefined)
        ?.display?.linkFlow,
    ).toBe("off");

    const folders = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[role="radiogroup"] button[role="radio"]',
      ),
    ).find((el) => el.textContent?.trim() === "Folders");
    folders?.click();
    expect(
      (graph.settings as { structure?: string } | undefined)?.structure,
    ).toBe("folders");
    expect(document.body.textContent ?? "").not.toMatch(
      /stays as shipped|prototype toast/i,
    );
  });

  it("re-renders the legend when a Flow theme change refreshes the graph", async () => {
    const graph = await loadGraphWebview();
    graph.dispatchEvent(
      new CustomEvent("visible-graph-change", {
        detail: {
          nodes: [
            {
              id: "/ws::a.md",
              title: "Alpha",
              type: "note",
              properties: {},
              tags: [],
            },
          ],
          linkCount: 0,
          totalNodeCount: 1,
          groupCounts: {},
          legend: [
            {
              key: "type:note",
              label: "Notes",
              color: "rgb(1, 1, 1)",
              count: 1,
            },
          ],
        },
      }),
    );
    expect(
      document
        .querySelector("#graphLegend .graph-swatch")
        ?.getAttribute("data-color"),
    ).toBe("rgb(1, 1, 1)");
    graph.refreshTheme.mockImplementation(() => {
      graph.dispatchEvent(
        new CustomEvent("visible-graph-change", {
          detail: {
            nodes: [
              {
                id: "/ws::a.md",
                title: "Alpha",
                type: "note",
                properties: {},
                tags: [],
              },
            ],
            linkCount: 0,
            totalNodeCount: 1,
            groupCounts: {},
            legend: [
              {
                key: "type:note",
                label: "Notes",
                color: "rgb(9, 8, 7)",
                count: 1,
              },
            ],
          },
        }),
      );
    });
    sendToWebview({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "light",
      preset: "rose-lumiere",
    });
    expect(graph.refreshTheme).toHaveBeenCalled();
    expect(
      document
        .querySelector("#graphLegend .graph-swatch")
        ?.getAttribute("data-color"),
    ).toBe("rgb(9, 8, 7)");
  });
});

describe("Missing node click and Create note", () => {
  it("focuses a missing node without a panel and offers Create note in the issues tray", async () => {
    const graph = await loadGraphWebview();
    init(
      nodes([
        { sourcePath: "a.md", lineNumber: 3 },
        { sourcePath: "b.md", lineNumber: 9 },
      ]),
    );
    graph.dispatchEvent(new CustomEvent("node-click", { detail: MISSING_ID }));
    expect(document.getElementById("graphDetailCard")).toBeNull();
    expect(posted.some((m) => m.type === MessageType.GRAPH_OPEN_NOTE)).toBe(
      false,
    );
    expect(posted.some((m) => m.type === MessageType.GRAPH_CREATE_NOTE)).toBe(
      false,
    );
    const chip = document.getElementById("graphFocusStatus") as HTMLElement;
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toContain("Focused: q3-plan (missing)");

    document.getElementById("graphIssuesToggle")?.click();
    expect(
      (document.getElementById("graphIssuesTray") as HTMLElement).hidden,
    ).toBe(false);
    const create = byText("Create note");
    expect(create).toBeDefined();
    create?.click();
    const sent = posted.find((m) => m.type === "graph.createNote");
    expect(sent).toBeDefined();
    expect(JSON.stringify(sent?.payload)).toContain("q3-plan");
    expect((sent?.payload as { workspacePath?: string }).workspacePath).toBe(
      "/ws",
    );
  });

  it("opens a resolved note directly and does not create one", async () => {
    const graph = await loadGraphWebview();
    init(nodes([{ sourcePath: "a.md", lineNumber: 3 }]));
    graph.dispatchEvent(new CustomEvent("node-click", { detail: "/ws::a.md" }));
    expect(document.getElementById("graphDetailCard")).toBeNull();
    expect(posted).toContainEqual({
      type: MessageType.GRAPH_OPEN_NOTE,
      payload: { uri: "file:///ws/a.md" },
    });
    expect(byText("Create note")).toBeUndefined();
    expect(posted.some((m) => m.type === "graph.createNote")).toBe(false);
  });
});

describe("message contract", () => {
  it("graph.createNote is a registered MessageType", () => {
    expect((MessageType as Record<string, string>).GRAPH_CREATE_NOTE).toBe(
      "graph.createNote",
    );
  });
});
