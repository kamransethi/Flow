/** Typed wrappers for every message the Flow Home webview sends. */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";

export function runAction(actionId: string, commitMessage?: string): void {
  postTypedMessage(MessageType.HOME_RUN_ACTION, {
    actionId,
    ...(commitMessage !== undefined ? { commitMessage } : {}),
  });
}

export function dismissGetStarted(): void {
  postTypedMessage(MessageType.HOME_DISMISS_GET_STARTED, {});
}

export function homeReady(): void {
  postTypedMessage(MessageType.HOME_READY, {});
}
