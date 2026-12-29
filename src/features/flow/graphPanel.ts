import * as path from "path";
import * as vscode from "vscode";
import { eventBus } from "../../core/eventBus";
import {
  onDidActiveDocumentChange,
  onEditorFocused,
} from "../../core/activeWebview";
import { MessageType } from "../../shared/messageTypes";
import type {
  GraphContractPayload,
  GraphHostToWebviewMessage,
  GraphWebviewToHostMessage,
} from "../../shared/messageTypes";
import {
  buildScopedGraphPayload,
  type GraphProjectionContext,
} from "./graphProjection";
import { openFileAtLocation } from "../../core/openFileAtLocation";
import { logWarn } from "../../core/logger";
import { showError, showSuccessWithActions } from "../notifications";
import {
  createNoteFromTemplate,
  WriteToolError,
} from "../../core/graph/writeTools";
import type { GraphCreateNotePayload } from "../../shared/messageTypes";
import { getExtensionConfig } from "../../config/extensionConfig";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../../shared/flowThemeHtml";
import { graphEditorViewTypeFor } from "../../core/graph/graphFileTypes";
import { openFlowPanel } from "../../editor/flowPanel";
import { distAssetUri, getNonce, webviewHtml } from "../../editor/webviewShell";
import { webviewAssetVersion } from "../../editor/assetVersion";

const PANEL_ID = "flow.knowledgeGraphPanel";
const REBUILD_INDEX_COMMAND = "flow.knowledgeGraph.rebuildIndex";

/** workspaceState keys (spec 125, P-06/P-08): per-workspace, not in Settings. */
export const GRAPH_SETTINGS_STATE_KEY = "flow.graph.viewSettings";
export const GRAPH_GROUP_LOCK_STATE_KEY = "flow.graph.groupLocked";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";

let currentPanel: vscode.WebviewPanel | undefined;

export function __resetGraphPanelForTests(): void {
  currentPanel = undefined;
}

function post(
  panel: vscode.WebviewPanel,
  message: GraphHostToWebviewMessage,
): void {
  panel.webview.postMessage(message);
}

export function createGraphInitMessage(
  payload: GraphContractPayload,
): GraphHostToWebviewMessage {
  return {
    type: MessageType.GRAPH_INIT,
    payload,
  };
}

export function createGraphUpdateMessage(
  payload: GraphContractPayload,
): GraphHostToWebviewMessage {
  return {
    type: MessageType.GRAPH_UPDATE,
    payload,
  };
}

export function createGraphErrorMessage(
  message: string,
): GraphHostToWebviewMessage {
  return {
    type: MessageType.GRAPH_ERROR,
    payload: {
      message,
      recoverable: true,
    },
  };
}

function createGraphActiveChangedMessage(
  activeUri: string | null,
): GraphHostToWebviewMessage {
  return {
    type: MessageType.GRAPH_ACTIVE_CHANGED,
    payload: { activeUri },
  };
}

/**
 * Opens a graph node in the editor that matches its file type: Markdown in
 * the Flow editor, PDF/BPMN/spreadsheet/drawing files in their custom
 * editors, anything else in VS Code's default editor (P-08).
 */
export async function openGraphNode(
  uri: vscode.Uri,
  viewColumn: vscode.ViewColumn,
): Promise<void> {
  const options = { viewColumn, preview: false };
  const viewType = graphEditorViewTypeFor(uri.path);
  if (viewType) {
    await vscode.commands.executeCommand(
      "vscode.openWith",
      uri,
      viewType,
      options,
    );
    return;
  }
  await vscode.commands.executeCommand("vscode.open", uri, options);
}

/**
 * "Create note" on a missing node (spec 143): make the note from the default
 * template inside the workspace (never overwriting), then open it beside the
 * graph. Failures surface through the shared error toast.
 */
async function createNoteFromGraph(
  payload: GraphCreateNotePayload,
  openWorkspacePaths: string[],
  graphColumn: vscode.ViewColumn | undefined,
): Promise<void> {
  try {
    if (!openWorkspacePaths.includes(payload.workspacePath)) {
      throw new WriteToolError("That workspace is not open.");
    }
    const target = payload.target.trim();
    const result = createNoteFromTemplate(payload.workspacePath, {
      path: target,
    });
    const uri = vscode.Uri.file(path.join(payload.workspacePath, result.file));
    const otherEditor = vscode.window.visibleTextEditors.find(
      (e) => e.viewColumn !== undefined && e.viewColumn !== graphColumn,
    );
    await openGraphNode(uri, otherEditor?.viewColumn ?? vscode.ViewColumn.One);
  } catch (error) {
    void showError(error, "Could not create the note");
  }
}

/** Asks where to save the graph PNG and writes it. Returns the file, or undefined if cancelled/invalid. */
export async function exportGraphImage(
  dataUrl: string,
): Promise<vscode.Uri | undefined> {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    logWarn("graph", "Export ignored: not a PNG data URL");
    return undefined;
  }
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const target = await vscode.window.showSaveDialog({
    title: "Export graph as PNG",
    saveLabel: "Export",
    filters: { "PNG image": ["png"] },
    ...(folder
      ? { defaultUri: vscode.Uri.joinPath(folder, "knowledge-graph.png") }
      : {}),
  });
  if (!target) return undefined;
  try {
    const bytes = Buffer.from(
      dataUrl.slice(PNG_DATA_URL_PREFIX.length),
      "base64",
    );
    await vscode.workspace.fs.writeFile(target, bytes);
  } catch (error) {
    void showError(error, "Could not export the graph");
    return undefined;
  }
  const name = target.path.split("/").pop() ?? "image";
  void showSuccessWithActions(`Graph exported to ${name}`, "Open").then(
    (choice) => {
      if (choice === "Open") {
        void vscode.commands.executeCommand("vscode.open", target);
      }
    },
  );
  return target;
}

export function openGraphPanel(
  context: vscode.ExtensionContext,
  getProjectionContexts: () => GraphProjectionContext[],
  getOpenWorkspacePaths: () => string[],
): void {
  if (currentPanel) {
    currentPanel.reveal(vscode.ViewColumn.Beside);
    refreshGraphPayload(
      currentPanel,
      getProjectionContexts,
      getOpenWorkspacePaths,
      "panel_opened",
    );
    return;
  }

  // Try to find an empty tab group to reuse (from a previous graph viewer session)
  const emptyTabGroup = findEmptyTabGroup();
  const targetViewColumn = emptyTabGroup
    ? emptyTabGroup.viewColumn
    : vscode.ViewColumn.Beside;

  let handleMessage: (
    message: GraphWebviewToHostMessage | { type: string; path?: string },
  ) => Promise<void> = async () => {};
  const panel = openFlowPanel(
    PANEL_ID,
    "Knowledge Graph",
    targetViewColumn,
    context.extensionUri,
    {
      retainContextWhenHidden: false,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
      onMessage: (message) =>
        handleMessage(
          message as
            GraphWebviewToHostMessage | { type: string; path?: string },
        ),
    },
  );

  currentPanel = panel;
  panel.webview.html = getGraphPanelHtml(
    panel.webview,
    context.extensionUri,
    context.extension?.packageJSON?.version,
  );

  // Lock the graph's editor group so node-clicks never open files inside it
  // (unless the user turned that off). createWebviewPanel focuses the new
  // panel, making its group the active one. The header shows the lock state.
  const workspaceState = context.workspaceState as vscode.Memento | undefined;
  let groupLocked =
    workspaceState?.get<boolean>(GRAPH_GROUP_LOCK_STATE_KEY) ?? true;
  if (groupLocked) {
    void vscode.commands.executeCommand("workbench.action.lockEditorGroup");
  }
  const postPanelState = (): void => {
    post(panel, {
      type: MessageType.GRAPH_SETTINGS_RESTORE,
      payload: {
        settings:
          workspaceState?.get<unknown>(GRAPH_SETTINGS_STATE_KEY) ?? null,
      },
    });
    post(panel, {
      type: MessageType.GRAPH_GROUP_LOCK_STATE,
      payload: { locked: groupLocked },
    });
  };

  const unsubScope = eventBus.on("flow:scope-changed", () =>
    refreshGraphPayload(
      panel,
      getProjectionContexts,
      getOpenWorkspacePaths,
      "scope_changed",
    ),
  );
  const unsubIndex = eventBus.on("graph:reindexed", () =>
    refreshGraphPayload(
      panel,
      getProjectionContexts,
      getOpenWorkspacePaths,
      "index_changed",
    ),
  );

  // Selection/highlight updates are a small message, not a whole-graph
  // projection: switching editor tabs must not re-check every link on disk.
  const postActiveChange = (uri: vscode.Uri | undefined): void => {
    post(panel, createGraphActiveChangedMessage(uri?.toString() ?? null));
  };
  const activeDocSub = onDidActiveDocumentChange(postActiveChange);

  // Fires even when the editor's document hasn't changed (unlike
  // onDidActiveDocumentChange above) — refocusing the same document's
  // editor tab still needs to re-select/re-focus its node in the graph
  // panel (e.g. to re-enter 3D's focus-lock mode after Esc released it).
  const editorFocusSub = onEditorFocused(postActiveChange);

  handleMessage = async (
    message: GraphWebviewToHostMessage | { type: string; path?: string },
  ) => {
    switch (message.type) {
      case MessageType.GRAPH_REFRESH:
      case "webviewDidLoad":
        // First load: restore the saved view settings before any graph
        // data, so the first paint already uses them.
        if (
          "payload" in message &&
          message.payload?.reason === "panel_opened"
        ) {
          postPanelState();
        }
        refreshGraphPayload(
          panel,
          getProjectionContexts,
          getOpenWorkspacePaths,
          "user_requested",
        );
        return;
      case MessageType.GRAPH_OPEN_NOTE: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload?.uri) {
          return;
        }
        const uri = vscode.Uri.parse(payload.uri);
        // Open in any column other than the graph's own column.
        // Prefer the first visible text editor not in the graph group;
        // fall back to ViewColumn.One (opens/reuses the leftmost column).
        const graphColumn = panel.viewColumn;
        const otherEditor = vscode.window.visibleTextEditors.find(
          (e) => e.viewColumn !== undefined && e.viewColumn !== graphColumn,
        );
        const targetColumn = otherEditor?.viewColumn ?? vscode.ViewColumn.One;
        await openGraphNode(uri, targetColumn);
        return;
      }
      case MessageType.GRAPH_SETTINGS_SAVE: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload?.settings) return;
        await workspaceState?.update(
          GRAPH_SETTINGS_STATE_KEY,
          payload.settings,
        );
        return;
      }
      case MessageType.GRAPH_REBUILD_INDEX: {
        try {
          await vscode.commands.executeCommand(REBUILD_INDEX_COMMAND);
          refreshGraphPayload(
            panel,
            getProjectionContexts,
            getOpenWorkspacePaths,
            "index_changed",
          );
        } catch (error) {
          post(
            panel,
            createGraphErrorMessage(
              `Could not rebuild the index: ${
                error instanceof Error ? error.message : String(error)
              }`,
            ),
          );
        }
        return;
      }
      case MessageType.GRAPH_EXPORT_IMAGE: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload?.dataUrl) return;
        await exportGraphImage(payload.dataUrl);
        return;
      }
      case MessageType.GRAPH_SET_GROUP_LOCK: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload) return;
        // The lock commands act on the active group: make sure it is ours.
        panel.reveal(panel.viewColumn, false);
        await vscode.commands.executeCommand(
          payload.locked
            ? "workbench.action.lockEditorGroup"
            : "workbench.action.unlockEditorGroup",
        );
        groupLocked = payload.locked;
        await workspaceState?.update(GRAPH_GROUP_LOCK_STATE_KEY, groupLocked);
        post(panel, {
          type: MessageType.GRAPH_GROUP_LOCK_STATE,
          payload: { locked: groupLocked },
        });
        return;
      }
      case "webviewDidSelectNode": {
        // Legacy message — nodes now use graph.openNote with a full URI.
        // Fall through gracefully; no action needed.
        return;
      }
      case MessageType.GRAPH_CREATE_NOTE: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload?.target?.trim() || !payload.workspacePath) return;
        await createNoteFromGraph(
          payload,
          getOpenWorkspacePaths(),
          panel.viewColumn,
        );
        return;
      }
      case MessageType.GRAPH_JUMP_TO_LOCATION: {
        const payload = "payload" in message ? message.payload : undefined;
        if (!payload?.workspacePath || !payload.path || !payload.lineNumber) {
          return;
        }
        await openFileAtLocation(
          payload.workspacePath,
          payload.path,
          payload.lineNumber,
        );
        return;
      }
      case MessageType.GRAPH_OPEN_ISSUES: {
        await vscode.commands.executeCommand("flow.fixBrokenLinks");
        return;
      }
    }
  };

  panel.onDidDispose(() => {
    unsubScope();
    unsubIndex();
    activeDocSub.dispose();
    editorFocusSub.dispose();
    currentPanel = undefined;
  });
}

function refreshGraphPayload(
  panel: vscode.WebviewPanel,
  getProjectionContexts: () => GraphProjectionContext[],
  getOpenWorkspacePaths: () => string[],
  reason: GraphContractPayload["reason"],
): void {
  try {
    const payload = buildScopedGraphPayload(
      getProjectionContexts(),
      getOpenWorkspacePaths(),
      reason,
    );

    if (reason === "panel_opened") {
      post(panel, createGraphInitMessage(payload));
      return;
    }

    post(panel, createGraphUpdateMessage(payload));
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build graph payload";
    post(panel, createGraphErrorMessage(message));
  }
}

function findEmptyTabGroup(): { viewColumn: number } | undefined {
  // Look for an empty tab group that can be reused from a previous graph viewer session.
  // Prefer the rightmost empty group to avoid disrupting the main editor layout.
  if (!vscode.window.tabGroups) {
    return undefined;
  }

  const emptyGroups = vscode.window.tabGroups.all.filter(
    (group) => group.tabs.length === 0,
  );
  if (emptyGroups.length === 0) {
    return undefined;
  }

  // Return the rightmost empty group (highest viewColumn)
  const rightmost = emptyGroups.reduce((max, group) => {
    return group.viewColumn > max.viewColumn ? group : max;
  });

  return { viewColumn: rightmost.viewColumn };
}

function getGraphPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  extensionVersion?: string,
): string {
  const { themePreset } = getExtensionConfig();
  const nonce = getNonce();
  const engineUri = distAssetUri(webview, extensionUri, "graph-engine.js");
  const versionedEngineUri = `${engineUri}${engineUri.includes("?") ? "&" : "?"}v=${webviewAssetVersion(extensionVersion)}`;
  return webviewHtml({
    webview,
    title: "Foam-style Graph View",
    extensionUri,
    assets: ["graph.css", "graph.js"],
    init: {
      global: "FLOW_GRAPH_INIT",
      data: { engineUri: versionedEngineUri },
    },
    htmlAttrs: flowHtmlAttrs("dark", themePreset),
    bodyAttrs: flowBodyThemeAttr("dark", themePreset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [webview.cspSource],
      connect: [],
      fonts: [],
      images: ["data:", "blob:"],
    },
    body: `  <div class="graph-shell" id="graphRoot">
    <foam-graph></foam-graph>
  </div>`,
  });
}
