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

  it("creates a webview panel with viewType flowDrawing", async () => {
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
        requestId: "e1",
        snapshot: '{"elements":[]}',
      },
      ctx,
    );

    expect(createPanel).toHaveBeenCalledWith(
      "flowDrawing",
      "Drawing — test.md",
      vscode.ViewColumn.Beside,
      expect.objectContaining({ enableScripts: true }),
    );
  });

  it("posts EXCALIDRAW_SAVED when the panel saves", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e1",
        snapshot: "",
      },
      ctx,
    );

    panel.simulateMessage({
      type: MessageType.EXCALIDRAW_PANEL_SAVE,
      requestId: "e1",
      snapshot: '{"elements":[1]}',
      svg: "<svg/>",
    });

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.EXCALIDRAW_SAVED,
        requestId: "e1",
        snapshot: '{"elements":[1]}',
      }),
    ]);
  });

  it("disposes the panel on cancel", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    const router = makeRouter();
    registerExcalidrawHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.OPEN_EXCALIDRAW_EDITOR,
      {
        type: MessageType.OPEN_EXCALIDRAW_EDITOR,
        requestId: "e1",
        snapshot: "",
      },
      ctx,
    );

    panel.simulateMessage({ type: MessageType.EXCALIDRAW_PANEL_CANCEL });
    expect(panel.dispose).toHaveBeenCalled();
  });
});
