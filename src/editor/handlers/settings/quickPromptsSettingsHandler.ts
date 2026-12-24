/**
 * Quick Prompts page — Settings panel message handlers.
 *
 * Extracted from SettingsPanel.ts's handleSettingsMessage switch; composed
 * into SETTINGS_MESSAGE_HANDLERS there, which both the standalone Settings
 * tab and the in-editor overlay (settingsBridgeHandler) dispatch through.
 *
 * Every operation that can fail ends with a QUICK_PROMPTS_RESULT so the page
 * can show an inline status; a cancelled picker is the only silent outcome.
 */

import {
  loadQuickPrompts,
  saveQuickPrompts,
  importQuickPrompts,
  exportQuickPrompts,
  resetToDefaults,
} from "../../../features/ai/prompts";
import {
  validatePromptList,
  type QuickPrompt,
} from "../../../shared/quickPromptsModel";
import { logError } from "../../../core/logger";
import {
  MessageType,
  type QuickPromptsAction,
} from "../../../shared/messageTypes";
import type { SettingsMessageHandlers } from "../../settingsPanelState";

const LOG_SCOPE = "[QuickPrompts]";

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function postResult(
  panel: { webview: { postMessage(m: unknown): unknown } },
  action: QuickPromptsAction,
  err?: unknown,
  extra?: { added?: number; overwritten?: number },
): void {
  if (err === undefined) {
    panel.webview.postMessage({
      type: MessageType.QUICK_PROMPTS_RESULT,
      action,
      ok: true,
      ...extra,
    });
    return;
  }
  const error = errorText(err);
  logError(LOG_SCOPE, `${action} failed: ${error}`, { toast: false });
  panel.webview.postMessage({
    type: MessageType.QUICK_PROMPTS_RESULT,
    action,
    ok: false,
    error,
  });
}

export const quickPromptsSettingsHandlers: SettingsMessageHandlers = {
  [MessageType.QUICK_PROMPTS_GET]: async (_msg, panel, context) => {
    if (!context) return;
    try {
      const prompts = await loadQuickPrompts(context);
      panel.webview.postMessage({
        type: MessageType.QUICK_PROMPTS_DATA,
        prompts,
      });
    } catch (err) {
      postResult(panel, "load", err);
    }
  },
  [MessageType.QUICK_PROMPTS_SAVE]: async (msg, panel, context) => {
    if (!context) return;
    const action: QuickPromptsAction =
      msg.action === "delete" ? "delete" : "save";
    if (!Array.isArray(msg.prompts)) {
      postResult(panel, action, "The prompts to save were missing.");
      return;
    }
    const promptsToSave = msg.prompts as QuickPrompt[];
    const invalid = validatePromptList(promptsToSave);
    if (invalid) {
      postResult(panel, action, invalid);
      return;
    }
    try {
      await saveQuickPrompts(context, promptsToSave);
    } catch (err) {
      postResult(panel, action, err);
      return;
    }
    panel.webview.postMessage({ type: MessageType.QUICK_PROMPTS_SAVED });
    postResult(panel, action);
  },
  [MessageType.QUICK_PROMPTS_IMPORT]: async (_msg, panel, context) => {
    if (!context) return;
    try {
      const result = await importQuickPrompts(context);
      if (result) {
        panel.webview.postMessage({
          type: MessageType.QUICK_PROMPTS_DATA,
          prompts: result.merged,
        });
        postResult(panel, "import", undefined, {
          added: result.added.length,
          overwritten: result.overwritten.length,
        });
      }
    } catch (err) {
      postResult(panel, "import", err);
    }
  },
  [MessageType.QUICK_PROMPTS_EXPORT]: async (_msg, panel, context) => {
    if (!context) return;
    try {
      const exportedPath = await exportQuickPrompts(context);
      panel.webview.postMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: !!exportedPath,
        path: exportedPath,
      });
    } catch (err) {
      panel.webview.postMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: false,
        error: errorText(err),
      });
    }
  },
  [MessageType.QUICK_PROMPTS_RESET]: async (_msg, panel, context) => {
    if (!context) return;
    try {
      const defaults = await resetToDefaults(context);
      panel.webview.postMessage({
        type: MessageType.QUICK_PROMPTS_DATA,
        prompts: defaults,
      });
      postResult(panel, "reset");
    } catch (err) {
      postResult(panel, "reset", err);
    }
  },
};
