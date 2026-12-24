import type { SettingsUpdatePayload } from "../../shared/messageTypes";
import type { EditorState } from "./editorState";

export type WebviewSettingsMessage = SettingsUpdatePayload &
  Record<string, unknown>;

/** Receives each settings update after the hub has merged it into state.settings. */
export type SettingsHook = (
  message: WebviewSettingsMessage,
  settings: EditorState["settings"],
) => void;
