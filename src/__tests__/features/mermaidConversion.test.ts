/** @jest-environment jsdom */

/**
 * Tests for "Convert to Excalidraw Drawing" (spec 104).
 *
 * The actual Mermaid → Excalidraw parsing (@excalidraw/mermaid-to-excalidraw)
 * runs inside the drawing panel webview (see ExcalidrawApp.tsx), not here —
 * that's a real DOM/canvas-dependent library, not practically unit-testable
 * in jsdom. These tests cover what mermaidToExcalidraw.ts itself owns: the
 * confirm dialog, the open-editor event payload, and the backup-file +
 * node-replacement logic once a save comes back.
 */

import { convertMermaidToExcalidraw } from "../../webview/features/mermaidToExcalidraw";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import { MessageType } from "../../shared/messageTypes";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";

installDialogPolyfill();

jest.mock("../../webview/core/extensionEventBus", () => ({
  emitExtensionEvent: jest.fn(),
}));

jest.mock(
  "../../webview/extensions/contentRenderers/excalidrawRenderer",
  () => ({
    excalidrawRenderer: {
      extractSavedContent: jest.fn(
        (msg: { snapshot?: string }) => msg.snapshot ?? "",
      ),
    },
  }),
);

const mockEmit = emitExtensionEvent as jest.Mock;

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function clickConvertConfirmButton(id: string) {
  const btn =
    id === "mermaid-convert-cancel-btn"
      ? Array.from(document.querySelectorAll("button")).find(
          (b) => b.textContent === "Cancel",
        )
      : (document.getElementById(id) as HTMLButtonElement | null);
  btn?.click();
}

function buildFakeEditor(mermaidNodeType = "mermaid") {
  const dispatch = jest.fn();
  const textNode = { isText: true };
  const linkedContentType = {
    create: jest.fn((attrs: unknown, content: unknown) => ({
      type: { name: "linkedContent" },
      attrs,
      content,
    })),
  };
  const nodeAt = { type: { name: mermaidNodeType }, nodeSize: 42 };
  const state = {
    doc: { nodeAt: jest.fn(() => nodeAt) },
    schema: {
      nodes: { linkedContent: linkedContentType },
      text: jest.fn(() => textNode),
    },
    tr: {
      replaceWith: jest.fn(function (this: unknown) {
        return this;
      }),
    },
  };
  const editor = {
    state,
    view: { state, dispatch },
  } as unknown as import("@tiptap/core").Editor;
  return { editor, dispatch, linkedContentType, nodeAt };
}

describe("convertMermaidToExcalidraw", () => {
  beforeEach(() => {
    mockEmit.mockClear();
    document.body.innerHTML = "";
  });

  it("does nothing when the user cancels the confirmation dialog", async () => {
    const { editor } = buildFakeEditor();
    convertMermaidToExcalidraw(editor, () => 5, "graph TD\nA-->B");

    // Flush the dialog into the DOM before clicking.
    await flush();
    clickConvertConfirmButton("mermaid-convert-cancel-btn");
    await flush();

    expect(mockEmit).not.toHaveBeenCalled();
  });

  it("emits diagram:open-excalidraw with the mermaid source on confirm", async () => {
    const { editor } = buildFakeEditor();
    convertMermaidToExcalidraw(editor, () => 5, "graph TD\nA-->B");

    await flush();
    clickConvertConfirmButton("mermaid-convert-confirm-btn");
    await flush();

    expect(mockEmit).toHaveBeenCalledWith(
      "diagram:open-excalidraw",
      expect.objectContaining({
        snapshot: "",
        mermaidSource: "graph TD\nA-->B",
      }),
    );
  });

  it("backs up the mermaid source and replaces the node on EXCALIDRAW_SAVED", async () => {
    const { editor, dispatch, linkedContentType, nodeAt } = buildFakeEditor();
    convertMermaidToExcalidraw(editor, () => 5, "graph TD\nA-->B");

    await flush();
    clickConvertConfirmButton("mermaid-convert-confirm-btn");
    await flush();

    const openCall = mockEmit.mock.calls.find(
      (c) => c[0] === "diagram:open-excalidraw",
    );
    const requestId = openCall?.[1]?.requestId;
    expect(requestId).toEqual(expect.any(String));

    mockEmit.mockClear();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.EXCALIDRAW_SAVED,
          requestId,
          snapshot: '{"elements":[]}',
        },
      }),
    );

    // Backup file created with the original mermaid source.
    const createFileCall = mockEmit.mock.calls.find(
      (c) => c[0] === "linkedContent:createFile",
    );
    expect(createFileCall?.[1]).toEqual(
      expect.objectContaining({
        content: "graph TD\nA-->B",
        filename: expect.stringMatching(/-mermaid-\d+\.mmd$/),
      }),
    );

    // Node replaced with a linkedContent/drawing node at the mermaid node's span.
    expect(linkedContentType.create).toHaveBeenCalledWith(
      { format: "drawing", mode: "inline", filePath: null, name: null },
      expect.anything(),
    );
    expect(dispatch).toHaveBeenCalled();
    void nodeAt;
  });

  it("aborts the replacement if the block is no longer a mermaid node", async () => {
    const { editor, dispatch } = buildFakeEditor("paragraph");
    convertMermaidToExcalidraw(editor, () => 5, "graph TD\nA-->B");

    await flush();
    clickConvertConfirmButton("mermaid-convert-confirm-btn");
    await flush();

    const openCall = mockEmit.mock.calls.find(
      (c) => c[0] === "diagram:open-excalidraw",
    );
    const requestId = openCall?.[1]?.requestId;

    mockEmit.mockClear();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.EXCALIDRAW_SAVED,
          requestId,
          snapshot: '{"elements":[]}',
        },
      }),
    );

    expect(mockEmit).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
