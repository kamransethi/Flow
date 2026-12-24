/**
 * Agent edit review, host side (spec 142, ADR 0016):
 * - EXTERNAL_CHANGE_SNAPSHOT: the webview applied an external change; keep the
 *   content before and after it for Open diff and "Revert agent change".
 * - OPEN_AGENT_DIFF: `vscode.diff` between the snapshot and the file.
 * - GET_REVIEW_SOURCE: answer with the host agent's name when Flow handed it
 *   a prompt or ran a write tool recently, else null, so the review and
 *   conflict bars say who changed the file (spec 153 B1).
 */

import * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";
import { MessageType } from "../../shared/messageTypes";
import { reviewSourceName } from "../../services/hostAgent";
import {
  clearSnapshots,
  diffTitle,
  getSnapshot,
  setSnapshot,
  snapshotUri,
} from "../../services/agentReviewSnapshots";
import type { HostPlugin } from "../hostPlugin";
import {
  postToWebview,
  type HandlerContext,
  type RoutedMessage,
} from "../messageRouter";

const SCOPE = "[Flow][AgentReview]";

/** Keep `text` as the snapshot of `docUri` (`agentContent`: what replaced it). */
export function setAgentSnapshot(
  docUri: vscode.Uri,
  text: string,
  agentContent = "",
): void {
  setSnapshot(docUri, text, agentContent);
}

/** Forget every snapshot (tests). */
export function clearAgentSnapshots(): void {
  clearSnapshots();
}

export async function handleAgentReviewSnapshot(
  message: RoutedMessage<typeof MessageType.EXTERNAL_CHANGE_SNAPSHOT>,
  ctx: HandlerContext,
): Promise<void> {
  // From the webview: check the shape before keeping it.
  const snapshot: unknown = message.snapshot;
  const agentContent: unknown = message.agentContent;
  if (typeof snapshot !== "string" || typeof agentContent !== "string") {
    logWarn(SCOPE, "Ignored a snapshot without text.");
    return;
  }
  setAgentSnapshot(ctx.document.uri, snapshot, agentContent);
  // A change just landed: say now who made it.
  await postToWebview(ctx.webview, MessageType.REVIEW_SOURCE, {
    agentName: await reviewSourceName(ctx.document.uri.fsPath),
  });
}

export async function handleOpenAgentDiff(
  _message: RoutedMessage<typeof MessageType.OPEN_AGENT_DIFF>,
  ctx: HandlerContext,
): Promise<void> {
  const docUri = ctx.document.uri;
  if (!getSnapshot(docUri)) {
    logWarn(SCOPE, "Open diff: no snapshot for this document.");
    return;
  }
  try {
    await vscode.commands.executeCommand(
      "vscode.diff",
      snapshotUri(docUri),
      docUri,
      diffTitle(docUri),
    );
  } catch (error) {
    logWarn(SCOPE, `Open diff failed: ${toErrorMessage(error)}`);
  }
}

export async function handleGetAgentReviewSource(
  _message: RoutedMessage<typeof MessageType.GET_REVIEW_SOURCE>,
  ctx: HandlerContext,
): Promise<void> {
  await postToWebview(ctx.webview, MessageType.REVIEW_SOURCE, {
    agentName: await reviewSourceName(ctx.document.uri.fsPath),
  });
}

export const plugin: HostPlugin = {
  register(router) {
    router.register(
      MessageType.EXTERNAL_CHANGE_SNAPSHOT,
      handleAgentReviewSnapshot,
    );
    router.register(MessageType.OPEN_AGENT_DIFF, handleOpenAgentDiff);
    router.register(MessageType.GET_REVIEW_SOURCE, handleGetAgentReviewSource);
  },
};
