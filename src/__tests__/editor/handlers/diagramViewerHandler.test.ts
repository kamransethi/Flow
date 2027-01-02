/** OPEN_DIAGRAM_VIEWER (spec 170): one viewer tab per diagram, reused. */

import * as vscode from "vscode";
import {
  plugin,
  registerDiagramViewerHandler,
} from "../../../editor/handlers/diagramViewerHandler";
import { resetDiagramViewers } from "../../../editor/diagramViewerPanel";
import { ALL_HANDLER_PLUGINS } from "../../../editor/handlers";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: () => ({ theme: "light" }),
}));

const win = vscode.window as unknown as { createWebviewPanel: jest.Mock };
const extensionUri = vscode.Uri.file("/ext");
const SVG = `<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>`;

async function send(payload: Record<string, unknown>) {
  const router = makeRouter();
  registerDiagramViewerHandler(router as never, extensionUri as never);
  const ctx = buildTestContext();
  await router.dispatch(
    MessageType.OPEN_DIAGRAM_VIEWER,
    { type: MessageType.OPEN_DIAGRAM_VIEWER, ...payload },
    ctx,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  resetDiagramViewers();
});

describe("OPEN_DIAGRAM_VIEWER", () => {
  it("is registered through the handler barrel", () => {
    expect(ALL_HANDLER_PLUGINS).toContain(plugin);
  });

  it("opens a tab in the editor's own group with the snapshot", async () => {
    await send({ kind: "mermaid", index: 2, svg: SVG });
    expect(win.createWebviewPanel).toHaveBeenCalledTimes(1);
    const [viewType, title, column] = win.createWebviewPanel.mock.calls[0];
    expect(viewType).toBe("flow.diagramViewer");
    expect(title).toBe("Mermaid 2 · test.md");
    expect(column).toEqual({
      viewColumn: vscode.ViewColumn.Active,
      preserveFocus: false,
    });
    const panel = win.createWebviewPanel.mock.results[0].value;
    expect(panel.webview.html).toContain("diagram-viewer.js");
    // The snapshot travels in the init block with "<" escaped.
    expect(panel.webview.html).toContain("\\u003csvg");
    expect(panel.webview.html).not.toContain("<rect");
  });

  it("reuses the tab for the same diagram and refreshes it", async () => {
    await send({ kind: "ofk", index: 1, svg: SVG });
    await send({ kind: "ofk", index: 1, svg: SVG.replace("5", "7") });
    expect(win.createWebviewPanel).toHaveBeenCalledTimes(1);
    const panel = win.createWebviewPanel.mock.results[0].value;
    expect(panel.reveal).toHaveBeenCalled();
    expect(panel.webview.html).toContain('width=\\"7\\"');
  });

  it("opens separate tabs for different diagrams", async () => {
    await send({ kind: "ofk", index: 1, svg: SVG });
    await send({ kind: "mermaid", index: 1, svg: SVG });
    expect(win.createWebviewPanel).toHaveBeenCalledTimes(2);
  });

  it("opens the viewer for every registry viewer kind (spec 215, spec 276)", async () => {
    for (const kind of ["mermaid", "ofk", "d2", "dot"]) {
      await send({ kind, index: 1, svg: SVG });
    }
    expect(win.createWebviewPanel).toHaveBeenCalledTimes(4);
  });

  it("does not open the source viewer for modeler rows", async () => {
    for (const kind of ["bpmn", "dmn"]) {
      await send({ kind, index: 1, svg: SVG });
    }
    expect(win.createWebviewPanel).not.toHaveBeenCalled();
  });

  it("passes inline source and linked file info to the viewer", async () => {
    await send({
      kind: "d2",
      index: 1,
      svg: SVG,
      source: "a -> b",
      filePath: "media/net.d2",
      editorLabel: "Open in D2 source",
    });
    const panel = win.createWebviewPanel.mock.results[0].value;
    expect(panel.webview.html).toContain("a -> b");
    expect(panel.webview.html).toContain("media/net.d2");
    expect(panel.webview.html).toContain("Open in D2 source");
  });

  it("keeps inline and linked diagrams of the same kind in separate tabs", async () => {
    await send({ kind: "ofk", index: 1, svg: SVG, source: "a" });
    await send({
      kind: "ofk",
      index: 1,
      svg: SVG,
      filePath: "media/platform.ofk",
    });
    expect(win.createWebviewPanel).toHaveBeenCalledTimes(2);
  });

  it("applies Apply to note host-side and rejects non-diagram kinds", async () => {
    const note = ["# Note", "", "```d2", "a -> b", "```", ""].join("\n");
    (vscode.workspace.openTextDocument as jest.Mock).mockResolvedValue({
      uri: vscode.Uri.file("/ws/test.md"),
      eol: 1,
      getText: () => note,
      positionAt: (offset: number) => {
        const before = note.slice(0, offset);
        const lines = before.split("\n");
        return new vscode.Position(
          lines.length - 1,
          lines[lines.length - 1].length,
        );
      },
    });
    const router = makeRouter();
    registerDiagramViewerHandler(router as never, extensionUri as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.OPEN_DIAGRAM_VIEWER,
      {
        type: MessageType.OPEN_DIAGRAM_VIEWER,
        kind: "d2",
        index: 1,
        svg: SVG,
        source: "a -> b",
      },
      ctx,
    );
    const panel = win.createWebviewPanel.mock.results[0].value;
    panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_SAVE,
      text: "x -> y",
      expectedSource: "a -> b",
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.TEXT_DIAGRAM_SAVED,
        ok: true,
        savedText: "x -> y",
      }),
    );
    panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_SAVE,
      text: "forged",
      expectedSource: "changed",
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(
      ctx.sent.filter(
        (m) =>
          (m as { type?: string }).type === MessageType.DIAGRAM_VIEWER_APPLY,
      ),
    ).toHaveLength(0);
  });

  it("reloads an inline fence body from the note on TEXT_DIAGRAM_RELOAD", async () => {
    const note = ["# Note", "", "```d2", "a -> b", "```", ""].join("\n");
    (vscode.workspace.openTextDocument as jest.Mock).mockResolvedValue({
      uri: vscode.Uri.file("/ws/test.md"),
      eol: 1,
      getText: () => note,
      positionAt: (offset: number) => new vscode.Position(0, offset),
    });
    const router = makeRouter();
    registerDiagramViewerHandler(router as never, extensionUri as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.OPEN_DIAGRAM_VIEWER,
      {
        type: MessageType.OPEN_DIAGRAM_VIEWER,
        kind: "d2",
        index: 1,
        svg: SVG,
        source: "old source",
      },
      ctx,
    );
    const panel = win.createWebviewPanel.mock.results[0].value;
    panel.simulateMessage({ type: MessageType.TEXT_DIAGRAM_RELOAD });
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.TEXT_DIAGRAM_DOCUMENT_UPDATE,
        text: "a -> b",
        revision: expect.any(String),
      }),
    );
  });

  it("relays the editor's apply result back to the viewer tab", async () => {
    const router = makeRouter();
    registerDiagramViewerHandler(router as never, extensionUri as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.OPEN_DIAGRAM_VIEWER,
      {
        type: MessageType.OPEN_DIAGRAM_VIEWER,
        kind: "d2",
        index: 1,
        svg: SVG,
        source: "a",
      },
      ctx,
    );
    const panel = win.createWebviewPanel.mock.results[0].value;
    await router.dispatch(
      MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
      {
        type: MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
        kind: "d2",
        index: 1,
        ok: false,
      },
      ctx,
    );
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.DIAGRAM_VIEWER_APPLY_RESULT,
      kind: "d2",
      index: 1,
      ok: false,
    });
  });

  it("ignores malformed requests", async () => {
    await send({ kind: "form", index: 1, svg: SVG });
    await send({ kind: "mermaid", index: 0, svg: SVG });
    await send({ kind: "mermaid", index: 1, svg: "" });
    await send({ kind: "mermaid", index: 1, svg: "x".repeat(30_000_000) });
    expect(win.createWebviewPanel).not.toHaveBeenCalled();
  });
});
