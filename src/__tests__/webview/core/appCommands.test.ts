/** @jest-environment jsdom */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../../shared/messageTypes";
import {
  getEditorCommand,
  runEditorCommand,
} from "../../../webview/core/editorCommands";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import { registerInspectorHost } from "../../../webview/core/inspectorHost";
import "../../../webview/core/appCommands";
import "../../../webview/features/aboutDialog";

jest.mock("../../../webview/utils/clipboardUtils", () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

const editor = {} as Editor;

describe("file, view and app commands", () => {
  let postMessage: jest.Mock;

  beforeEach(() => {
    postMessage = jest.fn();
    (window as unknown as { vscode: unknown }).vscode = { postMessage };
  });

  afterEach(() => {
    delete (window as unknown as { vscode?: unknown }).vscode;
    document.body.innerHTML = "";
  });

  it("file.openAsText asks the host to open the text editor", () => {
    runEditorCommand("file.openAsText", editor);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_IN_TEXT_EDITOR,
    });
  });

  it("file.copyLink requests the file URL for the clipboard", () => {
    runEditorCommand("file.copyLink", editor);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.GET_FILE_URL,
    });
  });

  it("file.copyLinkAndOpen requests the URL, copies it and opens it", async () => {
    const { resolveFileUrlRequest } =
      await import("../../../webview/utils/fileUrl");
    runEditorCommand("file.copyLinkAndOpen", editor);
    const request = postMessage.mock.calls[0][0] as {
      type: string;
      requestId: string;
    };
    expect(request.type).toBe(MessageType.GET_FILE_URL);
    resolveFileUrlRequest({
      requestId: request.requestId,
      url: "https://example.com/doc.md",
    });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_EXTERNAL_LINK,
      url: "https://example.com/doc.md",
    });
  });

  it("view.present toggles presentation mode", () => {
    const listener = jest.fn();
    const off = onExtensionEvent("togglePresentationMode", listener);
    runEditorCommand("view.present", editor);
    off();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("view.focusMode toggles focus mode", () => {
    const listener = jest.fn();
    const off = onExtensionEvent("toggleFocusMode", listener);
    runEditorCommand("view.focusMode", editor);
    off();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("view.toggleProperties toggles the panel and reports it open", () => {
    const listener = jest.fn();
    const off = onExtensionEvent("toggleTocPane", listener);
    runEditorCommand("view.toggleProperties", editor);
    off();
    expect(listener).toHaveBeenCalledTimes(1);

    const command = getEditorCommand("view.toggleProperties");
    expect(command?.isActive?.(editor)).toBe(false);
    const unregister = registerInspectorHost({
      isOpen: () => true,
      toggle: jest.fn(),
      open: jest.fn(),
    });
    expect(command?.isActive?.(editor)).toBe(true);
    unregister();
  });

  it("app.showInGraph opens the graph view", () => {
    runEditorCommand("app.showInGraph", editor);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_GRAPH_VIEW,
    });
  });

  it("app.settings opens the extension settings", () => {
    const listener = jest.fn();
    const off = onExtensionEvent("openExtensionSettings", listener);
    runEditorCommand("app.settings", editor);
    off();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("app.about is registered", () => {
    expect(getEditorCommand("app.about")).toBeDefined();
  });

  it("app.featureTour opens the feature tour", () => {
    runEditorCommand("app.featureTour", editor);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_FEATURE_TOUR,
    });
  });
});
