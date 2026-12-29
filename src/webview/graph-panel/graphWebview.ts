import "../shared/codicons.css";
import "../shared/fonts.css";
import "./graphWebview.generated.css";
import "./foam/foam-graph";
import { MessageType } from "../../shared/messageTypes";
import type {
  GraphContractEdge,
  GraphContractNode,
  GraphContractPayload,
  GraphHostToWebviewMessage,
  GraphWebviewToHostMessage,
} from "../../shared/messageTypes";
import type { GraphData, NodeInfo } from "./foam/protocol";
import type { FoamGraph, VisibleGraphChangeDetail } from "./foam/foam-graph";
import { readGraphPalette } from "./foam/lib/palette";
import { getCSSVar } from "./foam/lib/defaults";
import {
  missingNodeClickAction,
  resolveNodeType,
  duplicateTitleLabels,
  type GraphJumpTarget,
} from "./graphWebviewHelpers";
import {
  createSettingsSaver,
  defaultGraphSettings,
  normalizeGraphSettings,
  type GraphViewSettings,
} from "./graphSettings";
import { formatGraphCounts } from "./graphFind";
import {
  GRAPH_ACTION_LABELS,
  graphStatusFor,
  showsGraphCounts,
  type GraphPhase,
  type GraphStatusAction,
} from "./graphStatus";
import {
  createGraphSettingsSheet,
  type GraphSheetStats,
} from "./graphSettingsSheet";
import { createGraphSearchBox } from "./graphSearchBox";
import {
  createGraphDetailCard,
  type GraphDetailCardHandle,
} from "./graphDetailCard";
import { createGraphIssuesTray } from "./graphIssuesTray";
import {
  graphIssues,
  graphNodeDetails,
  type GraphIssue,
  type GraphNodeDetails,
} from "./graphDetails";
import { initFlowTheme, onFlowThemeChange } from "../shared/flowTheme";
import { createPanelShell } from "../core/uiDomPanels";
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";
import { createPanelStatus } from "../core/uiDomFields";
import { createGraphLegend } from "./graphLegend";
import { createGraphToolbar } from "./graphToolbar";
import { buildFolderGraph } from "./foam/lib/folder-graph";
import { openMenu, type MenuEntry } from "../core/uiDomOverlays";
import { getVscodeApi } from "../utils/vscodeApi";

// The Knowledge Graph always stays in dark mode, while following the active
// Flow theme preset's colors for its canvas, chrome and status bar.
initFlowTheme("dark", { lockToDark: true });

const vscode = getVscodeApi();
if (vscode) window.vscode = vscode as NonNullable<Window["vscode"]>;
const post = (message: GraphWebviewToHostMessage): void =>
  vscode?.postMessage(message);
const graphElement = document.querySelector("foam-graph") as FoamGraph | null;
if (!graphElement) throw new Error("Missing foam-graph element");
const graph: FoamGraph = graphElement;

onFlowThemeChange(() => {
  if (typeof graph.refreshTheme === "function") graph.refreshTheme();
});

// ── State ─────────────────────────────────────────────────────────────────

let settings: GraphViewSettings = defaultGraphSettings();
let phase: GraphPhase = { kind: "loading" };
let groupLocked = true;
let lastPayload: GraphContractPayload | null = null;
let visible: VisibleGraphChangeDetail | null = null;
let selectedNodeId: string | null = null;
let lockedTitle: string | null = null;
let issuesOpen = false;
let engineError: string | null = null;
let displayLabels = new Map<string, string>();
let lastPointer = { x: 20, y: 80 };

const saver = createSettingsSaver((next) =>
  post({ type: MessageType.GRAPH_SETTINGS_SAVE, payload: { settings: next } }),
);
window.addEventListener("pagehide", () => saver.flush());

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function jumpTo(target: GraphJumpTarget): void {
  post({ type: MessageType.GRAPH_JUMP_TO_LOCATION, payload: target });
}

// ── Header: search, counts, focus status, actions ─────────────────────────

const searchBox = createGraphSearchBox({
  onResults(query, results) {
    graph.searchMatchIds = query.trim()
      ? new Set(results.map((r) => r.id))
      : null;
  },
  onFocusResult(result) {
    graph.focusNode(result.id);
  },
});

const statusLine = el("span", "graph-status-text");
statusLine.id = "statusLine";
statusLine.hidden = true;

const focusStatus = el("span", "graph-focus-status");
focusStatus.id = "graphFocusStatus";
focusStatus.setAttribute("role", "status");
focusStatus.hidden = true;

const exportButton = createIconButton({
  icon: "export",
  label: "Export as PNG",
  size: "sm",
  onClick: () => exportImage(),
});
exportButton.id = "graphExportPng";

function settingsButton(): HTMLButtonElement {
  const btn = createIconButton({
    icon: "settings-gear",
    label: "Graph settings",
    size: "sm",
    pressed: settings.sheetOpen,
    onClick: () => setSheetOpen(!settings.sheetOpen),
  });
  btn.id = "graphSettingsToggle";
  btn.setAttribute("aria-expanded", String(settings.sheetOpen));
  btn.setAttribute("aria-controls", "graphSettingsSheet");
  return btn;
}

function issuesButton(): HTMLButtonElement {
  const count = graphIssues(lastPayload).length;
  const btn = createIconButton({
    icon: "warning",
    label: count > 0 ? `Link health issues (${count})` : "Link health issues",
    size: "sm",
    pressed: issuesOpen,
    onClick: () => setIssuesOpen(!issuesOpen),
  });
  btn.id = "graphIssuesToggle";
  btn.title =
    count === 1 ? "1 link health issue" : `${count} link health issues`;
  return btn;
}

let settingsToggle = settingsButton();
let issuesToggle = issuesButton();

const toolbar = createGraphToolbar({
  graph,
  getSettings: () => settings,
  onSettingsChange: (next) => updateSettings(next),
  onReset: () => {
    if (searchBox.input.value) searchBox.clear();
    graph.resetView();
  },
});

const canvasTools = el("div", "graph-canvas-tools");
canvasTools.append(toolbar.el);

const legend = createGraphLegend();

// ── Settings sheet, detail card, issues tray ───────────────────────────────

const sheet = createGraphSettingsSheet({
  settings,
  paletteColors: () => readGraphPalette(getCSSVar).categorical,
  onChange: (next) => updateSettings(next),
  onClose: () => setSheetOpen(false),
  previewMatchCount: (property, value) =>
    graph.previewGroupMatchCount(property, value),
  valueOptions: (property) => graph.groupValueOptions(property),
});
sheet.el.id = "graphSettingsSheet";

const detailCard: GraphDetailCardHandle = createGraphDetailCard({
  onOpenNote(details) {
    if (details.uri) {
      post({
        type: MessageType.GRAPH_OPEN_NOTE,
        payload: { uri: details.uri },
      });
    }
  },
  onLocalGraph(details) {
    updateSettings(
      normalizeGraphSettings({
        ...settings,
        display: { ...settings.display, localGraph: true },
      }),
    );
    graph.focusNode(details.nodeId);
  },
  onShowIssues() {
    setIssuesOpen(true);
  },
  onFixLink(details) {
    fixMissingLink(details);
  },
  onCreateNote(details) {
    if (details.workspacePath && details.creatableTarget) {
      post({
        type: MessageType.GRAPH_CREATE_NOTE,
        payload: {
          workspacePath: details.workspacePath,
          target: details.creatableTarget,
        },
      });
    }
  },
  onRefocusNode(nodeId) {
    graph.focusNode(nodeId);
  },
});

const issuesTray = createGraphIssuesTray({
  onFocusNode(nodeId) {
    graph.focusNode(nodeId);
  },
  onFixLink(issue) {
    openIssueSource(issue);
  },
  onCreateNote(issue) {
    post({
      type: MessageType.GRAPH_CREATE_NOTE,
      payload: {
        workspacePath: issue.workspacePath,
        target: issue.targetTitle,
      },
    });
  },
  onOpenSource(issue) {
    openIssueSource(issue);
  },
  onOpenAllIssues() {
    post({ type: MessageType.GRAPH_OPEN_ISSUES });
  },
  onClose() {
    setIssuesOpen(false);
  },
});

function openIssueSource(issue: GraphIssue): void {
  jumpTo({
    workspacePath: issue.workspacePath,
    path: issue.sourcePath,
    lineNumber: issue.lineNumber,
  });
}

function fixMissingLink(details: GraphNodeDetails): void {
  const action = missingNodeClickAction(
    details.workspacePath,
    details.occurrences,
  );
  if (action.kind === "jump") {
    jumpTo(action.target);
    return;
  }
  if (action.kind !== "list") return;
  const entries: MenuEntry[] = [
    {
      type: "label",
      label:
        action.items.length === 1
          ? "Linked from 1 place"
          : `Linked from ${action.items.length} places`,
    },
    ...action.items.map((item): MenuEntry => ({
      type: "item",
      label: item.label,
      icon: "go-to-file",
      onSelect: () => jumpTo(item.target),
    })),
  ];
  openMenu(lastPointer, entries, {
    label: `Links to ${details.title} (missing)`,
    keepOrder: true,
  });
}

// ── Layout ────────────────────────────────────────────────────────────────

const stage = el("div", "graph-stage");
stage.append(graph, canvasTools, legend.el);

const layout = el("div", "graph-layout");
layout.append(stage, detailCard.el, issuesTray.el, sheet.el);

// Esc inside the sheet (or on its toggle) closes it and returns focus to the
// Settings button; it stops here so the canvas does not also fit the view.
layout.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !settings.sheetOpen) return;
  const target = event.target as Node | null;
  if (!target || !(sheet.el.contains(target) || target === settingsToggle)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  setSheetOpen(false);
});

const overflowEntries = (): MenuEntry[] => [
  {
    type: "item",
    id: "graph.groupLock",
    label: groupLocked ? "Unlock editor group" : "Lock editor group",
    icon: groupLocked ? "unlock" : "lock",
    onSelect: () =>
      post({
        type: MessageType.GRAPH_SET_GROUP_LOCK,
        payload: { locked: !groupLocked },
      }),
  },
];

const shell = createPanelShell({
  title: "Graph",
  primary: [searchBox.el, statusLine, focusStatus],
  export: exportButton,
  overflow: overflowEntries(),
  actions: [settingsToggle, issuesToggle],
  body: layout,
  status: null,
  showThemeControls: false,
});
shell.el.classList.add("graph-panel");
document.getElementById("graphRoot")?.append(shell.el);

// Global Mod+F focuses the graph search; F/0 stay canvas-only.
window.addEventListener("keydown", (event) => {
  if (
    event.key.toLowerCase() === "f" &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey
  ) {
    event.preventDefault();
    searchBox.focus();
  }
});

// ── Rendering ─────────────────────────────────────────────────────────────

function runStatusAction(action: GraphStatusAction): void {
  switch (action) {
    case "retry":
      engineError = null;
      setPhase({ kind: "loading" });
      if (typeof graph.retry2DEngine === "function") graph.retry2DEngine();
      post({
        type: MessageType.GRAPH_REFRESH,
        payload: { reason: "user_requested" },
      });
      return;
    case "rebuild":
      setPhase({ kind: "rebuilding" });
      post({ type: MessageType.GRAPH_REBUILD_INDEX, payload: {} });
      return;
    case "showAll":
      updateSettings({
        ...settings,
        show: {
          tags: true,
          attachments: true,
          images: true,
          missingNotes: true,
        },
        display: { ...settings.display, localGraph: false },
      });
      sheet.setSettings(settings);
      return;
  }
}

function renderStatus(): void {
  const visibleCount = visible ? visible.nodes.length : null;
  const view = graphStatusFor(phase, visibleCount);
  if (!view) {
    shell.setStatus(null);
  } else {
    const [first, ...rest] = view.actions;
    const status = createPanelStatus({
      state: view.state,
      title: view.title,
      description: view.description,
      action: first
        ? {
            label: GRAPH_ACTION_LABELS[first],
            onClick: () => runStatusAction(first),
          }
        : undefined,
    });
    const actionRow = status.querySelector(".ui-panel-status-action");
    for (const action of rest) {
      actionRow?.append(
        createButton({
          label: GRAPH_ACTION_LABELS[action],
          variant: "ghost",
          size: "md",
          onClick: () => runStatusAction(action),
        }),
      );
    }
    shell.setStatus(status);
  }
  const counts = showsGraphCounts(phase, visibleCount);
  statusLine.hidden = !counts;
  statusLine.textContent =
    counts && visible
      ? formatGraphCounts(visible.nodes.length, visible.linkCount)
      : "";
  searchBox.setDisabled(!counts);
}

function setPhase(next: GraphPhase): void {
  phase = next;
  renderStatus();
}

function refreshSettingsToggle(): void {
  const hadFocus = document.activeElement === settingsToggle;
  const next = settingsButton();
  settingsToggle.replaceWith(next);
  settingsToggle = next;
  if (hadFocus) next.focus();
}

function refreshIssuesToggle(): void {
  const hadFocus = document.activeElement === issuesToggle;
  const next = issuesButton();
  issuesToggle.replaceWith(next);
  issuesToggle = next;
  if (hadFocus) next.focus();
}

function applyLayoutClasses(): void {
  layout.classList.toggle("sheet-open", settings.sheetOpen);
  layout.classList.toggle("issues-open", issuesOpen);
}

function setSheetOpen(open: boolean): void {
  updateSettings({ ...settings, sheetOpen: open });
  if (open) {
    sheet.setSettings(settings);
    sheet.el.querySelector<HTMLElement>(".ui-side-panel-close")?.focus();
  } else {
    settingsToggle.focus();
  }
}

function setIssuesOpen(open: boolean): void {
  issuesOpen = open;
  issuesTray.el.hidden = !open;
  applyLayoutClasses();
  renderIssues();
}

function renderIssues(): void {
  issuesTray.render(graphIssues(lastPayload));
  refreshIssuesToggle();
}

function renderDetail(): void {
  detailCard.render(graphNodeDetails(lastPayload, selectedNodeId));
}

function renderFocusStatus(): void {
  let label: string | null = lockedTitle;
  if (!label && settings.viewMode === "2d" && selectedNodeId) {
    label =
      graphNodeDetails(lastPayload, selectedNodeId)?.label ??
      visible?.nodes.find((node) => node.id === selectedNodeId)?.title ??
      null;
  }
  focusStatus.hidden = !label;
  focusStatus.replaceChildren(
    ...(label
      ? [
          createIcon("target", 14),
          el(
            "span",
            "graph-focus-status-text",
            `Focused: ${label} \u00b7 Esc to explore`,
          ),
        ]
      : []),
  );
}

/** Applies settings to the canvas and chrome, and schedules a save. */
function updateSettings(next: GraphViewSettings, persist = true): void {
  const restructure = next.structure !== settings.structure;
  settings = next;
  if (restructure && lastPayload) {
    graph.graphData = dataFor(lastPayload);
    window.setTimeout(() => graph.fitView(), 1_000);
  }
  sheet.sync(next);
  graph.settings = next;
  sheet.el.hidden = !next.sheetOpen;
  applyLayoutClasses();
  refreshSettingsToggle();
  toolbar.render(next);
  toolbar.applyRoving();
  renderFocusStatus();
  void graph.updateComplete.then(() => toolbar.updateReadout());
  if (persist) saver.schedule(next);
}

// ── Data ──────────────────────────────────────────────────────────────────

function toFoamGraph(
  nodes: readonly GraphContractNode[],
  edges: readonly GraphContractEdge[],
): GraphData {
  const nodeInfo: GraphData["nodeInfo"] = {};
  for (const node of nodes) {
    const type = resolveNodeType(node);
    const label = displayLabels.get(node.nodeId);
    const info: NodeInfo = {
      id: node.nodeId,
      type,
      title: node.title,
      ...(label ? { displayLabel: label } : {}),
      properties: {
        isMissing: type === "placeholder",
        isActive: node.isActive,
      },
      tags: (node.tags ?? []).map((t) => ({ label: t.label })),
    };
    nodeInfo[node.nodeId] = info;
  }
  return {
    nodeInfo,
    links: edges.map((edge) => ({
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      isResolved: edge.isResolved,
    })),
  };
}

/** The canvas data for the chosen structure: note links or the folder tree. */
function dataFor(payload: GraphContractPayload): GraphData {
  displayLabels = duplicateTitleLabels(payload.graph.nodes);
  const links = toFoamGraph(payload.graph.nodes, payload.graph.edges);
  return settings.structure === "folders"
    ? buildFolderGraph(payload.graph.nodes, links.nodeInfo)
    : links;
}

function sheetStats(payload: GraphContractPayload): GraphSheetStats {
  const typeCounts: Record<string, number> = {};
  for (const node of payload.graph.nodes) {
    const type = resolveNodeType(node);
    typeCounts[type] = (typeCounts[type] ?? 0) + 1;
  }
  return { typeCounts, groupCounts: visible?.groupCounts ?? {} };
}

function selectActiveNode(payload: GraphContractPayload): void {
  const activeNode = payload.activeUri
    ? payload.graph.nodes.find((node) => node.uri === payload.activeUri)
    : undefined;
  const nodeId = activeNode?.nodeId;
  if (!nodeId) return;
  void graph.updateComplete.then(() => graph.selectNote(nodeId));
}

function searchDataForVisible(): {
  nodes: Array<{
    id: string;
    title: string;
    displayLabel?: string;
    relativePath?: string;
    tags?: Array<{ label: string }>;
  }>;
  links: Array<{ source: string; target: string; context?: string }>;
} {
  if (!lastPayload || !visible) return { nodes: [], links: [] };
  const byId = new Map(lastPayload.graph.nodes.map((n) => [n.nodeId, n]));
  const visibleIds = new Set(visible.nodes.map((n) => n.id));
  const nodes = visible.nodes.map((v) => {
    const payloadNode = byId.get(v.id);
    const displayLabel = displayLabels.get(v.id) ?? v.displayLabel ?? undefined;
    return {
      id: v.id,
      title: v.title,
      ...(displayLabel ? { displayLabel } : {}),
      ...(payloadNode?.relativePath
        ? { relativePath: payloadNode.relativePath }
        : {}),
      tags: payloadNode?.tags ?? v.tags,
    };
  });
  const links = lastPayload.graph.edges
    .filter(
      (e) => visibleIds.has(e.sourceNodeId) && visibleIds.has(e.targetNodeId),
    )
    .map((e) => ({
      source: e.sourceNodeId,
      target: e.targetNodeId,
      ...(e.context || e.rawTarget
        ? { context: e.context ?? e.rawTarget }
        : {}),
    }));
  return { nodes, links };
}

// ── Export ────────────────────────────────────────────────────────────────

function exportImage(): void {
  const dataUrl = graph.exportImage();
  if (!dataUrl) return;
  post({ type: MessageType.GRAPH_EXPORT_IMAGE, payload: { dataUrl } });
}

// ── Events ────────────────────────────────────────────────────────────────

function errorText(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

window.addEventListener("error", (event) => {
  const message = event instanceof ErrorEvent ? event.message : String(event);
  setPhase({ kind: "error", message: `Graph runtime error: ${message}` });
});

window.addEventListener("unhandledrejection", (event) => {
  setPhase({
    kind: "error",
    message: `Graph unhandled rejection: ${errorText(event.reason)}`,
  });
});

window.addEventListener("message", (event) => {
  const message = event.data as GraphHostToWebviewMessage;

  switch (message.type) {
    case MessageType.GRAPH_INIT:
    case MessageType.GRAPH_UPDATE: {
      lastPayload = message.payload;
      graph.graphData = dataFor(message.payload);
      sheet.setStats(sheetStats(message.payload));
      renderIssues();
      if (engineError) setPhase({ kind: "error", message: engineError });
      else setPhase({ kind: "ready", payload: message.payload });
      void graph.updateComplete.then(() => selectActiveNode(message.payload));
      return;
    }
    case MessageType.GRAPH_ACTIVE_CHANGED: {
      const activeUri = message.payload.activeUri;
      if (!lastPayload) return;
      lastPayload.activeUri = activeUri;
      let activeId: string | null = null;
      for (const node of lastPayload.graph.nodes) {
        const isActive = !!activeUri && node.uri === activeUri;
        node.isActive = isActive;
        if (isActive) activeId = node.nodeId;
      }
      if (typeof graph.setActiveNode === "function") {
        graph.setActiveNode(activeId);
      }
      if (activeId) {
        void graph.updateComplete.then(() => graph.selectNote(activeId!));
      }
      return;
    }
    case MessageType.GRAPH_SETTINGS_RESTORE: {
      const restored = normalizeGraphSettings(message.payload.settings);
      updateSettings(restored, false);
      sheet.setSettings(restored);
      return;
    }
    case MessageType.GRAPH_GROUP_LOCK_STATE:
      groupLocked = message.payload.locked;
      shell.setOverflow(overflowEntries());
      return;
    case MessageType.GRAPH_SELECT_NODE: {
      const nodeId = message.payload.nodeId;
      void graph.updateComplete.then(() => graph.selectNote(nodeId));
      return;
    }
    case MessageType.GRAPH_ERROR:
      setPhase({
        kind: "error",
        message: message.payload.message || "Graph unavailable",
      });
      return;
  }
});

graph.addEventListener("visible-graph-change", (event) => {
  visible = (event as CustomEvent<VisibleGraphChangeDetail>).detail;
  legend.render(visible.legend);
  if (lastPayload) sheet.setStats(sheetStats(lastPayload));
  const visibleIds = new Set(visible.nodes.map((n) => n.id));
  if (selectedNodeId && !visibleIds.has(selectedNodeId)) {
    selectedNodeId = null;
  }
  renderDetail();
  renderFocusStatus();
  const searchData = searchDataForVisible();
  searchBox.setData(searchData.nodes, searchData.links);
  renderStatus();
});

graph.addEventListener("selection-change", (event) => {
  const detail = (event as CustomEvent<{ selectedIds: string[] }>).detail;
  selectedNodeId = detail.selectedIds[0] ?? null;
  renderDetail();
  renderFocusStatus();
});

graph.addEventListener("clear-focus", () => {
  if (searchBox.input.value) searchBox.clear();
});

graph.addEventListener("zoom-change", (event) => {
  const value = (event as CustomEvent<number>).detail;
  if (typeof value === "number") toolbar.updateReadout(value);
});

graph.addEventListener("canvas-engine-error", (event) => {
  const detail = (event as CustomEvent<{ message?: string }>).detail;
  engineError = detail?.message || "The 2D graph could not be loaded.";
  setPhase({ kind: "error", message: engineError });
});

graph.addEventListener("canvas-engine-ready", () => {
  if (!engineError) return;
  engineError = null;
  if (lastPayload && phase.kind === "error") {
    setPhase({ kind: "ready", payload: lastPayload });
  }
});

graph.addEventListener("lock-change", (event) => {
  const { locked, title } = (
    event as CustomEvent<{ locked: boolean; title?: string }>
  ).detail;
  lockedTitle = locked ? (title ?? "note") : null;
  renderFocusStatus();
});

// Selection opens the detail card; node-click is kept for direct/harness events.
graph.addEventListener("node-click", (event) => {
  selectedNodeId = (event as CustomEvent<string>).detail;
  renderDetail();
  renderFocusStatus();
});

stage.addEventListener(
  "pointerdown",
  (event) => {
    lastPointer = { x: event.clientX, y: event.clientY };
  },
  true,
);

updateSettings(settings, false);
renderStatus();
renderIssues();

post({
  type: MessageType.GRAPH_REFRESH,
  payload: { reason: "panel_opened" },
});
