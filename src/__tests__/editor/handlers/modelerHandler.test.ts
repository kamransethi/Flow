/**
 * Tests for modelerHandler.ts — covers registerModelerHandlers,
 * handleModelerOpen, and handleModelerPreviewRequest.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { registerModelerHandlers } from "../../../editor/handlers/modelerHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import { makeMockPanel } from "../../../__mocks__/vscode";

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

const BPMN_ORIGIN = { index: 1, body: "<bpmn/>" };

describe("registerModelerHandlers", () => {
  it("registers MODELER_OPEN handler", () => {
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.MODELER_OPEN)).toBe(true);
  });

  it("registers MODELER_PANEL_PREVIEW (off-screen render result) handler", () => {
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.MODELER_PANEL_PREVIEW)).toBe(true);
  });

  it("registers MODELER_PREVIEW_REQUEST handler", () => {
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.MODELER_PREVIEW_REQUEST)).toBe(true);
  });
});

describe("handleModelerOpen", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a webview panel with the correct viewType", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "<bpmn/>",
        origin: BPMN_ORIGIN,
      },
      ctx,
    );

    expect(createPanel).toHaveBeenCalledWith(
      "flowBpmn",
      "BPMN process \u2014 test.md",
      vscode.ViewColumn.Active,
      expect.objectContaining({ enableScripts: true }),
    );
    expect(panel.webview.html).toContain('"mode":"block"');
  });

  it("ignores a format that has no compatible modeler", async () => {
    const createPanel = jest.spyOn(vscode.window, "createWebviewPanel");
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "mermaid",
        requestId: "r1",
        content: "<x/>",
      },
      buildTestContext(),
    );
    expect(createPanel).not.toHaveBeenCalled();
  });

  it("escapes markup in the init data and the title", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "</script><script>alert(1)</script>",
        origin: BPMN_ORIGIN,
      },
      buildTestContext(),
    );
    expect(panel.webview.html).not.toContain("</script><script>alert(1)");
  });

  it("applies the BPMN fence from the host and disposes the panel", async () => {
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true as never);
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext({
      document: noteDoc("# Note\n\n```bpmn\n<bpmn/>\n```\n"),
    });

    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "<bpmn/>",
        origin: BPMN_ORIGIN,
      },
      ctx,
    );

    // Simulate the inner BPMN editor saving
    panel.simulateMessage({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "bpmn",
      requestId: "r1",
      content: "<updated/>",
      svg: "<svg/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(applyEdit).toHaveBeenCalledTimes(1);
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    const replaces = (edit as unknown as { replaces: Array<{ text: string }> })
      .replaces;
    expect(replaces[0].text).toMatch(
      /^<updated\/>\n<!-- flow-preview: [A-Za-z0-9+/=]+ -->\n$/,
    );
    expect(ctx.sent).toEqual([]);
    expect(panel.dispose).toHaveBeenCalled();
    applyEdit.mockRestore();
  });

  it("keeps the panel open and posts an error when Apply fails", async () => {
    const applyEdit = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(false as never);
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext({
      document: noteDoc("```bpmn\n<bpmn/>\n```\n"),
    });
    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "<bpmn/>",
        origin: BPMN_ORIGIN,
      },
      ctx,
    );
    panel.simulateMessage({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "bpmn",
      requestId: "r1",
      content: "<updated/>",
      svg: "<svg/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(panel.dispose).not.toHaveBeenCalled();
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.MODELER_PANEL_SAVE_RESULT,
        format: "bpmn",
        requestId: "r1",
        ok: false,
        error: expect.stringContaining("rejected"),
      }),
    );
    applyEdit.mockRestore();
  });

  it("disposes the panel when cancel command is received", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "bpmn",
        requestId: "r1",
        content: "",
        origin: BPMN_ORIGIN,
      },
      ctx,
    );

    panel.simulateMessage({
      type: MessageType.MODELER_PANEL_CANCEL,
      format: "bpmn",
    });
    expect(panel.dispose).toHaveBeenCalled();
  });

  describe("panel link navigation", () => {
    async function openPanel(ctx = buildTestContext()) {
      const panel = makeMockPanel();
      jest
        .spyOn(vscode.window, "createWebviewPanel")
        .mockReturnValue(panel as never);
      const router = makeRouter();
      registerModelerHandlers(router as never, mockExtContext);
      await router.dispatch(
        MessageType.MODELER_OPEN,
        {
          type: MessageType.MODELER_OPEN,
          format: "bpmn",
          requestId: "r1",
          content: "<bpmn/>",
          origin: BPMN_ORIGIN,
        },
        ctx,
      );
      return panel;
    }

    it("opens external links and rejects unsafe schemes", async () => {
      const panel = await openPanel();
      panel.simulateMessage({
        type: MessageType.OPEN_EXTERNAL_LINK,
        url: "https://example.com/review",
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(vscode.env.openExternal).toHaveBeenCalledWith(
        expect.objectContaining({ uri: "https://example.com/review" }),
      );

      (vscode.env.openExternal as jest.Mock).mockClear();
      panel.simulateMessage({
        type: MessageType.OPEN_EXTERNAL_LINK,
        url: "javascript:alert(1)",
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(vscode.env.openExternal).not.toHaveBeenCalled();
    });

    it("opens workspace file links relative to the note document", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bpmn-panel-link-"));
      try {
        const notePath = path.join(tmpDir, "note.md");
        const targetPath = path.join(tmpDir, "linked.txt");
        fs.writeFileSync(notePath, "# Note");
        fs.writeFileSync(targetPath, "linked");
        const base = buildTestContext();
        const ctx = buildTestContext({
          document: {
            ...base.document,
            uri: vscode.Uri.file(notePath),
            fileName: notePath,
          } as never,
        });
        const openTextDocument = jest
          .spyOn(vscode.workspace, "openTextDocument")
          .mockResolvedValue({ uri: vscode.Uri.file(targetPath) } as never);
        const showTextDocument = jest
          .spyOn(vscode.window, "showTextDocument")
          .mockResolvedValue(undefined as never);

        const panel = await openPanel(ctx);
        panel.simulateMessage({
          type: MessageType.OPEN_FILE_LINK,
          path: "./linked.txt",
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(openTextDocument).toHaveBeenCalledWith(
          expect.objectContaining({ fsPath: targetPath }),
        );
        expect(showTextDocument).toHaveBeenCalled();
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it("warns when a block-panel file link target is missing", async () => {
      const panel = await openPanel();
      const warn = jest
        .spyOn(vscode.window, "showWarningMessage")
        .mockResolvedValue(undefined as never);
      panel.simulateMessage({
        type: MessageType.OPEN_FILE_LINK,
        path: "./missing-file.md",
      });
      for (let i = 0; i < 100 && warn.mock.calls.length === 0; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(warn).toHaveBeenCalledWith("File not found: ./missing-file.md");
    });
  });
});

describe("handleGenerateBpmnPreview (off-screen, UX review P-20)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("opens no panel; asks the main webview to render off-screen", async () => {
    const createPanel = jest.spyOn(vscode.window, "createWebviewPanel");

    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_PREVIEW_REQUEST,
      {
        type: MessageType.MODELER_PREVIEW_REQUEST,
        format: "bpmn",
        requestId: "p1",
        content: "<bpmn/>",
      },
      ctx,
    );

    expect(createPanel).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([
      {
        type: MessageType.MODELER_RENDER_PREVIEW,
        format: "bpmn",
        requestId: "p1",
        content: "<bpmn/>",
        scriptUri: expect.stringContaining("dist/bpmn-panel.js"),
      },
    ]);
  });

  it("relays the rendered SVG as MODELER_PREVIEW_GENERATED", async () => {
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_PANEL_PREVIEW,
      {
        type: MessageType.MODELER_PANEL_PREVIEW,
        format: "bpmn",
        requestId: "p1",
        svg: "<svg/>",
      },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MODELER_PREVIEW_GENERATED,
        format: "bpmn",
        requestId: "p1",
        svg: "<svg/>",
      },
    ]);
  });

  it("relays a failed render as an empty preview", async () => {
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_PANEL_PREVIEW,
      {
        type: MessageType.MODELER_PANEL_PREVIEW,
        format: "bpmn",
        requestId: "p2",
        svg: "",
        error: "bad xml",
      },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MODELER_PREVIEW_GENERATED,
        format: "bpmn",
        requestId: "p2",
        svg: "",
      },
    ]);
  });

  it("opens the DMN block panel and requests its preview from dmn-panel.js", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "dmn",
        requestId: "d1",
        content: "<definitions/>",
        origin: { index: 1, body: "<definitions/>" },
      },
      ctx,
    );
    expect(createPanel).toHaveBeenCalledWith(
      "flowDmn",
      "DMN decision \u2014 test.md",
      expect.anything(),
      expect.objectContaining({ enableScripts: true }),
    );
    expect(panel.webview.html).toContain("dmn-panel.js");

    await router.dispatch(
      MessageType.MODELER_PREVIEW_REQUEST,
      {
        type: MessageType.MODELER_PREVIEW_REQUEST,
        format: "dmn",
        requestId: "p3",
        content: "<definitions/>",
      },
      ctx,
    );
    expect(ctx.sent).toContainEqual({
      type: MessageType.MODELER_RENDER_PREVIEW,
      format: "dmn",
      requestId: "p3",
      content: "<definitions/>",
      scriptUri: expect.stringContaining("dist/dmn-panel.js"),
    });
  });

  it("opens the Form designer block panel and skips its absent preview codec", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerModelerHandlers(router as never, mockExtContext);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.MODELER_OPEN,
      {
        type: MessageType.MODELER_OPEN,
        format: "form",
        requestId: "f1",
        content: '{"type":"default","components":[]}',
        origin: { index: 1, body: '{"type":"default","components":[]}' },
      },
      ctx,
    );
    expect(createPanel).toHaveBeenCalledWith(
      "flowForm",
      "Form \u2014 test.md",
      expect.anything(),
      expect.objectContaining({ enableScripts: true }),
    );
    expect(panel.webview.html).toContain("form-panel.js");

    await router.dispatch(
      MessageType.MODELER_PREVIEW_REQUEST,
      {
        type: MessageType.MODELER_PREVIEW_REQUEST,
        format: "form",
        requestId: "p4",
        content: '{"type":"default","components":[]}',
      },
      ctx,
    );
    expect(ctx.sent).not.toContainEqual(
      expect.objectContaining({
        type: MessageType.MODELER_RENDER_PREVIEW,
        format: "form",
      }),
    );
  });
});
