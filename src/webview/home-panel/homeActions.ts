/** Typed wrappers for every message the Flow Home webview sends. */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";

export function runAction(actionId: string, commitMessage?: string): void {
  postTypedMessage(MessageType.HOME_RUN_ACTION, {
    actionId,
    ...(commitMessage !== undefined ? { commitMessage } : {}),
  });
}

export function setNoteStatus(
  notePath: string,
  value: string,
  expectedMtime: number,
): void {
  postTypedMessage(MessageType.HOME_SET_STATUS, {
    notePath,
    value,
    expectedMtime,
  });
}

export function undoNoteStatus(): void {
  postTypedMessage(MessageType.HOME_UNDO_STATUS, {});
}

export function homeReady(): void {
  postTypedMessage(MessageType.HOME_READY, {});
}
