/**
 * Diagram viewer tabs (spec 170, widened in spec 215): a pan/zoom/scroll view
 * of one diagram drawing, opened beside the note. Inline source diagrams
 * (Mermaid, OpenFlowKit, D2, Graphviz DOT) can flip to an editable source pane
 * with live preview and Apply to note (relayed to the owning editor webview);
 * linked files offer Open editor. Opening the same diagram again refreshes and
 * reveals its tab.
 */

import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { logWarn, logError } from "../core/logger";
import { postToWebview } from "../core/postToWebview";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
} from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import type { DiagramViewerKind } from "../shared/payloads/diagramViewerPayloads";
import { toErrorMessage } from "../shared/errorUtils";
import { openCliDiagramDocs, replyCliDiagramRender } from "./cliDiagramHost";
import { openFlowPanel, type FlowPanelMessage } from "./flowPanel";
import { getNonce, webviewHtml } from "./webviewShell";

export const DIAGRAM_VIEWER_VIEW_TYPE = "flow.diagramViewer";

const KIND_LABEL: Record<DiagramViewerKind, string> = {
  mermaid: "Mermaid",
  ofk: "OpenFlowKit",
  d2: "D2",
  dot: "Graphviz DOT",
  bpmn: "BPMN",
  dmn: "DMN",
};

export interface DiagramViewerRequest {
  documentUri: vscode.Uri;
  kind: DiagramViewerKind;
  index: number;
  svg: string;
  source?: string;
  filePath?: string;
  editorLabel?: string;
  editorWebview?: vscode.Webview;
}

interface ViewerEntry {
  panel: vscode.WebviewPanel;
  editorWebview?: vscode.Webview;
  documentUri: vscode.Uri;
  kind: DiagramViewerKind;
  index: number;
}

const EDITABLE_KINDS: ReadonlySet<string> = new Set([
  "mermaid",
  "ofk",
  "d2",
  "dot",
]);

const panels = new Map<string, ViewerEntry>();

/** Test hook: forget open tabs. */
export function resetDiagramViewers(): void {
  panels.clear();
}

export function diagramViewerTitle(
  kind: DiagramViewerKind,
  index: number,
  documentUri: vscode.Uri,
): string {
  return `${KIND_LABEL[kind]} ${index} \u00b7 ${path.basename(documentUri.path)}`;
}

export function buildDiagramViewerHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: {
    title: string;
    fileName: string;
    svg: string;
    kind: DiagramViewerKind;
    index: number;
    source?: string;
    filePath?: string;
    editorLabel?: string;
  },
  theme: string,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const cspSource = webview.cspSource;
  const payload = { ...init, theme: toFlowThemeMode(theme) };
  const assets = ["webview.css", "diagram-viewer.css"];
  // Mermaid's live preview in the source pane renders with the dist global.
  if (init.kind === "mermaid" && init.source !== undefined) {
    assets.push("mermaid.min.js");
  }
  assets.push("diagram-viewer.js");

  return webviewHtml({
    webview,
    title: init.title,
    extensionUri,
    assets,
    init: { global: "FLOW_DIAGRAM_VIEWER_INIT", data: payload },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource],
      images: ["data:"],
      fonts: ["data:"],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}

function engineGetter(extensionUri: vscode.Uri): () => OfkEngine {
  let engine: OfkEngine | null = null;
  return () => {
    engine ??= loadOfkEngine(
      path.join(extensionUri.fsPath, "dist", "side-bundles"),
    );
    return engine;
  };
}

async function handleViewerMessage(
  entry: ViewerEntry,
  getEngine: () => OfkEngine,
  message: FlowPanelMessage,
): Promise<void> {
  const type = message.type;
  if (type === MessageType.OFK_RENDER) {
    const requestId =
      typeof message.requestId === "string" ? message.requestId : "";
    const source = typeof message.source === "string" ? message.source : "";
    const view = typeof message.view === "string" ? message.view : null;
    const theme = message.theme === "dark" ? "dark" : "light";
    let result;
    try {
      result = await getEngine().render(source, { view, theme });
    } catch (error) {
      result = {
        svg: null,
        family: "",
        views: [],
        view: null,
        problems: [],
        unavailable: toErrorMessage(error),
      };
    }
    await postToWebview(entry.panel.webview, MessageType.OFK_RENDERED, {
      requestId,
      result,
    });
    return;
  }
  if (type === MessageType.CLI_DIAGRAM_RENDER) {
    const formatId =
      typeof message.formatId === "string" ? message.formatId : "";
    const source = typeof message.source === "string" ? message.source : "";
    const requestId =
      typeof message.requestId === "string" ? message.requestId : "";
    if (!formatId || !requestId) return;
    await replyCliDiagramRender(
      entry.panel.webview,
      formatId,
      source,
      requestId,
      message.recheck === true,
    );
    return;
  }
  if (type === MessageType.CLI_DIAGRAM_OPEN_DOCS) {
    await openCliDiagramDocs(
      typeof message.formatId === "string" ? message.formatId : "",
    );
    return;
  }
  if (type === MessageType.DIAGRAM_VIEWER_APPLY) {
    const kind = message.kind;
    const index = message.index;
    const source = message.source;
    const expectedSource = message.expectedSource;
    if (
      typeof kind !== "string" ||
      !EDITABLE_KINDS.has(kind) ||
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 1 ||
      typeof source !== "string" ||
      (expectedSource !== undefined && typeof expectedSource !== "string")
    ) {
      return;
    }
    if (!entry.editorWebview) {
      logWarn(
        "[Diagram viewer]",
        "Apply to note ignored: the note editor that opened this viewer is gone.",
      );
      await postToWebview(
        entry.panel.webview,
        MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
        { kind: kind as DiagramViewerKind, index, ok: false },
      );
      return;
    }
    try {
      await postToWebview(
        entry.editorWebview,
        MessageType.DIAGRAM_VIEWER_APPLY,
        {
          kind: kind as DiagramViewerKind,
          index,
          source,
          ...(typeof expectedSource === "string" ? { expectedSource } : {}),
        },
      );
    } catch (error) {
      logError(
        "[Diagram viewer]",
        `Apply to note failed: ${toErrorMessage(error)}`,
      );
      await postToWebview(
        entry.panel.webview,
        MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
        { kind: kind as DiagramViewerKind, index, ok: false },
      );
    }
  }
}

/** Relay an editor webview's Apply to note result back to its viewer tab. */
export function notifyDiagramViewerApplyResult(
  documentUri: vscode.Uri,
  kind: string,
  index: number,
  ok: boolean,
): void {
  for (const entry of panels.values()) {
    if (
      entry.documentUri.toString() !== documentUri.toString() ||
      entry.kind !== kind ||
      entry.index !== index
    ) {
      continue;
    }
    void postToWebview(
      entry.panel.webview,
      MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
      { kind: kind as DiagramViewerKind, index, ok },
    );
  }
}

export function openDiagramViewer(
  extensionUri: vscode.Uri,
  req: DiagramViewerRequest,
): void {
  // Inline fences and linked files of the same kind both count from 1; the
  // file path keeps their tabs distinct.
  const key = `${req.documentUri.toString()}#${req.kind}-${req.index}${req.filePath ? `:${req.filePath}` : ""}`;
  const title = diagramViewerTitle(req.kind, req.index, req.documentUri);
  const init = {
    title: `${KIND_LABEL[req.kind]} diagram ${req.index}`,
    fileName: path.basename(req.documentUri.path),
    svg: req.svg,
    kind: req.kind,
    index: req.index,
    ...(req.source !== undefined ? { source: req.source } : {}),
    ...(req.filePath ? { filePath: req.filePath } : {}),
    ...(req.editorLabel ? { editorLabel: req.editorLabel } : {}),
  };
  const { theme, themePreset } = getExtensionConfig();
  const getEngine = engineGetter(extensionUri);

  const existing = panels.get(key);
  if (existing) {
    existing.editorWebview = req.editorWebview;
    existing.panel.title = title;
    existing.panel.webview.html = buildDiagramViewerHtml(
      existing.panel.webview,
      extensionUri,
      init,
      theme,
      themePreset,
    );
    existing.panel.reveal(undefined, false);
    return;
  }

  const entry: ViewerEntry = {
    panel: undefined as unknown as vscode.WebviewPanel,
    editorWebview: req.editorWebview,
    documentUri: req.documentUri,
    kind: req.kind,
    index: req.index,
  };
  const panel = openFlowPanel(
    DIAGRAM_VIEWER_VIEW_TYPE,
    title,
    { viewColumn: vscode.ViewColumn.Active, preserveFocus: false },
    extensionUri,
    {
      document: { uri: req.documentUri },
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist")],
      onMessage: (message) => handleViewerMessage(entry, getEngine, message),
    },
  );
  entry.panel = panel;
  panels.set(key, entry);
  panel.onDidDispose(() => {
    if (panels.get(key) === entry) panels.delete(key);
  });
  panel.webview.html = buildDiagramViewerHtml(
    panel.webview,
    extensionUri,
    init,
    theme,
    themePreset,
  );
}
