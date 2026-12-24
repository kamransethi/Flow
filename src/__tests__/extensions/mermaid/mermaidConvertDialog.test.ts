/** @jest-environment jsdom */

import type { Editor } from "@tiptap/core";
import { convertMermaidToExcalidraw } from "../../../webview/features/mermaidToExcalidraw";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import {
  cancelButton,
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  tick,
} from "../../helpers/flowDialogContract";

jest.mock("../../../webview/core/extensionEventBus", () => ({
  emitExtensionEvent: jest.fn(),
}));
jest.mock(
  "../../../webview/extensions/contentRenderers/excalidrawRenderer",
  () => ({ excalidrawRenderer: { extractSavedContent: jest.fn() } }),
);

const editor = {} as Editor;

beforeEach(() => {
  document.body.innerHTML = "";
  (emitExtensionEvent as jest.Mock).mockClear();
});

describe("convert mermaid to drawing confirmation", () => {
  it("has one primary, Cancel to its left, and a verb-first title", () => {
    convertMermaidToExcalidraw(editor, () => 0, "graph TD");
    expect(dialogTitle()).toBe("Convert diagram to Excalidraw drawing");
    expectFlowFooter("Convert to drawing");
    expect(
      document.querySelector("#mermaid-convert-confirm-btn"),
    ).not.toBeNull();
  });

  it("opens the drawing panel only after confirming", async () => {
    convertMermaidToExcalidraw(editor, () => 0, "graph TD");
    document
      .querySelector<HTMLButtonElement>("#mermaid-convert-confirm-btn")!
      .click();
    await tick();
    await tick();
    expect(emitExtensionEvent).toHaveBeenCalledWith(
      "diagram:open-excalidraw",
      expect.objectContaining({ mermaidSource: "graph TD" }),
    );
  });

  it("does nothing when cancelled", async () => {
    convertMermaidToExcalidraw(editor, () => 0, "graph TD");
    cancelButton().click();
    await tick();
    await tick();
    expect(emitExtensionEvent).not.toHaveBeenCalled();
  });

  it("Escape cancels and a backdrop click does nothing", async () => {
    convertMermaidToExcalidraw(editor, () => 0, "graph TD");
    await expectEscapeCancelsBackdropInert(() => openDialog() === null);
    expect(emitExtensionEvent).not.toHaveBeenCalled();
  });
});
