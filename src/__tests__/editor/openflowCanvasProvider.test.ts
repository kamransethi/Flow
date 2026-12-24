/**
 * OpenFlowKit canvas custom editor (spec 174): document model, panel wiring,
 * the agent bridge seam and the missing-bundle fallback (R9).
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  OPENFLOW_CANVAS_UNAVAILABLE,
  OPENFLOW_CANVAS_VIEW_TYPE,
  OpenflowCanvasProvider,
  registerOpenflowCanvasEditor,
} from "../../editor/openflowCanvasProvider";
import { OpenflowCanvasDocument } from "../../editor/openflowCanvasDocument";

const ctx = {
  extensionUri: vscode.Uri.file("/ext"),
} as unknown as vscode.ExtensionContext;
const token = {} as vscode.CancellationToken;

const files = new Map<string, string>();
const fsMock = vscode.workspace.fs as unknown as {
  readFile: jest.Mock;
  writeFile: jest.Mock;
};
const key = (uri: vscode.Uri) => uri.toString();
const INDEX = key(
  vscode.Uri.joinPath(ctx.extensionUri, "dist", "ofk-canvas", "index.html"),
);

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  fsMock.readFile.mockImplementation(async (uri: vscode.Uri) => {
    const text = files.get(key(uri));
    if (text === undefined) throw new Error(`ENOENT ${key(uri)}`);
    return new TextEncoder().encode(text);
  });
  fsMock.writeFile.mockImplementation(
    async (uri: vscode.Uri, data: Uint8Array) => {
      files.set(key(uri), new TextDecoder().decode(data));
    },
  );
});

const diagram = vscode.Uri.file("/ws/a.openflow.json");

async function openPanel(provider: OpenflowCanvasProvider) {
  const document = await provider.openCustomDocument(
    diagram,
    {} as vscode.CustomDocumentOpenContext,
    token,
  );
  const panel = makeMockPanel();
  await provider.resolveCustomEditor(
    document,
    panel as unknown as vscode.WebviewPanel,
    token,
  );
  return { document, panel };
}

describe("OpenflowCanvasDocument", () => {
  it("tracks dirty state, save and revert from disk", async () => {
    files.set(key(diagram), "A");
    const doc = await OpenflowCanvasDocument.open(diagram);
    const replaced = jest.fn();
    doc.onDidReplace(replaced);
    expect(doc.applyEdit("B")).toBe(true);
    expect(doc.applyEdit("B")).toBe(false);
    expect(doc.isDirty).toBe(true);
    await doc.save();
    expect(files.get(key(diagram))).toBe("B");
    expect(doc.isDirty).toBe(false);
    doc.applyEdit("C");
    files.set(key(diagram), "D");
    await doc.revert();
    expect(doc.text).toBe("D");
    expect(replaced).toHaveBeenCalledWith("D");
  });

  it("restores a hot-exit backup as dirty text", async () => {
    files.set(key(diagram), "A");
    const backup = vscode.Uri.file("/bk/1");
    files.set(key(backup), "UNSAVED");
    const doc = await OpenflowCanvasDocument.open(diagram, backup.toString());
    expect(doc.text).toBe("UNSAVED");
    expect(doc.isDirty).toBe(true);
  });
});

describe("OpenflowCanvasProvider", () => {
  it("registers the custom editor under its view type", () => {
    const register = jest.fn(() => ({ dispose: jest.fn() }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    registerOpenflowCanvasEditor(ctx);
    expect(register).toHaveBeenCalledWith(
      OPENFLOW_CANVAS_VIEW_TYPE,
      expect.any(OpenflowCanvasProvider),
      expect.objectContaining({ supportsMultipleEditorsPerDocument: false }),
    );
  });

  it("loads the document on READY, applies edits and answers agent requests", async () => {
    files.set(INDEX, "<html><head></head></html>");
    files.set(key(diagram), "TEXT");
    const provider = new OpenflowCanvasProvider(ctx);
    const changed = jest.fn();
    provider.onDidChangeCustomDocument(changed);
    expect(provider.getActiveDocumentInfo()).toBeUndefined();
    await expect(provider.postAgentRequest({ id: "x" })).resolves.toMatchObject(
      { id: "x", ok: false },
    );

    const { document, panel } = await openPanel(provider);
    panel.webview.postMessage.mockResolvedValue(true);
    expect(panel.webview.html).toContain("<base href=");
    expect(panel.webview.html).toContain("Content-Security-Policy");

    panel.simulateMessage({ type: MessageType.OFK_CANVAS_READY });
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.OFK_CANVAS_LOAD,
        text: "TEXT",
        theme: expect.stringMatching(/light|dark/),
      }),
    );

    panel.simulateMessage({
      type: MessageType.OFK_CANVAS_CHANGED,
      text: "NEW",
    });
    expect(document.text).toBe("NEW");
    expect(changed).toHaveBeenCalledTimes(1);

    panel.simulateMessage({
      type: MessageType.OFK_CANVAS_AGENT_HELLO,
      document: { name: "d" },
    });
    expect(provider.getActiveDocumentInfo()).toEqual({ name: "d" });

    const pending = provider.postAgentRequest({ id: "q1" });
    await Promise.resolve();
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.OFK_CANVAS_AGENT_REQUEST,
      request: { id: "q1" },
    });
    panel.simulateMessage({
      type: MessageType.OFK_CANVAS_AGENT_RESULT,
      result: { id: "q1", ok: true, output: 7 },
    });
    await expect(pending).resolves.toEqual({ id: "q1", ok: true, output: 7 });

    await document.revert();
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.OFK_CANVAS_REPLACE,
      text: "TEXT",
    });
  });

  it("R9: without the bundle it warns once and opens the text editor", async () => {
    files.set(key(diagram), "TEXT");
    const provider = new OpenflowCanvasProvider(ctx);
    const first = await openPanel(provider);
    // Disposing inside resolveCustomEditor makes VS Code report
    // "OverlayWebview has been disposed"; the panel closes on the next turn.
    expect(first.panel.dispose).not.toHaveBeenCalled();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(first.panel.dispose).toHaveBeenCalled();
    await openPanel(provider);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      diagram,
      "default",
    );
    const warnings = (
      vscode.window.showWarningMessage as jest.Mock
    ).mock.calls.filter((c) => c[0] === OPENFLOW_CANVAS_UNAVAILABLE);
    expect(warnings).toHaveLength(1);
  });
});
