/**
 * Inline text-diagram workbench tab (spec 170/215/276): one tab per inline
 * diagram showing the shared text-diagram workbench in split mode. Apply to
 * note writes the fence body directly from the host (independent of the note
 * webview) through the guarded, queued fence edit; Edit in IDE opens the note
 * at the fence beside it and live-syncs changes back into the preview.
 */

import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { logWarn } from "../core/logger";
import { postToWebview } from "../core/postToWebview";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
} from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import {
  diagramFormatById,
  diagramFormatLabel,
  isDiagramInlineEditableFormat,
} from "../shared/diagramFormats";
import type { DiagramFormatId } from "../shared/diagramRegistry.generated";
import { toErrorMessage } from "../shared/errorUtils";
import { findFenceForEdit } from "../shared/fenceLocate";
import { findFencedBlockRanges } from "../shared/markdownCodeRanges";
import { openCliDiagramDocs, replyCliDiagramRender } from "./cliDiagramHost";
import { applyFenceContent } from "./diagramFenceApply";
import { revisionOfText } from "./diagramFileDocumentSync";
import { openFlowPanel, type FlowPanelMessage } from "./flowPanel";
import { getNonce, webviewHtml } from "./webviewShell";

export const DIAGRAM_VIEWER_VIEW_TYPE = "flow.diagramViewer";

export interface DiagramViewerRequest {
  documentUri: vscode.Uri;
  kind: DiagramFormatId;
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
  kind: DiagramFormatId;
  index: number;
  source: string;
  disposeDocChange: vscode.Disposable;
}

const panels = new Map<string, ViewerEntry>();

/** Test hook: forget open tabs. */
export function resetDiagramViewers(): void {
  for (const entry of panels.values()) entry.disposeDocChange.dispose();
  panels.clear();
}

export function diagramViewerTitle(
  kind: DiagramFormatId,
  index: number,
  documentUri: vscode.Uri,
): string {
  return `${diagramFormatLabel(kind)} ${index} \u00b7 ${path.basename(documentUri.path)}`;
}

export function buildDiagramViewerHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: {
    title: string;
    fileName: string;
    svg: string;
    kind: DiagramFormatId;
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
  // Mermaid's live preview in the workbench renders with the dist global.
  if (
    diagramFormatById(init.kind)?.engine.adapter === "mermaid" &&
    init.source !== undefined
  ) {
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

function acceptedFences(kind: string): {
  fence: string;
  aliases: readonly string[];
} {
  const row = diagramFormatById(kind);
  return { fence: row?.fence ?? kind, aliases: row?.aliases ?? [] };
}

function fenceBlockAt(
  text: string,
  kind: DiagramIdLike,
  index: number,
): ReturnType<typeof findFencedBlockRanges>[number] | undefined {
  const { fence, aliases } = acceptedFences(kind);
  const accepted = new Set([fence, ...aliases].map((v) => v.toLowerCase()));
  return findFencedBlockRanges(text).filter((b) => accepted.has(b.lang))[
    index - 1
  ];
}

type DiagramIdLike = string;

async function applyInlineEdit(
  entry: ViewerEntry,
  source: string,
  expectedSource: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isDiagramInlineEditableFormat(entry.kind)) {
    return { ok: false, error: "This diagram cannot be applied to the note." };
  }
  try {
    const document = await vscode.workspace.openTextDocument(entry.documentUri);
    const result = await applyFenceContent(
      document,
      entry.kind,
      { index: entry.index, body: expectedSource },
      source,
    );
    if (result.ok) entry.source = source;
    return result;
  } catch (error) {
    return {
      ok: false,
      error: `The note could not be updated: ${toErrorMessage(error)}. Nothing was saved.`,
    };
  }
}

async function reloadInlineSource(entry: ViewerEntry): Promise<void> {
  try {
    const document = await vscode.workspace.openTextDocument(entry.documentUri);
    const block = fenceBlockAt(document.getText(), entry.kind, entry.index);
    if (!block) {
      await postToWebview(entry.panel.webview, MessageType.TEXT_DIAGRAM_SAVED, {
        ok: false,
        error: "This diagram is no longer in the note.",
      });
      return;
    }
    entry.source = block.body;
    await postToWebview(
      entry.panel.webview,
      MessageType.TEXT_DIAGRAM_DOCUMENT_UPDATE,
      { text: block.body, revision: revisionOfText(block.body) },
    );
  } catch (error) {
    await postToWebview(entry.panel.webview, MessageType.TEXT_DIAGRAM_SAVED, {
      ok: false,
      error: `The note could not be reloaded: ${toErrorMessage(error)}.`,
    });
  }
}

async function openSourceBeside(entry: ViewerEntry): Promise<void> {
  try {
    const document = await vscode.workspace.openTextDocument(entry.documentUri);
    const block =
      fenceBlockAt(document.getText(), entry.kind, entry.index) ??
      (() => {
        const { fence, aliases } = acceptedFences(entry.kind);
        return (
          findFenceForEdit(
            document.getText(),
            fence,
            entry.source,
            entry.index,
            aliases,
          ) ?? undefined
        );
      })();
    const position = new vscode.Position(block?.openLine ?? 0, 0);
    await vscode.commands.executeCommand(
      "vscode.openWith",
      entry.documentUri,
      "default",
      {
        viewColumn: vscode.ViewColumn.Beside,
        selection: new vscode.Range(position, position),
        preview: false,
      },
    );
  } catch (error) {
    logWarn("[Diagram viewer]", `Edit in IDE failed: ${toErrorMessage(error)}`);
  }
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
  if (type === MessageType.TEXT_DIAGRAM_OPEN_SOURCE) {
    await openSourceBeside(entry);
    return;
  }
  if (type === MessageType.TEXT_DIAGRAM_RELOAD) {
    await reloadInlineSource(entry);
    return;
  }
  if (
    type === MessageType.TEXT_DIAGRAM_SAVE ||
    type === MessageType.DIAGRAM_VIEWER_APPLY
  ) {
    const source =
      typeof message.source === "string" ? message.source : message.text;
    const expectedSource =
      typeof message.expectedSource === "string"
        ? message.expectedSource
        : entry.source;
    if (typeof source !== "string") return;
    if (
      type === MessageType.DIAGRAM_VIEWER_APPLY &&
      (typeof message.kind !== "string" ||
        !isDiagramInlineEditableFormat(message.kind) ||
        typeof message.index !== "number")
    ) {
      return;
    }
    const result = await applyInlineEdit(entry, source, expectedSource);
    await postToWebview(entry.panel.webview, MessageType.TEXT_DIAGRAM_SAVED, {
      ok: result.ok,
      ...(result.ok ? { savedText: source } : {}),
      ...(result.error ? { error: result.error } : {}),
    });
    if (type === MessageType.DIAGRAM_VIEWER_APPLY) {
      await postToWebview(
        entry.panel.webview,
        MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
        { kind: entry.kind, index: entry.index, ok: result.ok },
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
      { kind: kind as DiagramFormatId, index, ok },
    );
  }
}

export function openDiagramViewer(
  extensionUri: vscode.Uri,
  req: DiagramViewerRequest,
): void {
  const key = `${req.documentUri.toString()}#${req.kind}-${req.index}${req.filePath ? `:${req.filePath}` : ""}`;
  const title = diagramViewerTitle(req.kind, req.index, req.documentUri);
  const init = {
    title: `${diagramFormatLabel(req.kind)} diagram ${req.index}`,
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
    if (req.source !== undefined) existing.source = req.source;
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
    source: req.source ?? "",
    disposeDocChange: { dispose: () => undefined },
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
  const docChange = vscode.workspace.onDidChangeTextDocument((event) => {
    if (event.document.uri.toString() !== entry.documentUri.toString()) return;
    if (event.contentChanges.length === 0) return;
    const block = fenceBlockAt(
      event.document.getText(),
      entry.kind,
      entry.index,
    );
    if (!block) return;
    entry.source = block.body;
    void postToWebview(
      panel.webview,
      MessageType.TEXT_DIAGRAM_DOCUMENT_UPDATE,
      { text: block.body },
    );
  });
  entry.disposeDocChange = docChange;
  panels.set(key, entry);
  panel.onDidDispose(() => {
    docChange.dispose();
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
