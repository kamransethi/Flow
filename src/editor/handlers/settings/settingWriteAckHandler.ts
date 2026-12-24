import {
  SECTION,
  updateExtensionConfigValue,
} from "../../../config/extensionConfig";
import { logError } from "../../../core/logger";
import { toErrorMessage } from "../../../shared/errorUtils";
import { MessageType } from "../../../shared/messageTypes";

/**
 * Persist one setting and tell the webview whether it stuck, so the row can
 * show "Saved" or an inline error. `allowedKeys` is the allowlist for the
 * calling surface; `updateExtensionConfigValue` alone would silently drop an
 * unknown key and the UI would claim success.
 */
export async function writeSettingAndAck(
  key: unknown,
  value: unknown,
  allowedKeys: readonly string[],
  post: (message: Record<string, unknown>) => unknown,
): Promise<void> {
  const rawKey = typeof key === "string" ? key : "";
  const normalizedKey = rawKey.startsWith(`${SECTION}.`)
    ? rawKey.slice(SECTION.length + 1)
    : rawKey;

  if (!allowedKeys.includes(normalizedKey)) {
    post({
      type: MessageType.SETTINGS_UPDATE_RESULT,
      key: rawKey,
      ok: false,
      error: `"${rawKey}" is not a setting this panel can change.`,
    });
    return;
  }

  try {
    await updateExtensionConfigValue(normalizedKey, value);
    post({ type: MessageType.SETTINGS_UPDATE_RESULT, key: rawKey, ok: true });
  } catch (err) {
    const error = toErrorMessage(err);
    logError("settings", `Failed to save ${normalizedKey}: ${error}`, {
      toast: false,
    });
    post({
      type: MessageType.SETTINGS_UPDATE_RESULT,
      key: rawKey,
      ok: false,
      error,
    });
  }
}
