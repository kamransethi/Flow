/**
 * Shared host side of the Flow webview chrome (status bar + theme controls).
 *
 * Every standalone document/panel webview calls `handleFlowChromeMessage`
 * from its own `onDidReceiveMessage`: it answers FLOW_STATUS_REQUEST with the
 * current shared snapshot, persists theme keys from UPDATE_SETTING and runs
 * allow-listed RUN_HOST_COMMAND clicks. The main editor handles the same
 * types through its own router/bridge; this helper is for the extra panels.
 *
 * Synchronous by design: returning false lets the caller's panel dispatcher
 * handle save/cancel messages in the same turn, before any await.
 */

import { updateExtensionConfigValue } from "../config/extensionConfig";
import { broadcastFlowStatus } from "../features/flowStatusBar";
import { logWarn } from "../core/logger";
import { toErrorMessage } from "../shared/errorUtils";
import { toFlowThemeMode } from "../shared/flowThemeHtml";
import { toFlowThemePreset } from "../shared/flowThemePresets";
import { MessageType } from "../shared/messageTypes";
import { runAllowedHostCommand } from "./handlers/hostCommandHandler";

function persistFlowThemeSetting(
  key: "theme" | "themePreset",
  value: unknown,
): void {
  const next =
    key === "themePreset" ? toFlowThemePreset(value) : toFlowThemeMode(value);
  void updateExtensionConfigValue(key, next).catch((error) =>
    logWarn("[Flow][Theme]", `Could not save ${key}: ${toErrorMessage(error)}`),
  );
}

/** True when the message belonged to the shared Flow chrome bridge. */
export function handleFlowChromeMessage(message: unknown): boolean {
  const msg = message as
    | {
        type?: unknown;
        key?: unknown;
        value?: unknown;
        command?: unknown;
        args?: unknown;
      }
    | undefined;
  if (!msg || typeof msg.type !== "string") return false;

  switch (msg.type) {
    case MessageType.FLOW_STATUS_REQUEST:
      broadcastFlowStatus();
      return true;
    case MessageType.UPDATE_SETTING: {
      const rawKey = typeof msg.key === "string" ? msg.key : "";
      const key = rawKey.startsWith("flow.") ? rawKey.slice(5) : rawKey;
      if (key !== "theme" && key !== "themePreset") return false;
      persistFlowThemeSetting(key, msg.value);
      return true;
    }
    case MessageType.RUN_HOST_COMMAND:
      void runAllowedHostCommand(msg.command, msg.args);
      return true;
    default:
      return false;
  }
}
