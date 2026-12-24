/**
 * Agent edit review, host commands (spec 142, ADR 0016):
 * - the read-only `flow-agent-snapshot:` documents `vscode.diff` opens on the
 *   left of "Open diff";
 * - "Revert agent change": asks the active Flow editor to undo the last
 *   external change from its snapshot. The webview reverts as one undoable
 *   transaction and saves through the normal save path.
 */

import * as vscode from "vscode";
import {
  getActiveDocumentUri,
  getActiveWebviewPanel,
} from "../core/activeWebview";
import { postToWebview } from "../editor/messageRouter";
import { showWarningWithActions } from "./notifications";
import { MessageType } from "../shared/messageTypes";
import { PRODUCT } from "../shared/productIdentity";
import {
  AGENT_SNAPSHOT_SCHEME,
  docKeyOfSnapshotUri,
  getSnapshot,
  onDidChangeSnapshot,
  snapshotUri,
} from "../services/agentReviewSnapshots";

export const REVERT_AGENT_CHANGE_COMMAND = "flow.revertAgentChange";

/** Serves each document's snapshot; refreshes an open diff when it changes. */
export function createSnapshotContentProvider(): vscode.TextDocumentContentProvider & {
  dispose(): void;
} {
  const emitter = new vscode.EventEmitter<vscode.Uri>();
  const sub = onDidChangeSnapshot((key) => emitter.fire(snapshotUri(key)));
  return {
    onDidChange: emitter.event,
    provideTextDocumentContent: (uri) =>
      getSnapshot(docKeyOfSnapshotUri(uri))?.snapshot ?? "",
    dispose: () => {
      sub.dispose();
      emitter.dispose();
    },
  };
}

/** "Revert agent change" on the active Flow editor. */
export async function revertAgentChange(): Promise<void> {
  const panel = getActiveWebviewPanel();
  const docUri = getActiveDocumentUri();
  if (!panel || !docUri) {
    void showWarningWithActions(
      `Open a markdown file in the ${PRODUCT.shortName} editor first.`,
    );
    return;
  }
  const entry = getSnapshot(docUri);
  if (!entry?.agentContent) {
    vscode.window.setStatusBarMessage(
      "$(info) No agent change to revert in this file",
      3000,
    );
    return;
  }
  await postToWebview(panel.webview, MessageType.REVERT_AGENT_CHANGE, {
    snapshot: entry.snapshot,
    agentContent: entry.agentContent,
  });
}

export function registerAgentReview(context: vscode.ExtensionContext): void {
  const provider = createSnapshotContentProvider();
  context.subscriptions.push(
    provider,
    vscode.workspace.registerTextDocumentContentProvider(
      AGENT_SNAPSHOT_SCHEME,
      provider,
    ),
    vscode.commands.registerCommand(
      REVERT_AGENT_CHANGE_COMMAND,
      revertAgentChange,
    ),
  );
}
