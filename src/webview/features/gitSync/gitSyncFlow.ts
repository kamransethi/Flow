/**
 * gitSyncFlow.ts: the "Save to Git" flow. Opens the commit-message dialog and
 * posts TRIGGER_GIT_SYNC on confirm. The message is typed by the user; the
 * host's source-control agent writes commit messages (spec 140).
 *
 * Started either by the host (OPEN_GIT_SYNC_DIALOG, e.g. the command
 * palette) or in-webview (the toolbar button calls triggerGitSyncFlow
 * directly: OPEN_GIT_SYNC_DIALOG flows host to webview only and has no
 * host-side handler). Host messages are registered with
 * core/hostMessageRouter (ADR 0002).
 */

import { MessageType } from "../../../shared/messageTypes";
import { onHostMessage } from "../../core/hostMessageRouter";
import { openGitSyncDialog } from "../../core/gitSyncDialog";

export function triggerGitSyncFlow(deps: {
  vscode: { postMessage(message: unknown): void };
}): void {
  openGitSyncDialog((commitMessage) => {
    deps.vscode.postMessage({
      type: MessageType.TRIGGER_GIT_SYNC,
      commitMessage,
    });
  });
}

onHostMessage(MessageType.OPEN_GIT_SYNC_DIALOG, (_message, ctx) =>
  triggerGitSyncFlow(ctx),
);
