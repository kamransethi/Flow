/**
 * Semantic index section of the Index page (spec 165 part B) — Settings
 * panel message handlers. Composed into SETTINGS_MESSAGE_HANDLERS, so the
 * standalone Settings tab and the in-editor overlay both dispatch here.
 * Delete does not confirm again: the webview already asked.
 */

import { MessageType } from "../../../shared/messageTypes";
import {
  SEMANTIC_MODEL,
  type SemanticIndexStatus,
} from "../../../shared/semanticModel";
import type { SettingsMessageHandlers } from "../../settingsPanelState";
import { getSemanticIndexAccess } from "../../settingsPanelState";
import { logWarn } from "../../../core/logger";
import { postToWebview } from "../../../core/postToWebview";

const OFF_STATUS: SemanticIndexStatus = {
  phase: "off",
  files: 0,
  chunks: 0,
  sizeBytes: 0,
  model: SEMANTIC_MODEL.id,
};

function currentStatus(): SemanticIndexStatus {
  return getSemanticIndexAccess()?.getStatus() ?? OFF_STATUS;
}

type Panel = Parameters<SettingsMessageHandlers[string]>[1];

function postStatus(panel: Panel, status: SemanticIndexStatus): void {
  void postToWebview(
    panel.webview,
    MessageType.SETTINGS_SEMANTIC_STATUS,
    status,
  );
}

async function runAndReport(
  panel: Panel,
  action: "rebuild" | "deleteIndex",
): Promise<void> {
  const access = getSemanticIndexAccess();
  if (access) {
    try {
      await access[action]();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logWarn("semantic", `Semantic index ${action} failed: ${message}`);
      postStatus(panel, {
        ...currentStatus(),
        phase: "error",
        error: message,
      });
      return;
    }
  }
  postStatus(panel, currentStatus());
}

export const semanticSettingsHandlers: SettingsMessageHandlers = {
  [MessageType.SETTINGS_SEMANTIC_GET_STATUS]: async (_msg, panel) => {
    postStatus(panel, currentStatus());
  },
  [MessageType.SETTINGS_SEMANTIC_REBUILD]: async (_msg, panel) => {
    await runAndReport(panel, "rebuild");
  },
  [MessageType.SETTINGS_SEMANTIC_DELETE]: async (_msg, panel) => {
    await runAndReport(panel, "deleteIndex");
  },
  [MessageType.SETTINGS_SEMANTIC_OPEN_FOLDER]: async (_msg, _panel) => {
    await getSemanticIndexAccess()?.openFolder();
  },
};
