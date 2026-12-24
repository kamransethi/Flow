import {
  MessageType,
  type WebviewToHostPayloadMap,
} from "../../../shared/messageTypes";
import { getVscodeApi } from "../../utils/vscodeApi";

/**
 * Typed post for Settings messages. `postTypedMessage` reads `window.vscode`,
 * which the standalone Settings tab does not set, so this goes through the
 * shared API handle instead.
 */
export function postSettingsMessage<T extends keyof WebviewToHostPayloadMap>(
  type: T,
  payload: WebviewToHostPayloadMap[T],
): void {
  getVscodeApi()?.postMessage({ type, ...payload });
}

export function openNativeSetting(key: string): void {
  postSettingsMessage(MessageType.SETTINGS_OPEN_NATIVE, { key });
}

export function resetWorkspaceOverride(key: string): void {
  postSettingsMessage(MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE, { key });
}
