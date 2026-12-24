/** @jest-environment jsdom */

import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../../../webview/core/extensionEventBus";
import { featureRegistry } from "../../../webview/core/featureRegistry";
import { MessageType } from "../../../shared/messageTypes";
import "../../../webview/features/extensionBridge";

describe("extensionEventBus intra-webview events", () => {
  it("delivers a typed payload to the listener", () => {
    const seen: Array<{ key: string; value?: unknown }> = [];
    const off = onExtensionEvent("flowPropertyChange", (change) => {
      seen.push(change);
    });

    emitExtensionEvent("flowPropertyChange", { key: "title", value: "Doc" });
    off();

    expect(seen).toEqual([{ key: "title", value: "Doc" }]);
  });

  it("emits payload-free events with no argument", () => {
    const handler = jest.fn();
    const off = onExtensionEvent("toggleTocPane", handler);

    emitExtensionEvent("toggleTocPane");
    off();

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("stops delivering after the returned unsubscribe runs", () => {
    const handler = jest.fn();
    const off = onExtensionEvent("editorFocusChange", handler);

    emitExtensionEvent("editorFocusChange", { focused: true });
    off();
    emitExtensionEvent("editorFocusChange", { focused: false });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ focused: true });
  });

  it("posts modeler events through the wiring with the bpmn format", () => {
    const posted: unknown[] = [];
    const previous = (window as unknown as { vscode?: unknown }).vscode;
    const vscode = {
      postMessage: (message: unknown) => posted.push(message),
    };
    (window as unknown as { vscode: unknown }).vscode = vscode;
    const cleanup = featureRegistry.initAll({} as never, { vscode } as never);
    try {
      emitExtensionEvent("diagram:open-bpmn", {
        format: "bpmn",
        requestId: "r1",
        content: "<bpmn/>",
      });
      emitExtensionEvent("linkedContent:generateBpmnPreview", {
        format: "bpmn",
        requestId: "p1",
        content: "<bpmn/>",
      });
      expect(posted).toContainEqual({
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "<bpmn/>",
      });
      expect(posted).toContainEqual({
        type: MessageType.MODELER_PREVIEW_REQUEST,
        format: "bpmn",
        requestId: "p1",
        content: "<bpmn/>",
      });
    } finally {
      for (const dispose of cleanup) dispose();
      (window as unknown as { vscode?: unknown }).vscode = previous;
    }
  });

  it("is received by a plain window listener (inline-script events)", () => {
    const seen: boolean[] = [];
    const off = onExtensionEvent("editorFocusChange", ({ focused }) => {
      seen.push(focused);
    });

    window.dispatchEvent(
      new CustomEvent("editorFocusChange", { detail: { focused: true } }),
    );
    off();

    expect(seen).toEqual([true]);
  });
});
