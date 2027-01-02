/**
 * `.ofk` file editor (spec 168 US4): the TextDocument is the source of truth;
 * webview edits become WorkspaceEdits, external changes are pushed in place
 * without a reload, and OFK_RENDER is answered on the panel's own webview.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";

const render = jest.fn();
jest.mock("../../core/graph/ofkEngine", () => ({
  loadOfkEngine: () => ({ render }),
}));

import {
  OFK_VIEW_TYPE,
  OfkFileEditorProvider,
  registerOfkFileEditor,
} from "../../editor/ofkFileEditor";
import { DiagramCliFileEditorProvider } from "../../editor/diagramCliFileEditor";

const ctx = {
  extensionUri: vscode.Uri.file("/ext"),
} as unknown as vscode.ExtensionContext;
const token = {} as vscode.CancellationToken;

async function open(initial = "a -> b") {
  let text = initial;
  const doc = {
    uri: vscode.Uri.file("/ws/flow.ofk"),
    lineCount: 1,
    getText: () => text,
  };
  const panel = makeMockPanel();
  let docListener: ((e: unknown) => void) | null = null;
  (vscode.workspace.onDidChangeTextDocument as jest.Mock).mockImplementation(
    (fn: (e: unknown) => void) => {
      docListener = fn;
      return { dispose: jest.fn() };
    },
  );
  await new OfkFileEditorProvider(ctx).resolveCustomTextEditor(
    doc as unknown as vscode.TextDocument,
    panel as unknown as vscode.WebviewPanel,
    token,
  );
  const change = (t: string) => {
    text = t;
    docListener?.({ document: doc, contentChanges: [{ text: t }] });
  };
  return { panel, change };
}

beforeEach(() => jest.clearAllMocks());

describe(".ofk file editor", () => {
  it("registers the custom editor under its view type", () => {
    const register = jest.fn(() => ({ dispose: jest.fn() }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    registerOfkFileEditor(ctx);
    expect(register.mock.calls[0]).toEqual(
      expect.arrayContaining([OFK_VIEW_TYPE]),
    );
    expect(OFK_VIEW_TYPE).toBe("flow.ofk");
  });

  it("renders once with the document text embedded", async () => {
    const { panel } = await open("x -> y");
    expect(panel.webview.html).toContain("ofk-file-editor.js");
    expect(panel.webview.html).toContain("x -> y");
    expect(panel.webview.html).toContain('"fileName":"flow.ofk"');
  });

  it("dispatches .ofk files through the generic flow.diagram provider", async () => {
    const doc = {
      uri: vscode.Uri.file("/ws/board.ofk"),
      lineCount: 1,
      getText: () => "x -> y",
    };
    const panel = makeMockPanel();
    await new DiagramCliFileEditorProvider(ctx).resolveCustomTextEditor(
      doc as unknown as vscode.TextDocument,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    expect(panel.webview.html).toContain("ofk-file-editor.js");
    expect(panel.webview.html).toContain("x -> y");
  });

  it("applies a webview edit as a WorkspaceEdit without saving", async () => {
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.OFK_DOCUMENT_CHANGED,
      text: "edited",
    });
    await Promise.resolve();
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(JSON.stringify(edit)).toContain("edited");
  });

  it("skips its own echo and pushes external changes in place", async () => {
    const { panel, change } = await open();
    const html = panel.webview.html;
    panel.simulateMessage({
      type: MessageType.OFK_DOCUMENT_CHANGED,
      text: "mine",
    });
    await Promise.resolve();
    change("mine");
    expect(panel.webview.postMessage).not.toHaveBeenCalled();
    change("from git");
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.OFK_DOCUMENT_UPDATE,
      text: "from git",
    });
    expect(panel.webview.html).toBe(html);
  });

  it("answers OFK_RENDER on the panel's webview", async () => {
    render.mockResolvedValue({ svg: "<svg/>", views: [], problems: [] });
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.OFK_RENDER,
      requestId: "r1",
      source: "a -> b",
      view: null,
      theme: "light",
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(render).toHaveBeenCalledWith("a -> b", {
      view: null,
      theme: "light",
    });
    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.OFK_RENDERED,
        requestId: "r1",
      }),
    );
  });
});
