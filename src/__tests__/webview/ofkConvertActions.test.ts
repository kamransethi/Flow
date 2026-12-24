/** @jest-environment jsdom */
/** Spec 168 FR-022/FR-023: Convert to drawing… and Convert to OpenFlowKit… */
import type { Editor } from "@tiptap/core";
import { convertOfkToDrawing } from "../../webview/features/ofkToDrawing";
import { convertMermaidToOfk } from "../../webview/features/mermaidToOfk";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import {
  requestMermaidConversion,
  requestOfkDrawing,
} from "../../webview/extensions/ofkConvertClient";
import {
  cancelButton,
  dialogTitle,
  openDialog,
  primaryButton,
  tick,
} from "../helpers/flowDialogContract";

jest.mock("../../webview/core/extensionEventBus", () => ({
  emitExtensionEvent: jest.fn(),
  onExtensionEvent: jest.fn(),
}));
jest.mock("../../webview/extensions/ofkConvertClient", () => ({
  requestMermaidConversion: jest.fn(),
  requestOfkDrawing: jest.fn(),
}));

function fakeEditor(typeName: string) {
  const replaceWith = jest.fn().mockReturnThis();
  const dispatch = jest.fn();
  const create = jest.fn((...a: unknown[]) => ({ made: a }));
  const tr = { replaceWith };
  const editor = {
    view: {
      dispatch,
      state: {
        doc: { nodeAt: () => ({ type: { name: typeName }, nodeSize: 7 }) },
        tr,
        schema: {
          text: (t: string) => ({ text: t }),
          nodes: { linkedContent: { create }, ofk: { create } },
        },
      },
    },
  } as unknown as Editor;
  return { editor, replaceWith, dispatch, create };
}

beforeEach(() => {
  document.body.innerHTML = "";
  jest.clearAllMocks();
});

describe("convertOfkToDrawing", () => {
  it("confirms, backs up the source and replaces the node with a drawing", async () => {
    (requestOfkDrawing as jest.Mock).mockResolvedValue({ scene: '{"a":1}' });
    const f = fakeEditor("ofk");
    const done = convertOfkToDrawing(f.editor, () => 3, "a -> b", null);
    await tick();
    expect(dialogTitle()).toBe("Convert diagram to drawing");
    primaryButton().click();
    expect(await done).toBe(true);
    expect(emitExtensionEvent).toHaveBeenCalledWith(
      "linkedContent:createFile",
      expect.objectContaining({
        content: "a -> b",
        filename: expect.stringMatching(/-ofk-\d+\.ofk$/),
      }),
    );
    expect(f.create).toHaveBeenCalledWith(
      expect.objectContaining({ format: "drawing" }),
      { text: '{"a":1}' },
    );
    expect(f.replaceWith).toHaveBeenCalledWith(3, 10, expect.anything());
    expect(f.dispatch).toHaveBeenCalledTimes(1);
  });

  it("changes nothing when cancelled", async () => {
    const f = fakeEditor("ofk");
    const done = convertOfkToDrawing(f.editor, () => 0, "x", null);
    await tick();
    cancelButton().click();
    expect(await done).toBe(false);
    expect(requestOfkDrawing).not.toHaveBeenCalled();
    expect(f.dispatch).not.toHaveBeenCalled();
  });

  it("shows a notice and changes nothing when the host fails", async () => {
    (requestOfkDrawing as jest.Mock).mockResolvedValue({
      scene: null,
      error: "nothing to draw",
    });
    const f = fakeEditor("ofk");
    const done = convertOfkToDrawing(f.editor, () => 0, "x", null);
    await tick();
    primaryButton().click();
    expect(await done).toBe(false);
    expect(openDialog()?.textContent).toContain("nothing to draw");
    expect(f.dispatch).not.toHaveBeenCalled();
    expect(emitExtensionEvent).not.toHaveBeenCalled();
  });
});

describe("convertMermaidToOfk", () => {
  it("lists losses, then replaces the block in one transaction", async () => {
    (requestMermaidConversion as jest.Mock).mockResolvedValue({
      ok: true,
      dsl: "flowchart\n a -> b\n",
      losses: [{ line: 2, message: "style dropped" }],
    });
    const f = fakeEditor("mermaid");
    const done = convertMermaidToOfk(f.editor, () => 1, "flowchart LR");
    await tick();
    await tick();
    expect(dialogTitle()).toBe("Convert diagram to OpenFlowKit");
    expect(openDialog()?.textContent).toContain("Line 2: style dropped");
    primaryButton().click();
    expect(await done).toBe(true);
    expect(f.create).toHaveBeenCalledWith({}, { text: "flowchart\n a -> b" });
    expect(f.dispatch).toHaveBeenCalledTimes(1);
  });

  it("shows a notice for unsupported types and changes nothing", async () => {
    (requestMermaidConversion as jest.Mock).mockResolvedValue({
      ok: false,
      losses: [],
      message: "gantt is not supported",
    });
    const f = fakeEditor("mermaid");
    expect(await convertMermaidToOfk(f.editor, () => 1, "gantt")).toBe(false);
    expect(openDialog()?.textContent).toContain("gantt is not supported");
    expect(f.dispatch).not.toHaveBeenCalled();
  });

  it("changes nothing when the confirmation is cancelled", async () => {
    (requestMermaidConversion as jest.Mock).mockResolvedValue({
      ok: true,
      dsl: "x",
      losses: [],
    });
    const f = fakeEditor("mermaid");
    const done = convertMermaidToOfk(f.editor, () => 1, "flowchart");
    await tick();
    await tick();
    cancelButton().click();
    expect(await done).toBe(false);
    expect(f.dispatch).not.toHaveBeenCalled();
  });
});
