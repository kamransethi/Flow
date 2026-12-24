/**
 * Editor-side bridge for the shared Flow status bar: answers the webview's
 * FLOW_STATUS_REQUEST with the current host snapshot. UPDATE_SETTING and
 * RUN_HOST_COMMAND are already registered by uiHandlers and
 * hostCommandHandler on the same router.
 */

import { MessageType } from "../../shared/messageTypes";
import { broadcastFlowStatus } from "../../features/flowStatusBar";
import type { HostPlugin } from "../hostPlugin";

export const plugin: HostPlugin = {
  register(router) {
    router.register(MessageType.FLOW_STATUS_REQUEST, () => {
      broadcastFlowStatus();
    });
  },
};
