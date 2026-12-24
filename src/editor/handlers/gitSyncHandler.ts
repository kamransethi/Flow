/**
 * Save to Git — thin router entry. All orchestration lives in
 * features/gitSync/gitSyncService.ts; this file only wires the one
 * webview→host message to it.
 */

import { MessageType } from "../../shared/messageTypes";
import { runGitSyncWithStatus } from "../../features/gitSync/gitSyncService";
import type { MessageHandler, MessageRouter } from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";

const handleTriggerGitSync: MessageHandler = async (message, ctx) => {
  const commitMessage = (message.commitMessage as string) ?? "";
  await runGitSyncWithStatus(ctx.document, commitMessage);
};

export function registerGitSyncHandlers(router: MessageRouter): void {
  router.register(MessageType.TRIGGER_GIT_SYNC, handleTriggerGitSync);
}

// HostPlugin manifest — delegates to the register function above.
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerGitSyncHandlers(router);
  },
};
