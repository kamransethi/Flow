/**
 * Host panel seam (spec 196): one place that owns webview panel options,
 * shared Flow chrome registration and the chrome/link message pre-pass.
 */
import * as vscode from "vscode";
import { registerFlowPanel } from "../services/flowThemeBroadcaster";
import { handleFlowChromeMessage } from "./flowChromeBridge";
import { handleLinkMessage } from "./utils/linkRouting";
import type { LinkDocument } from "./utils/pathUtils";

export type FlowPanelMessage = { type?: string; [key: string]: unknown };

export interface FlowPanelOptions {
  /** Document whose folder resolves relative OPEN_FILE_LINK targets. */
  document?: LinkDocument;
  /** Handle shared chrome messages first (default true). */
  chrome?: boolean;
  /** Handle OPEN_EXTERNAL_LINK / OPEN_FILE_LINK first (default true). */
  links?: boolean;
  /** Least-privilege resource roots; defaults to the extension root. */
  localResourceRoots?: readonly vscode.Uri[];
  /** Keep the hidden webview alive (default true; false for read-mostly panels). */
  retainContextWhenHidden?: boolean;
  /** Caller handler for messages not consumed by the shared pre-pass. */
  onMessage?: (message: FlowPanelMessage) => void | Promise<void>;
}

/** Webview options for custom editors (retain context comes from the provider). */
export function flowWebviewOptions(
  extensionUri: vscode.Uri,
): vscode.WebviewOptions {
  return { enableScripts: true, localResourceRoots: [extensionUri] };
}

/** Options for vscode.window.createWebviewPanel — one policy for every panel. */
export function flowPanelOptions(
  extensionUri: vscode.Uri,
  localResourceRoots?: readonly vscode.Uri[],
  retainContextWhenHidden = true,
): vscode.WebviewPanelOptions & vscode.WebviewOptions {
  return {
    ...flowWebviewOptions(extensionUri),
    retainContextWhenHidden,
    ...(localResourceRoots
      ? { localResourceRoots: [...localResourceRoots] }
      : {}),
  };
}

/** True when the shared chrome/link pre-pass consumed the message. */
export function handleFlowPanelPrePass(
  message: unknown,
  options: Pick<FlowPanelOptions, "document" | "chrome" | "links"> = {},
): boolean {
  if (options.chrome !== false && handleFlowChromeMessage(message)) return true;
  if (options.links !== false && handleLinkMessage(message, options.document)) {
    return true;
  }
  return false;
}

/** Register a panel for theme broadcasts and wire its single message listener. */
export function attachFlowPanel(
  panel: vscode.WebviewPanel,
  options: FlowPanelOptions = {},
): vscode.Disposable {
  registerFlowPanel(panel);
  const subscription = panel.webview.onDidReceiveMessage(
    async (message: FlowPanelMessage) => {
      if (handleFlowPanelPrePass(message, options)) return;
      if (options.onMessage) await options.onMessage(message);
    },
  );
  panel.onDidDispose(() => subscription.dispose());
  return subscription;
}

/** Create a Flow webview panel with shared options, registration and pre-pass. */
export function openFlowPanel(
  viewType: string,
  title: string,
  column:
    | vscode.ViewColumn
    | { viewColumn: vscode.ViewColumn; preserveFocus?: boolean },
  extensionUri: vscode.Uri,
  options: FlowPanelOptions = {},
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    viewType,
    title,
    column,
    flowPanelOptions(
      extensionUri,
      options.localResourceRoots,
      options.retainContextWhenHidden !== false,
    ),
  );
  attachFlowPanel(panel, options);
  return panel;
}
