/** Host round-trip for the ofk.canvas slash/block/palette insert (spec 251). */
import * as vscode from "vscode";
import {
  handleCreateOpenflowCanvas,
  plugin,
} from "../../../editor/handlers/openflowCanvasCreateHandler";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import { ofkLinkedCanvasSessions } from "../../../editor/ofkFenceCanvas";
import {
  OPENFLOW_CANVAS_UNAVAILABLE,
  registerOpenflowCanvasEditor,
} from "../../../editor/openflowCanvasProvider";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const showInputBox = vscode.window.showInputBox as jest.Mock;
const showWarningMessage = vscode.window.showWarningMessage as jest.Mock;
const executeCommand = vscode.commands.executeCommand as jest.Mock;
const fs = vscode.workspace.fs as unknown as {
  stat: jest.Mock;
  writeFile: jest.Mock;
  readFile: jest.Mock;
};

const NOTE = "/notes/Team Handbook.md";

function ctxFor(note = NOTE, scheme = "file") {
  const base = buildTestContext();
  base.document = {
    ...base.document,
    uri: { ...base.document.uri, fsPath: note, path: note, scheme },
  } as never;
  return base;
}

function statExists(existing: string[]) {
  fs.stat.mockImplementation(async (uri: { fsPath: string }) => {
    if (existing.includes(uri.fsPath)) return { size: 1 };
    throw new Error("ENOENT");
  });
}

const message = (requestId: string, documentPath = NOTE) => ({
  type: MessageType.CREATE_OPENFLOW_CANVAS,
  requestId,
  documentPath,
});

beforeEach(() => {
  jest.clearAllMocks();
  ofkLinkedCanvasSessions.clear();
  executeCommand.mockResolvedValue(undefined);
  showWarningMessage.mockResolvedValue(undefined);
  fs.writeFile.mockResolvedValue(undefined);
  // Bundle present by default: the provider reads dist/ofk-canvas/index.html.
  fs.readFile.mockResolvedValue(new TextEncoder().encode("<html></html>"));
  (
    vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
  ).registerCustomEditorProvider = jest.fn(() => ({ dispose: jest.fn() }));
  registerOpenflowCanvasEditor({
    extensionUri: vscode.Uri.file("/ext"),
  } as unknown as vscode.ExtensionContext);
  statExists([]);
});

describe("openflowCanvasCreateHandler", () => {
  it("registers CREATE_OPENFLOW_CANVAS", () => {
    const router = makeRouter();
    plugin.register(
      router as unknown as MessageRouter,
      {} as HostPluginContext,
    );
    expect(router.handlers.has(MessageType.CREATE_OPENFLOW_CANVAS)).toBe(true);
  });

  it("prompts, creates a valid-JSON canvas beside the note, replies and opens the canvas", async () => {
    showInputBox.mockResolvedValue("diagram");
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r1"), ctx);

    expect(showInputBox).toHaveBeenCalledWith(
      expect.objectContaining({ value: "diagram" }),
    );
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/notes/diagram.openflow.json" }),
      expect.any(Uint8Array),
    );
    const written = new TextDecoder().decode(
      fs.writeFile.mock.calls[0][1] as Uint8Array,
    );
    expect(written.length).toBeGreaterThan(0);
    expect(JSON.parse(written)).toMatchObject({
      format: "openflowkit.scene",
      schemaVersion: 1,
      name: "diagram",
    });
    expect(ctx.sent).toEqual([
      {
        type: MessageType.OPENFLOW_CANVAS_CREATED,
        requestId: "r1",
        relativePath: "./diagram.openflow.json",
        name: "diagram",
      },
    ]);
    expect(executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: "/notes/diagram.openflow.json" }),
      "flow.openflowCanvas",
      { viewColumn: vscode.ViewColumn.Beside },
    );
    expect(
      ofkLinkedCanvasSessions.get(
        vscode.Uri.file("/notes/diagram.openflow.json"),
      )?.noteUri.fsPath,
    ).toBe(NOTE);
  });

  it("strips a typed suffix and trims the name", async () => {
    showInputBox.mockResolvedValue("  My Plan.openflow.json  ");
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r2"), ctx);

    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/notes/My Plan.openflow.json" }),
      expect.any(Uint8Array),
    );
    expect(ctx.sent[0]).toMatchObject({
      relativePath: "./My Plan.openflow.json",
      name: "My Plan",
    });
  });

  it("does nothing and inserts nothing when the prompt is cancelled", async () => {
    showInputBox.mockResolvedValue(undefined);
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r3"), ctx);

    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([]);
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it("re-prompts on a collision with a suggested -2 name and never overwrites", async () => {
    statExists(["/notes/exists.openflow.json"]);
    showInputBox
      .mockResolvedValueOnce("exists")
      .mockResolvedValueOnce(undefined);
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r4"), ctx);

    expect(showInputBox).toHaveBeenCalledTimes(2);
    expect(showInputBox.mock.calls[1][0]).toMatchObject({
      value: "exists-2",
      prompt: expect.stringContaining("already exists"),
    });
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([]);
  });

  it("creates the new name chosen after a collision", async () => {
    statExists(["/notes/exists.openflow.json"]);
    showInputBox.mockResolvedValueOnce("exists").mockResolvedValueOnce("fresh");
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r5"), ctx);

    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/notes/fresh.openflow.json" }),
      expect.any(Uint8Array),
    );
    expect(ctx.sent[0]).toMatchObject({ requestId: "r5", name: "fresh" });
  });

  it("re-prompts on an invalid name and suggests a validation error", async () => {
    showInputBox
      .mockResolvedValueOnce("../bad")
      .mockResolvedValueOnce(undefined);
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r6"), ctx);

    expect(showInputBox).toHaveBeenCalledTimes(2);
    expect(showInputBox.mock.calls[1][0].prompt).toMatch(/without/i);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("validates input through showInputBox's validateInput", async () => {
    showInputBox.mockResolvedValue(undefined);
    const ctx = ctxFor();
    await handleCreateOpenflowCanvas(message("r7"), ctx);
    const validate = showInputBox.mock.calls[0][0].validateInput as (
      v: string,
    ) => string | undefined;
    expect(validate("ok")).toBeUndefined();
    expect(validate("a/b")).toBeTruthy();
  });

  it("warns and inserts nothing for an untitled note or missing document path", async () => {
    const untitled = ctxFor("Untitled-1", "untitled");
    await handleCreateOpenflowCanvas(message("r8", ""), untitled);
    expect(showWarningMessage).toHaveBeenCalledWith(
      "Save this note before creating an OpenFlowKit canvas.",
    );
    expect(showInputBox).not.toHaveBeenCalled();
    expect(untitled.sent).toEqual([]);

    showWarningMessage.mockClear();
    const file = ctxFor();
    await handleCreateOpenflowCanvas(message("r9", ""), file);
    expect(showWarningMessage).toHaveBeenCalledWith(
      "Save this note before creating an OpenFlowKit canvas.",
    );
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(file.sent).toEqual([]);
  });

  it("does not overwrite when stat fails with a permission error", async () => {
    fs.stat.mockRejectedValue(new Error("EACCES: permission denied"));
    showInputBox.mockResolvedValue("diagram");
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r11"), ctx);

    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([]);
    expect(showWarningMessage).toHaveBeenCalledWith(
      "Could not create the OpenFlowKit canvas.",
    );
  });

  it("rejects a documentPath that does not match the open note", async () => {
    const ctx = ctxFor();
    await handleCreateOpenflowCanvas(message("r12", "/notes/Other.md"), ctx);
    expect(showInputBox).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([]);
    expect(showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("note changed"),
    );
  });

  it("still replies before opening, keeping the embed even if opening throws", async () => {
    showInputBox.mockResolvedValue("diagram");
    executeCommand.mockRejectedValueOnce(new Error("open failed"));
    const ctx = ctxFor();

    await handleCreateOpenflowCanvas(message("r10"), ctx);

    expect(ctx.sent).toHaveLength(1);
    expect(showWarningMessage).toHaveBeenCalledWith(
      "Could not create the OpenFlowKit canvas.",
    );
  });
});

describe("openflowCanvasCreateHandler without the bundle (spec 254)", () => {
  it("warns actionably and creates, replies and opens nothing", async () => {
    fs.readFile.mockRejectedValue(new Error("ENOENT index.html"));
    const ctx = ctxFor();
    await handleCreateOpenflowCanvas(message("r-missing"), ctx);
    expect(showInputBox).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([]);
    expect(executeCommand).not.toHaveBeenCalled();
    expect(showWarningMessage).toHaveBeenCalledWith(
      OPENFLOW_CANVAS_UNAVAILABLE,
    );
  });
});
