/** Typed wrappers for every message the Flow Home webview sends. */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { HomeTab } from "../../shared/payloads/homePayloads";

export function runAction(actionId: string, commitMessage?: string): void {
  postTypedMessage(MessageType.HOME_RUN_ACTION, {
    actionId,
    ...(commitMessage !== undefined ? { commitMessage } : {}),
  });
}

export function setTab(tab: HomeTab): void {
  postTypedMessage(MessageType.HOME_SET_TAB, { tab });
}

export function linkRelated(workspacePath: string, path: string): void {
  postTypedMessage(MessageType.HOME_LINK_RELATED, { workspacePath, path });
}

export function fixAll(group: "broken" | "ambiguous"): void {
  postTypedMessage(MessageType.HOME_FIX_ALL, { group });
}

export function dismissGetStarted(): void {
  postTypedMessage(MessageType.HOME_DISMISS_GET_STARTED, {});
}

export function pickScope(): void {
  postTypedMessage(MessageType.HOME_PICK_SCOPE, {});
}

export function homeReady(): void {
  postTypedMessage(MessageType.HOME_READY, {});
}
