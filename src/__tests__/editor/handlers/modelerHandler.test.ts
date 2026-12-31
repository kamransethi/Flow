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
      },
      ctx,
    );

    expect(createPanel).toHaveBeenCalledWith(
      "flowBpmn",
      "BPMN process \u2014 test.md",
      vscode.ViewColumn.Beside,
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
      },
      buildTestContext(),
    );
    expect(panel.webview.html).not.toContain("</script><script>alert(1)");
  });

  it("posts MODELER_SAVED to the editor webview when the panel saves", async () => {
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
        content: "<bpmn/>",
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

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.MODELER_SAVED,
        format: "bpmn",
        requestId: "r1",
        content: "<updated/>",
        svg: "<svg/>",
      }),
    ]);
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
