/**
 * Tests for excalidrawHandler.ts — covers registerExcalidrawHandlers.
 */

import * as vscode from "vscode";

// Mock @excalidraw/excalidraw for Jest Node environment
jest.mock(
  "@excalidraw/excalidraw",
  () => ({
    exportToSvg: jest.fn().mockImplementation(() => {
      return document.createElementNS("http://www.w3.org/2000/svg", "svg");
    }),
  }),
  { virtual: true },
);

import { registerExcalidrawHandlers } from "../../../editor/handlers/excalidrawHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import { makeMockPanel } from "../../../__mocks__/vscode";
import * as logger from "../../../core/logger";

const mockExtContext = {
  extensionUri: vscode.Uri.file("/ext"),
} as unknown as vscode.ExtensionContext;

function noteDoc(text: string) {
  return {
    uri: vscode.Uri.file("/workspace/test.md"),
    getText: jest.fn(() => text),
    languageId: "markdown",
    fileName: "/workspace/test.md",
    lineCount: text.split("\n").length,
    lineAt: jest.fn(),
    positionAt: jest.fn((offset: number) => {
      const before = text.slice(0, offset);
      const lines = before.split("\n");
      return new vscode.Position(
        lines.length - 1,
        lines[lines.length - 1].length,
      );
    }),
    eol: vscode.EndOfLine.LF,
  } as unknown as vscode.TextDocument;
}

const DRAWING_NOTE = [
  "# Note",
  "",
  "```drawing",
  '{"elements":[]}',
  "```",
  "",
].join("\n");
const DRAWING_ORIGIN = { index: 1, body: '{"elements":[]}' };

describe("registerExcalidrawHandlers", () => {
  it("registers OPEN_EXCALIDRAW_EDITOR handler", () => {
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.OPEN_EXCALIDRAW_EDITOR)).toBe(true);
  });

  it("registers GENERATE_EXCALIDRAW_PREVIEW handler", () => {
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.GENERATE_EXCALIDRAW_PREVIEW)).toBe(
      true,
    );
  });
});

describe("handleGenerateExcalidrawPreview", () => {
  it("generates excalidraw preview and posts EXCALIDRAW_PREVIEW_GENERATED", async () => {
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GENERATE_EXCALIDRAW_PREVIEW,
      {
        type: MessageType.GENERATE_EXCALIDRAW_PREVIEW,
        requestId: "p1",
        json: '{"elements":[],"appState":{}}',
      },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.EXCALIDRAW_PREVIEW_GENERATED,
        requestId: "p1",
      }),
    ]);
  });
});

describe("handleGenerateExcalidrawPreview in the extension host", () => {
  it("renders with the built-in renderer, never loads Excalidraw, logs no warning", async () => {
    // Excalidraw's exportToSvg cannot run in Node (no DOM, JSON import
    // attributes), so the handler must not try it and warn on every preview.
    const excalidraw = jest.requireMock("@excalidraw/excalidraw") as {
      exportToSvg: jest.Mock;
    };
    excalidraw.exportToSvg.mockClear();
    const warnSpy = jest.spyOn(logger, "logWarn");
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();
    const json = JSON.stringify({
      elements: [
        { id: "r", type: "rectangle", x: 0, y: 0, width: 50, height: 20 },
      ],
    });

    await router.dispatch(
      MessageType.GENERATE_EXCALIDRAW_PREVIEW,
      { type: MessageType.GENERATE_EXCALIDRAW_PREVIEW, requestId: "p2", json },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        requestId: "p2",
        svg: expect.stringContaining("<rect"),
      }),
    ]);
    expect(excalidraw.exportToSvg).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("handleOpenExcalidrawEditor", () => {
  beforeEach(() => jest.clearAllMocks());

  async function openBlock() {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext({ document: noteDoc(DRAWING_NOTE) });
    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e1",
        snapshot: '{"elements":[]}',
        origin: DRAWING_ORIGIN,
      },
      ctx,
    );
    return { panel, createPanel, ctx };
  }

  it("opens a block drawing full-width in the active column", async () => {
    const { createPanel } = await openBlock();
    expect(createPanel).toHaveBeenCalledWith(
      "flowDrawing",
      "Drawing — test.md",
      vscode.ViewColumn.Active,
      expect.objectContaining({ enableScripts: true }),
    );
  });

  it("ignores a block open without a note fence origin", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e1",
        snapshot: "{}",
      },
      buildTestContext({ document: noteDoc(DRAWING_NOTE) }),
    );
    expect(createPanel).not.toHaveBeenCalled();
  });

  it("keeps Mermaid conversion beside the note and replies to the webview", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e-conv",
        snapshot: "",
        mermaidSource: "flowchart TD\nA-->B",
      },
      ctx,
    );
    expect(createPanel).toHaveBeenCalledWith(
      "flowDrawing",
      "Drawing — test.md",
      vscode.ViewColumn.Beside,
      expect.objectContaining({ enableScripts: true }),
    );
    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e-conv",
      snapshot: '{"elements":[1]}',
      svg: "<svg/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.EXCALIDRAW_SAVED,
        requestId: "e-conv",
        snapshot: '{"elements":[1]}',
      }),
    ]);
    expect(panel.dispose).toHaveBeenCalled();
  });

  it("applies the drawing fence from the host and disposes the panel", async () => {
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true as never);
    const { panel, ctx } = await openBlock();
    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e1",
      snapshot: '{"elements":[1]}',
      svg: "<svg/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(applyEdit).toHaveBeenCalledTimes(1);
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    const replaces = (edit as unknown as { replaces: Array<{ text: string }> })
      .replaces;
    expect(replaces[0].text).toBe(
      `${JSON.stringify({ elements: [1], __svgPreview: "<svg/>" })}\n`,
    );
    expect(ctx.sent).toEqual([]);
    expect(panel.dispose).toHaveBeenCalled();
    applyEdit.mockRestore();
  });

  it("keeps the panel open and posts an error when the note block changed", async () => {
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true as never);
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext({
      document: noteDoc(
        DRAWING_NOTE.replace('{"elements":[]}', '{"elements":[9]}'),
      ),
    });
    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e1",
        snapshot: '{"elements":[]}',
        origin: DRAWING_ORIGIN,
      },
      ctx,
    );
    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e1",
      snapshot: '{"elements":[1]}',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(applyEdit).not.toHaveBeenCalled();
    expect(panel.dispose).not.toHaveBeenCalled();
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.EXCALIDRAW_PANEL_SAVE_RESULT,
        requestId: "e1",
        ok: false,
        error: expect.stringContaining("Nothing was saved"),
      }),
    );
    applyEdit.mockRestore();
  });

  it("does not apply twice when Apply is clicked while a save is in flight", async () => {
    let release: ((value: boolean) => void) | undefined;
    const applyEdit = jest.spyOn(vscode.workspace, "applyEdit").mockReturnValue(
      new Promise<boolean>((resolve) => {
        release = resolve;
      }) as never,
    );
    const { panel } = await openBlock();
    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e1",
      snapshot: '{"elements":[1]}',
    });
    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e1",
      snapshot: '{"elements":[2]}',
    });
    await Promise.resolve();
    expect(applyEdit).toHaveBeenCalledTimes(1);
    release?.(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(panel.dispose).toHaveBeenCalledTimes(1);
    applyEdit.mockRestore();
  });

  it("disposes the panel on cancel", async () => {
    const { panel } = await openBlock();
    panel.simulateMessage({ type: MessageType.EXCALIDRAW_PANEL_CANCEL });
    expect(panel.dispose).toHaveBeenCalled();
  });
});
