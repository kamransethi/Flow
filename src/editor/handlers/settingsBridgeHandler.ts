/**
 * Settings bridge — routes settings-panel messages from the *editor* webview.
 *
 * The Settings UI can be shown two ways:
 *   1. As a standalone webview panel/tab (openSettingsPanel → its own
 *      onDidReceiveMessage → handleSettingsMessage).
 *   2. As an in-editor overlay mounted inside the editor webview
 *      (src/webview/settingsOverlay.ts). Those messages arrive on the editor's
 *      central message router, so this plugin forwards every message type
 *      `handleSettingsMessage()` handles to that same function.
 *
 * `UPDATE_SETTING` ("updateSetting") is deliberately NOT forwarded here — the
 * editor already registers it (uiHandlers). That shared handler persists the
 * value and triggers the live re-send, so font/zoom/etc. changes made in the
 * overlay apply immediately without a second write path.
 *
 * The forwarded types are derived from SETTINGS_MESSAGE_HANDLERS — the same
 * registry handleSettingsMessage() dispatches through — so a new Settings
 * handler is reachable from the overlay automatically. History: this list
 * was once guessed from a naming prefix ("settings." / "quickPrompts."),
 * which silently dropped every "integrations.*", "mcp.*", "indexer.*" and
 * "graph.*" message in the overlay (a forever-stuck "Installing…" button);
 * it was then hand-maintained against the old switch's `case` labels. Do
 * not reintroduce either.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  SETTINGS_MESSAGE_HANDLERS,
  handleSettingsMessage,
  setSettingsPanelCallbacks,
} from "../SettingsPanel";
import {
  getIndexerCallbacks,
  getGraphCallbacks,
} from "../../features/flow/index";
import type { HostPlugin } from "../hostPlugin";
import type { MessageHandler } from "../messageRouter";

/** Every Settings-panel message type except UPDATE_SETTING (see above). */
export const BRIDGE_TYPES: string[] = Object.keys(
  SETTINGS_MESSAGE_HANDLERS,
).filter((type) => type !== MessageType.UPDATE_SETTING);

export const plugin: HostPlugin = {
  register(router, ctx) {
    const forward: MessageHandler = (message, hctx) => {
      // Keep the Indexer/Graph pages functional in the overlay by refreshing
      // the callbacks from the live Flow feature on every request.
      const indexer = getIndexerCallbacks();
      const graph = getGraphCallbacks();
      setSettingsPanelCallbacks({
        ...(indexer ? { indexer } : {}),
        ...(graph ? { graph } : {}),
      });
      // handleSettingsMessage only uses panel.webview.postMessage; a webview
      // shim is sufficient (no reveal/title access).
      return handleSettingsMessage(
        message,
        { webview: hctx.webview } as unknown as vscode.WebviewPanel,
        ctx.extensionContext,
      );
    };

    for (const type of BRIDGE_TYPES) {
      router.register(type, forward);
    }
  },
};
