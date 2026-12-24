/**
 * Author: Flux Software
 *
 * Update-checker handlers for the markdown editor. Theme changes go through
 * the shared Flow status bar via UPDATE_SETTING, not a separate message.
 */

import { MessageType } from "../../shared/messageTypes";
import { type MessageRouter } from "../messageRouter";
import type { UpdateChecker } from "../../services/updateChecker";
import type { HostPlugin } from "../hostPlugin";

/** Register all update-checker handlers with the router. */
export function registerUpdateThemeHandlers(
  router: MessageRouter,
  getUpdateChecker: () => UpdateChecker | undefined,
): void {
  router.register(MessageType.CHECK_FOR_UPDATE, () =>
    handleCheckForUpdate(getUpdateChecker()),
  );
  router.register(MessageType.START_UPDATE, () =>
    handleStartUpdate(getUpdateChecker()),
  );
  router.register(MessageType.DISMISS_UPDATE, () =>
    handleDismissUpdate(getUpdateChecker()),
  );
}

function handleCheckForUpdate(updateChecker: UpdateChecker | undefined): void {
  if (updateChecker) {
    void updateChecker.check(/* silent= */ false);
  }
}

function handleStartUpdate(updateChecker: UpdateChecker | undefined): void {
  if (updateChecker) {
    updateChecker.openReleasePage();
  }
}

function handleDismissUpdate(updateChecker: UpdateChecker | undefined): void {
  if (updateChecker) {
    void updateChecker.dismiss();
  }
}

// HostPlugin manifest — delegates to the existing register function above.
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerUpdateThemeHandlers(router, ctx.getUpdateChecker);
  },
};
