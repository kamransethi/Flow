/**
 * Indexer stats/rebuild page — Settings panel message handlers.
 *
 * Extracted from SettingsPanel.ts's handleSettingsMessage switch; composed
 * into SETTINGS_MESSAGE_HANDLERS there, which both the standalone Settings
 * tab and the in-editor overlay (settingsBridgeHandler) dispatch through.
 */

import { MessageType } from "../../../shared/messageTypes";
import type { SettingsMessageHandlers } from "../../settingsPanelState";
import { getIndexerCallbacks } from "../../settingsPanelState";

export const indexSettingsHandlers: SettingsMessageHandlers = {
  [MessageType.SETTINGS_INDEXER_GET_STATS]: async (_msg, panel, _context) => {
    const indexerCallbacks = getIndexerCallbacks();
    if (!indexerCallbacks) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_INDEXER_STATS_RESULT,
        error: "Indexer is not active. Enable it and reload.",
      });
      return;
    }
    try {
      const stats = indexerCallbacks.getStats();
      if (!stats) {
        panel.webview.postMessage({
          type: MessageType.SETTINGS_INDEXER_STATS_RESULT,
          error: "Indexer is still initializing.",
        });
      } else {
        panel.webview.postMessage({
          type: MessageType.SETTINGS_INDEXER_STATS_RESULT,
          ...stats,
        });
      }
    } catch (err) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_INDEXER_STATS_RESULT,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
  [MessageType.SETTINGS_INDEXER_REBUILD]: async (_msg, panel, _context) => {
    const indexerCallbacks = getIndexerCallbacks();
    if (!indexerCallbacks) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_INDEXER_REBUILD_RESULT,
        error: "Indexer is not active.",
      });
      return;
    }
    try {
      const result = await indexerCallbacks.rebuild();
      panel.webview.postMessage({
        type: MessageType.SETTINGS_INDEXER_REBUILD_RESULT,
        ...result,
      });
    } catch (err) {
      panel.webview.postMessage({
        type: MessageType.SETTINGS_INDEXER_REBUILD_RESULT,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
};
