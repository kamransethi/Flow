/**
 * File, view and app commands for the right-hand toolbar cluster and the ⋯
 * menu (ADR 0013, spec 124). Each one posts a host message or emits an
 * extension event, so none needs `features/` code. `app.about` and
 * dialog-opening commands register next to their dialogs in `features/`.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { registerEditorCommand } from "./editorCommands";
import { emitExtensionEvent } from "./extensionEventBus";
import { isInspectorOpen } from "./inspectorHost";
import { copyAndOpenFileUrl } from "../utils/fileUrl";

registerEditorCommand({
  id: "file.openAsText",
  run: () => postTypedMessage(MessageType.OPEN_IN_TEXT_EDITOR, {}),
});

// The host answers with FILE_URL_READY; messageHandler copies the URL.
registerEditorCommand({
  id: "file.copyLink",
  run: () => postTypedMessage(MessageType.GET_FILE_URL, {}),
});

// Same API object postTypedMessage uses (editor.ts sets window.vscode).
registerEditorCommand({
  id: "file.copyLinkAndOpen",
  run: () => void copyAndOpenFileUrl(window.vscode ?? null),
});

registerEditorCommand({
  id: "view.pageView",
  isActive: () => document.body.classList.contains("page-view-active"),
  run: () => emitExtensionEvent("togglePageView"),
});

registerEditorCommand({
  id: "view.present",
  run: () => emitExtensionEvent("togglePresentationMode"),
});

registerEditorCommand({
  id: "view.toggleProperties",
  isActive: () => isInspectorOpen(),
  run: () => emitExtensionEvent("toggleTocPane"),
});

registerEditorCommand({
  id: "view.focusMode",
  isActive: () => document.body.classList.contains("flow-focus-mode"),
  run: () => emitExtensionEvent("toggleFocusMode"),
});

registerEditorCommand({
  id: "app.showInGraph",
  run: () => postTypedMessage(MessageType.OPEN_GRAPH_VIEW, {}),
});

registerEditorCommand({
  id: "app.settings",
  run: () => emitExtensionEvent("openExtensionSettings"),
});

registerEditorCommand({
  id: "app.featureTour",
  run: () => postTypedMessage(MessageType.OPEN_FEATURE_TOUR, {}),
});
