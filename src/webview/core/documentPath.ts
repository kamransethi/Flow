/**
 * The open document's vault-relative path in the webview. The host sends it
 * with NOTE_INDEX; fall back to the document file name before that arrives.
 */

import { MessageType } from "../../shared/messageTypes";
import { onHostMessage } from "./hostMessageRouter";

let currentDocumentPath = "";

export function setCurrentDocumentPath(path: string): void {
  currentDocumentPath = path;
}

export function getCurrentDocumentPath(): string {
  if (currentDocumentPath) return currentDocumentPath;
  const fsPath = globalThis.window?.__editorDocumentFsPath ?? "";
  return fsPath.split(/[\\/]/).filter(Boolean).pop() ?? "";
}

onHostMessage(MessageType.NOTE_INDEX, (message) => {
  if (typeof message.documentPath === "string") {
    currentDocumentPath = message.documentPath;
  }
});
