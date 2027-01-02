import * as vscode from "vscode";
import {
  replaceDocumentText,
  saveDocumentText,
} from "../../editor/textDocumentSave";

function makeDocument(initial: string, withSave = true) {
  let text = initial;
  const save = jest.fn(async () => true);
  const document = {
    uri: vscode.Uri.file("/ws/a.bpmn"),
    lineCount: 1,
    getText: () => text,
    ...(withSave ? { save } : {}),
  } as unknown as vscode.TextDocument;
  return {
    document,
    save,
    getText: () => text,
    setText: (next: string) => {
      text = next;
    },
  };
}

function applyReplacement(setText: (next: string) => void): void {
  (vscode.workspace.applyEdit as jest.Mock).mockImplementation(
    async (edit: vscode.WorkspaceEdit) => {
      const replace = (
        edit as unknown as {
          replaces: Array<{ range: vscode.Range; text: string }>;
        }
      ).replaces[0];
      if (replace) setText(replace.text);
      return true;
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
  (vscode.workspace.fs.writeFile as jest.Mock).mockResolvedValue(undefined);
});

describe("textDocumentSave", () => {
  it("replaces changed text and calls document.save()", async () => {
    const setup = makeDocument("old");
    applyReplacement(setup.setText);
    await saveDocumentText(setup.document, "new");
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    expect(setup.save).toHaveBeenCalledTimes(1);
    expect(setup.getText()).toBe("new");
  });

  it("only saves when the text already matches", async () => {
    const setup = makeDocument("same");
    await saveDocumentText(setup.document, "same");
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
    expect(setup.save).toHaveBeenCalledTimes(1);
  });

  it("throws when the editor rejects the replacement", async () => {
    const setup = makeDocument("old");
    (vscode.workspace.applyEdit as jest.Mock).mockResolvedValueOnce(false);
    await expect(saveDocumentText(setup.document, "new")).rejects.toThrow(
      /rejected/,
    );
    expect(setup.save).not.toHaveBeenCalled();
  });

  it("falls back to workspace.fs.writeFile for doubles without save()", async () => {
    const setup = makeDocument("old", false);
    applyReplacement(setup.setText);
    await saveDocumentText(setup.document, "new");
    expect(vscode.workspace.fs.writeFile).toHaveBeenCalledTimes(1);
  });

  it("replaceDocumentText issues the WorkspaceEdit", async () => {
    const setup = makeDocument("old");
    applyReplacement(setup.setText);
    await expect(replaceDocumentText(setup.document, "new")).resolves.toBe(
      true,
    );
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
  });
});
