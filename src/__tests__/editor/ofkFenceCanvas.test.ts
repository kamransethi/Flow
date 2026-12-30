/** Edit an ofk fence on the canvas and apply it back (spec 174 P4). */
import * as vscode from "vscode";
import {
  applyCanvasToNote,
  ofkFenceSessions,
  ofkLinkedCanvasSessions,
  openFenceOnCanvas,
} from "../../editor/ofkFenceCanvas";
import type { OfkEngine } from "../../core/graph/ofkEngine";
import {
  confirmModal,
  showWarningWithActions,
} from "../../features/notifications";

jest.mock("../../core/logger", () => ({
  logWarn: jest.fn(),
  logInfo: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../features/notifications", () => ({
  confirmModal: jest.fn(async () => true),
  showWarningWithActions: jest.fn(),
  showError: jest.fn(),
}));

const note = vscode.Uri.file("/ws/n.md");
const storage = vscode.Uri.file("/storage");
const noteText = "# t\n\n```ofk\na -> b\n```\n\nend\n";

const engine = (over: Partial<OfkEngine> = {}): OfkEngine =>
  ({
    compileOfkToDocument: jest.fn(async () => ({ pages: [] })),
    serializeDocumentToOfk: jest.fn(async () => ({
      text: "a -> b\nb -> c\n",
      losses: ["X: rotation is not in the language"],
    })),
    ...over,
  }) as unknown as OfkEngine;

beforeEach(() => {
  jest.clearAllMocks();
  ofkFenceSessions.clear();
  ofkLinkedCanvasSessions.clear();
  (vscode.workspace.openTextDocument as jest.Mock).mockResolvedValue({
    getText: () => noteText,
  });
});

describe("openFenceOnCanvas", () => {
  it("writes a scratch canvas, records the session and opens it beside", async () => {
    await openFenceOnCanvas({
      engine: engine(),
      storageUri: storage,
      noteUri: note,
      fenceText: "a -> b",
    });
    const [scratch, data] = (vscode.workspace.fs.writeFile as jest.Mock).mock
      .calls[0];
    expect(scratch.path).toMatch(/ofk-fence-[0-9a-f]+\.openflow\.json$/);
    expect(new TextDecoder().decode(data)).toBe('{\n  "pages": []\n}\n');
    expect(ofkFenceSessions.get(scratch)?.originalFenceText).toBe("a -> b");
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      scratch,
      "flow.openflowCanvas",
      { viewColumn: vscode.ViewColumn.Beside },
    );
  });

  it("writes no file when conversion fails", async () => {
    await openFenceOnCanvas({
      engine: engine({
        compileOfkToDocument: jest.fn().mockRejectedValue(new Error("bad")),
      }),
      storageUri: storage,
      noteUri: note,
      fenceText: "x",
    });
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
  });
});

describe("applyCanvasToNote", () => {
  const scratch = vscode.Uri.file("/storage/ofk-fence-1.openflow.json");
  const deps = () => ({ engine: engine(), getCanvasText: () => "{}" });
  const session = (original: string) =>
    ofkFenceSessions.set(scratch, {
      noteUri: note,
      originalFenceText: original,
    });

  it("confirms with losses, replaces the fence body and updates the session", async () => {
    session("a -> b");
    expect(await applyCanvasToNote(scratch, deps())).toBe(true);
    expect((confirmModal as jest.Mock).mock.calls[0][0]).toContain(
      "These can't be saved as text:",
    );
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(edit.replaces[0].text).toBe("a -> b\nb -> c\n");
    expect(edit.replaces[0].range.start.line).toBe(3);
    expect(ofkFenceSessions.get(scratch)?.originalFenceText).toBe(
      "a -> b\nb -> c",
    );
  });

  it("does not write when the user cancels", async () => {
    (confirmModal as jest.Mock).mockResolvedValueOnce(false);
    session("a -> b");
    expect(await applyCanvasToNote(scratch, deps())).toBe(false);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("refuses when the fence changed in the note", async () => {
    session("gone");
    expect(await applyCanvasToNote(scratch, deps())).toBe(false);
    expect(showWarningWithActions).toHaveBeenCalled();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it("refuses a canvas that has no session", async () => {
    expect(await applyCanvasToNote(scratch, deps())).toBe(false);
    expect(showWarningWithActions).toHaveBeenCalled();
  });

  it("writes a /canvas linked diagram back to its own file", async () => {
    const linked = vscode.Uri.file("/ws/diagram.openflow.json");
    ofkLinkedCanvasSessions.set(linked, note);
    expect(await applyCanvasToNote(linked, deps())).toBe(true);
    const [uri, data] = (vscode.workspace.fs.writeFile as jest.Mock).mock
      .calls[0];
    expect(uri).toBe(linked);
    expect(new TextDecoder().decode(data)).toBe("{}");
    expect(confirmModal).not.toHaveBeenCalled();
    expect(showWarningWithActions).not.toHaveBeenCalled();
  });

  it("prefers saving the open linked canvas document when available", async () => {
    const linked = vscode.Uri.file("/ws/diagram.openflow.json");
    ofkLinkedCanvasSessions.set(linked, note);
    const saveCanvas = jest.fn(async () => true);
    expect(await applyCanvasToNote(linked, { ...deps(), saveCanvas })).toBe(
      true,
    );
    expect(saveCanvas).toHaveBeenCalledWith(linked);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it("falls back to writing the file when saveCanvas declines", async () => {
    const linked = vscode.Uri.file("/ws/diagram.openflow.json");
    ofkLinkedCanvasSessions.set(linked, note);
    const saveCanvas = jest.fn(async () => false);
    expect(await applyCanvasToNote(linked, { ...deps(), saveCanvas })).toBe(
      true,
    );
    expect(saveCanvas).toHaveBeenCalledWith(linked);
    const [uri, data] = (vscode.workspace.fs.writeFile as jest.Mock).mock
      .calls[0];
    expect(uri.fsPath).toBe("/ws/diagram.openflow.json");
    expect(new TextDecoder().decode(data)).toBe("{}");
  });

  it("keeps the linked diagram untouched when its canvas text is gone", async () => {
    const linked = vscode.Uri.file("/ws/diagram.openflow.json");
    ofkLinkedCanvasSessions.set(linked, note);
    expect(
      await applyCanvasToNote(linked, {
        engine: engine(),
        getCanvasText: () => undefined,
      }),
    ).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
});
