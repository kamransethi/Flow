/** Host file write sync for the shared text-diagram workbench (spec 276). */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";
const logWarn = jest.fn();
jest.mock("../../core/logger", () => ({
  logWarn: (...args: unknown[]) => logWarn(...args),
}));
import {
  attachDiagramFileDocumentSync,
  revisionOfText,
} from "../../editor/diagramFileDocumentSync";

function makeSetup(initial = "a -> b") {
  let text = initial;
  let diskText = initial;
  const save = jest.fn(async () => {
    diskText = text;
  });
  const document = {
    uri: vscode.Uri.file("/ws/arch.d2"),
    lineCount: 1,
    getText: () => text,
    positionAt: (offset: number) => new vscode.Position(0, offset),
    save,
  } as unknown as vscode.TextDocument & { save: jest.Mock };
  (vscode.workspace.fs.readFile as jest.Mock).mockImplementation(async () =>
    Buffer.from(diskText, "utf8"),
  );
  (vscode.workspace.applyEdit as jest.Mock).mockImplementation(
    async (edit: vscode.WorkspaceEdit) => {
      const replace = (
        edit as unknown as {
          replaces: Array<{ range: vscode.Range; text: string }>;
        }
      ).replaces[0];
      if (replace) text = replace.text;
      return true;
    },
  );
  const panel = makeMockPanel();
  const postDocumentUpdate = jest.fn();
  const postSaved = jest.fn();
  attachDiagramFileDocumentSync({
    panel: panel as unknown as vscode.WebviewPanel,
    document,
    postDocumentUpdate,
    postSaved,
    onMessage: async () => undefined,
    logScope: "test",
  });
  return {
    panel,
    save,
    postDocumentUpdate,
    postSaved,
    getText: () => text,
    setDisk: (next: string) => {
      diskText = next;
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("attachDiagramFileDocumentSync", () => {
  it("saves the linked text file with a revision check and reports saved", async () => {
    const setup = makeSetup();
    setup.panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_SAVE,
      text: "c -> d",
      expectedRevision: revisionOfText("a -> b"),
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(setup.getText()).toBe("c -> d");
    expect(setup.save).toHaveBeenCalledTimes(1);
    expect(setup.postSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        savedText: "c -> d",
        revision: revisionOfText("c -> d"),
      }),
    );
  });

  it("stops with a conflict and writes nothing when the file changed on disk", async () => {
    const setup = makeSetup();
    setup.setDisk("changed elsewhere");
    setup.panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_SAVE,
      text: "c -> d",
      expectedRevision: revisionOfText("a -> b"),
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(setup.save).not.toHaveBeenCalled();
    expect(setup.postSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: false,
        conflict: true,
      }),
    );
    expect(setup.postSaved.mock.calls[0][0].error).toContain(
      "Nothing was saved",
    );
  });

  it("applies live source changes and pushes external updates in place", async () => {
    const setup = makeSetup();
    setup.panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_CHANGED,
      text: "live edit",
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(setup.getText()).toBe("live edit");
  });

  it("opens the linked file in VS Code's text editor beside", async () => {
    const setup = makeSetup();
    setup.panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_OPEN_SOURCE,
      ...{},
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.anything(),
      "default",
      expect.objectContaining({ viewColumn: vscode.ViewColumn.Beside }),
    );
  });

  it("reloads the source from disk on TEXT_DIAGRAM_RELOAD", async () => {
    const setup = makeSetup();
    setup.setDisk("from disk");
    setup.panel.simulateMessage({
      type: MessageType.TEXT_DIAGRAM_RELOAD,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(setup.getText()).toBe("from disk");
    expect(setup.postDocumentUpdate).toHaveBeenCalledWith(
      "from disk",
      revisionOfText("from disk"),
    );
  });
});
