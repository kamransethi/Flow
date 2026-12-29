/** Palette "New OpenFlowKit canvas" command collision and cancel rules (spec 251). */
import * as vscode from "vscode";
import {
  createOpenflowCanvasFile,
  OPENFLOW_CANVAS_UNAVAILABLE,
  OPENFLOW_CANVAS_VIEW_TYPE,
  registerOpenflowCanvasEditor,
} from "../../editor/openflowCanvasProvider";
import {
  canvasNameError,
  normalizeCanvasName,
  suggestedCanvasName,
} from "../../shared/ofkCanvasFile";

const showInputBox = vscode.window.showInputBox as jest.Mock;
const executeCommand = vscode.commands.executeCommand as jest.Mock;
const fs = vscode.workspace.fs as unknown as {
  stat: jest.Mock;
  writeFile: jest.Mock;
  readFile: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  executeCommand.mockResolvedValue(undefined);
  fs.writeFile.mockResolvedValue(undefined);
  fs.stat.mockRejectedValue(new Error("ENOENT"));
  // Bundle present by default (spec 254 creation guard reads index.html).
  fs.readFile.mockResolvedValue(new TextEncoder().encode("<html></html>"));
  (
    vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
  ).registerCustomEditorProvider = jest.fn(() => ({ dispose: jest.fn() }));
  registerOpenflowCanvasEditor({
    extensionUri: vscode.Uri.file("/ext"),
  } as unknown as vscode.ExtensionContext);
  (vscode.window as unknown as { activeTextEditor: unknown }).activeTextEditor =
    {
      document: { uri: vscode.Uri.file("/notes/Q1 Roadmap.md") },
    };
  (
    vscode.workspace as unknown as { workspaceFolders: unknown }
  ).workspaceFolders = undefined;
});

describe("createOpenflowCanvasFile", () => {
  it("creates a valid-JSON canvas beside the active note and opens it", async () => {
    showInputBox.mockResolvedValue("diagram");
    await createOpenflowCanvasFile();
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/notes/diagram.openflow.json" }),
      expect.any(Uint8Array),
    );
    const written = new TextDecoder().decode(
      fs.writeFile.mock.calls[0][1] as Uint8Array,
    );
    expect(JSON.parse(written)).toMatchObject({
      format: "openflowkit.scene",
      name: "diagram",
    });
    expect(executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: "/notes/diagram.openflow.json" }),
      OPENFLOW_CANVAS_VIEW_TYPE,
    );
  });

  it("re-prompts on collision instead of silently opening the existing file", async () => {
    fs.stat.mockImplementation(async (uri: { fsPath: string }) => {
      if (uri.fsPath === "/notes/diagram.openflow.json") return { size: 1 };
      throw new Error("ENOENT");
    });
    showInputBox
      .mockResolvedValueOnce("diagram")
      .mockResolvedValueOnce("Q1 diagram");
    await createOpenflowCanvasFile();
    expect(showInputBox).toHaveBeenCalledTimes(2);
    expect(showInputBox.mock.calls[1][0]).toMatchObject({
      value: "diagram-2",
      prompt: expect.stringContaining("already exists"),
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/notes/Q1 diagram.openflow.json" }),
      expect.any(Uint8Array),
    );
    expect(executeCommand).toHaveBeenCalledTimes(1);
  });

  it("refuses cleanly when the bundle is missing (spec 254)", async () => {
    fs.readFile.mockRejectedValue(new Error("ENOENT index.html"));
    await createOpenflowCanvasFile();
    expect(showInputBox).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(executeCommand).not.toHaveBeenCalled();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      OPENFLOW_CANVAS_UNAVAILABLE,
    );
  });

  it("writes nothing and opens nothing when cancelled", async () => {
    showInputBox.mockResolvedValue(undefined);
    await createOpenflowCanvasFile();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(executeCommand).not.toHaveBeenCalled();
  });
});

describe("ofkCanvasFile helpers", () => {
  it("normalises and validates names", () => {
    expect(normalizeCanvasName("  plan.openflow.json ")).toBe("plan");
    expect(normalizeCanvasName("plan.json")).toBe("plan");
    expect(canvasNameError("plan")).toBeUndefined();
    expect(canvasNameError(" ")).toBeTruthy();
    expect(canvasNameError("a/b")).toBeTruthy();
    expect(canvasNameError("a:b")).toBeTruthy();
    expect(canvasNameError("a#b")).toBeTruthy();
    expect(canvasNameError("Chart (v1)")).toBeTruthy();
    expect(canvasNameError("a)b")).toBeTruthy();
    expect(canvasNameError("Q1 Roadmap")).toBeUndefined();
    expect(canvasNameError("con")).toBeTruthy();
    expect(canvasNameError("NUL.txt")).toBeTruthy();
    expect(canvasNameError("com1")).toBeTruthy();
    expect(canvasNameError("console")).toBeUndefined();
    expect(canvasNameError("plan.")).toBeTruthy();
    expect(suggestedCanvasName("diagram")).toBe("diagram-2");
    expect(suggestedCanvasName("diagram-2")).toBe("diagram-3");
  });
});
