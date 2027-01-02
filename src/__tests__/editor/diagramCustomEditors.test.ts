/**
 * File custom editors (spec 125 WP-C2):
 *  - .bpmn: rendered once; webview edits become WorkspaceEdits (VS Code dirty
 *    state, Cmd/Ctrl+S); external changes are pushed in place; no reload.
 *  - .excalidraw (`flow.drawing`): DrawingDocument model with
 *    open, edit → dirty, save, revert and backup.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  DRAWING_VIEW_TYPE,
  DrawingFileEditorProvider,
  registerDiagramCustomEditors,
} from "../../editor/diagramCustomEditors";
import {
  ModelerTextEditorProvider,
  modelerFormat,
  registerModelerTextEditor,
} from "../../editor/modelerPanel";
import { DrawingDocument } from "../../editor/drawingDocument";

const ctx = {
  extensionUri: vscode.Uri.file("/ext"),
} as unknown as vscode.ExtensionContext;
const token = {} as vscode.CancellationToken;

type Panel = ReturnType<typeof makeMockPanel> & { title?: string };

/** In-memory files behind the mocked workspace.fs. */
const files = new Map<string, string>();
const fsMock = vscode.workspace.fs as unknown as {
  readFile: jest.Mock;
  writeFile: jest.Mock;
  delete: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  fsMock.readFile.mockImplementation(async (uri: vscode.Uri) => {
    const text = files.get(uri.toString());
    if (text === undefined) throw new Error(`ENOENT ${uri.toString()}`);
    return new TextEncoder().encode(text);
  });
  fsMock.writeFile.mockImplementation(
    async (uri: vscode.Uri, data: Uint8Array) => {
      files.set(uri.toString(), new TextDecoder().decode(data));
    },
  );
});

describe("registerDiagramCustomEditors", () => {
  it("registers the Drawing custom editor", () => {
    const register = jest.fn((..._args: unknown[]) => ({ dispose: jest.fn() }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    const disposables = registerDiagramCustomEditors(ctx);
    expect(disposables).toHaveLength(1);
    const viewTypes = register.mock.calls.map((c: unknown[]) => c[0]);
    expect(viewTypes).toEqual(["flow.drawing"]);
    expect(DRAWING_VIEW_TYPE).toBe("flow.drawing");
    const drawingProvider = register.mock.calls[0][1];
    expect(drawingProvider).toBeInstanceOf(DrawingFileEditorProvider);
  });

  it("registers each modeler format from its descriptor", () => {
    const register = jest.fn((..._args: unknown[]) => ({ dispose: jest.fn() }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    const format = modelerFormat("bpmn");
    expect(format).toBeDefined();
    registerModelerTextEditor(ctx, format!);
    expect(register.mock.calls[0][0]).toBe("flow.bpmn");
    expect(register.mock.calls[0][1]).toBeInstanceOf(ModelerTextEditorProvider);

    const dmn = modelerFormat("dmn");
    expect(dmn).toBeDefined();
    registerModelerTextEditor(ctx, dmn!);
    expect(register.mock.calls[1][0]).toBe("flow.dmn");
    expect(register.mock.calls[1][1]).toBeInstanceOf(ModelerTextEditorProvider);

    const form = modelerFormat("form");
    expect(form).toBeDefined();
    registerModelerTextEditor(ctx, form!);
    expect(register.mock.calls[2][0]).toBe("flow.form");
    expect(register.mock.calls[2][1]).toBeInstanceOf(ModelerTextEditorProvider);
  });
});

describe(".bpmn file editor", () => {
  function makeTextDocument(initial: string) {
    let text = initial;
    return {
      uri: vscode.Uri.file("/ws/flow.bpmn"),
      lineCount: 1,
      getText: () => text,
      setText: (t: string) => {
        text = t;
      },
      save: jest.fn(async () => true),
    };
  }

  async function open(initial = "<a/>") {
    const doc = makeTextDocument(initial);
    const panel = makeMockPanel() as Panel;
    let docListener: ((e: unknown) => void) | null = null;
    (vscode.workspace.onDidChangeTextDocument as jest.Mock).mockImplementation(
      (fn: (e: unknown) => void) => {
        docListener = fn;
        return { dispose: jest.fn() };
      },
    );
    await new ModelerTextEditorProvider(
      ctx,
      modelerFormat("bpmn")!,
    ).resolveCustomTextEditor(
      doc as unknown as vscode.TextDocument,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    const change = (text: string) => {
      doc.setText(text);
      docListener?.({ document: doc, contentChanges: [{ text }] });
    };
    return { doc, panel, change };
  }

  it("renders once in file mode, with a 'BPMN process — file' title", async () => {
    const { panel } = await open();
    expect(panel.webview.html).toContain('"mode":"file"');
    expect(panel.webview.html).toContain(
      "<title>BPMN process \u2014 flow.bpmn</title>",
    );
  });

  it("applies a webview edit as a WorkspaceEdit (dirty state) without saving", async () => {
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "bpmn",
      content: "<edited/>",
    });
    await Promise.resolve();
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(JSON.stringify(edit)).toContain("<edited/>");
  });

  it("does not reload or echo its own edit; pushes external changes in place", async () => {
    const { panel, change } = await open();
    const html = panel.webview.html;
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "bpmn",
      content: "<mine/>",
    });
    await Promise.resolve();
    change("<mine/>"); // the echo of our edit
    expect(panel.webview.postMessage).not.toHaveBeenCalled();

    change("<from-text-editor/>");
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.MODELER_DOCUMENT_UPDATE,
      format: "bpmn",
      content: "<from-text-editor/>",
    });
    expect(panel.webview.html).toBe(html);
  });

  it("ignores document changes addressed to another format", async () => {
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_CHANGED,
      format: "excalidraw",
      content: "<other/>",
    });
    await Promise.resolve();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("ignores the legacy save message (no Apply in file mode)", async () => {
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.MODELER_PANEL_SAVE,
      format: "bpmn",
      requestId: "r1",
      content: "<x/>",
      svg: "<svg/>",
    });
    await Promise.resolve();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("saves the latest XML to the TextDocument on MODELER_DOCUMENT_SAVE", async () => {
    const { panel, doc } = await open();
    (vscode.workspace.applyEdit as jest.Mock).mockClear();
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE,
      format: "bpmn",
      requestId: "save-1",
      content: "<saved/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect((doc as unknown as { save: jest.Mock }).save).toHaveBeenCalledTimes(
      1,
    );
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.MODELER_DOCUMENT_SAVE_RESULT,
      format: "bpmn",
      requestId: "save-1",
      ok: true,
    });
  });

  it("reports a failed MODELER_DOCUMENT_SAVE without clearing lastApplied", async () => {
    const { panel, doc } = await open();
    (doc as unknown as { save: jest.Mock }).save.mockRejectedValueOnce(
      new Error("disk full"),
    );
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE,
      format: "bpmn",
      requestId: "save-2",
      content: "<saved/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.MODELER_DOCUMENT_SAVE_RESULT,
      format: "bpmn",
      requestId: "save-2",
      ok: false,
      error: expect.stringContaining("disk full"),
    });
  });

  it("ignores MODELER_DOCUMENT_SAVE for another format", async () => {
    const { panel } = await open();
    (vscode.workspace.applyEdit as jest.Mock).mockClear();
    panel.simulateMessage({
      type: MessageType.MODELER_DOCUMENT_SAVE,
      format: "dmn",
      requestId: "save-3",
      content: "<other/>",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("routes external and file link messages from the .bpmn webview", async () => {
    const { panel } = await open();

    panel.simulateMessage({
      type: MessageType.OPEN_EXTERNAL_LINK,
      url: "https://example.com/review",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vscode.env.openExternal).toHaveBeenCalledWith(
      expect.objectContaining({ uri: "https://example.com/review" }),
    );

    (vscode.workspace.fs.stat as jest.Mock).mockClear();
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as never);
    panel.simulateMessage({
      type: MessageType.OPEN_FILE_LINK,
      path: "notes/missing.md",
    });
    for (let i = 0; i < 100 && warn.mock.calls.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(vscode.workspace.fs.stat).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: expect.stringContaining("notes") }),
    );
    expect(warn).toHaveBeenCalledWith("File not found: notes/missing.md");
  });
});

describe(".dmn file editor", () => {
  it("opens in file mode with the DMN panel bundle and title", async () => {
    const doc = {
      uri: vscode.Uri.file("/ws/order.dmn"),
      lineCount: 1,
      getText: () => "<definitions/>",
    };
    const panel = makeMockPanel() as Panel;
    await new ModelerTextEditorProvider(
      ctx,
      modelerFormat("dmn")!,
    ).resolveCustomTextEditor(
      doc as unknown as vscode.TextDocument,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    expect(panel.webview.html).toContain("dmn-panel.js");
    expect(panel.webview.html).toContain('"mode":"file"');
    expect(panel.webview.html).toContain("FLOW_DMN_INIT");
    expect(panel.webview.html).toContain(
      "<title>DMN decision \u2014 order.dmn</title>",
    );
  });
});

describe(".form file editor", () => {
  it("opens in file mode with the Form panel bundle and title", async () => {
    const doc = {
      uri: vscode.Uri.file("/ws/customer-intake.form"),
      lineCount: 1,
      getText: () => '{"type":"default","components":[]}',
    };
    const panel = makeMockPanel() as Panel;
    await new ModelerTextEditorProvider(
      ctx,
      modelerFormat("form")!,
    ).resolveCustomTextEditor(
      doc as unknown as vscode.TextDocument,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    expect(panel.webview.html).toContain("form-panel.js");
    expect(panel.webview.html).toContain('"mode":"file"');
    expect(panel.webview.html).toContain("FLOW_FORM_INIT");
    expect(panel.webview.html).toContain(
      "<title>Form \u2014 customer-intake.form</title>",
    );
  });
});

describe("DrawingDocument", () => {
  const uri = vscode.Uri.file("/ws/sketch.excalidraw");

  it("opens the file; an edit makes it dirty and fires a change", async () => {
    files.set(uri.toString(), '{"elements":[]}');
    const doc = await DrawingDocument.open(uri);
    expect(doc.snapshot).toBe('{"elements":[]}');
    expect(doc.isDirty).toBe(false);
    const changed = jest.fn();
    doc.onDidChangeContent(changed);

    expect(doc.applyEdit('{"elements":[1]}')).toBe(true);
    expect(doc.isDirty).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(doc.applyEdit('{"elements":[1]}')).toBe(false);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("save writes the scene and clears dirty", async () => {
    files.set(uri.toString(), "{}");
    const doc = await DrawingDocument.open(uri);
    doc.applyEdit('{"v":2}');
    await doc.save();
    expect(files.get(uri.toString())).toBe('{"v":2}');
    expect(doc.isDirty).toBe(false);
  });

  it("revert reloads the file and tells the webviews", async () => {
    files.set(uri.toString(), '{"v":1}');
    const doc = await DrawingDocument.open(uri);
    const replaced = jest.fn();
    doc.onDidReplace(replaced);
    doc.applyEdit('{"v":2}');
    await doc.revert();
    expect(doc.snapshot).toBe('{"v":1}');
    expect(doc.isDirty).toBe(false);
    expect(replaced).toHaveBeenCalledWith('{"v":1}');
  });

  it("backs up unsaved changes and restores from the backup", async () => {
    files.set(uri.toString(), '{"v":1}');
    const doc = await DrawingDocument.open(uri);
    doc.applyEdit('{"v":3}');
    const dest = vscode.Uri.file("/backup/1");
    const backup = await doc.backup(dest);
    expect(files.get(dest.toString())).toBe('{"v":3}');

    const restored = await DrawingDocument.open(uri, backup.id);
    expect(restored.snapshot).toBe('{"v":3}');
    expect(restored.isDirty).toBe(true);
  });

  it("saveAs writes to the target only", async () => {
    files.set(uri.toString(), '{"v":1}');
    const doc = await DrawingDocument.open(uri);
    doc.applyEdit('{"v":4}');
    const target = vscode.Uri.file("/ws/copy.excalidraw");
    await doc.saveAs(target);
    expect(files.get(target.toString())).toBe('{"v":4}');
    expect(files.get(uri.toString())).toBe('{"v":1}');
  });
});

describe("Drawing custom editor provider", () => {
  const uri = vscode.Uri.file("/ws/sketch.excalidraw");

  async function open() {
    files.set(uri.toString(), '{"type":"excalidraw","elements":[]}');
    const provider = new DrawingFileEditorProvider(ctx);
    const dirty = jest.fn();
    provider.onDidChangeCustomDocument(dirty);
    const doc = await provider.openCustomDocument(
      uri,
      { backupId: undefined } as vscode.CustomDocumentOpenContext,
      token,
    );
    const panel = makeMockPanel() as Panel;
    await provider.resolveCustomEditor(
      doc,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    return { provider, doc, panel, dirty };
  }

  it("titles the tab 'Drawing — <file>' and loads the drawing bundle in file mode", async () => {
    const { panel } = await open();
    expect(panel.title).toBe("Drawing \u2014 sketch.excalidraw");
    expect(panel.webview.html).toContain("drawing-panel.js");
    expect(panel.webview.html).toContain('"mode":"file"');
    expect(panel.webview.html).toContain(
      "<title>Drawing \u2014 sketch.excalidraw</title>",
    );
  });

  it("a scene change from the webview fires onDidChangeCustomDocument (dirty)", async () => {
    const { panel, doc, dirty } = await open();
    panel.simulateMessage({
      type: MessageType.DRAWING_DOCUMENT_CHANGED,
      snapshot: '{"type":"excalidraw","elements":[{"id":"a"}]}',
    });
    expect(dirty).toHaveBeenCalledWith({ document: doc });
    expect(doc.isDirty).toBe(true);
  });

  it("save (Cmd/Ctrl+S) writes the file and reports the result", async () => {
    const { provider, panel, doc } = await open();
    panel.simulateMessage({
      type: MessageType.DRAWING_DOCUMENT_CHANGED,
      snapshot: '{"saved":true}',
    });
    await provider.saveCustomDocument(doc, token);
    expect(files.get(uri.toString())).toBe('{"saved":true}');
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.DRAWING_DOCUMENT_SAVED,
      ok: true,
    });
  });

  it("reports a failed explicit drawing save to the webview", async () => {
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.DRAWING_DOCUMENT_CHANGED,
      snapshot: '{"saved":true}',
    });
    fsMock.writeFile.mockRejectedValueOnce(new Error("disk full"));
    panel.simulateMessage({ type: MessageType.DRAWING_DOCUMENT_SAVE });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.DRAWING_DOCUMENT_SAVED,
      ok: false,
      error: expect.stringContaining("disk full"),
    });
  });

  it("revert pushes the file's scene to the webview in place", async () => {
    const { provider, panel, doc } = await open();
    panel.simulateMessage({
      type: MessageType.DRAWING_DOCUMENT_CHANGED,
      snapshot: '{"draft":true}',
    });
    const html = panel.webview.html;
    await provider.revertCustomDocument(doc, token);
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.DRAWING_DOCUMENT_UPDATE,
      snapshot: '{"type":"excalidraw","elements":[]}',
    });
    expect(panel.webview.html).toBe(html);
  });
});
