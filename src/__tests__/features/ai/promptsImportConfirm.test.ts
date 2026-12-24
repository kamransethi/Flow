/**
 * Spec 141, AC 11: overwriting quick prompts on import asks through the shared
 * confirmModal helper, and cancelling changes nothing.
 */
import * as vscode from "vscode";

jest.mock("../../../core/notifications", () => ({
  ...jest.requireActual("../../../core/notifications"),
  confirmModal: jest.fn(),
}));

import { confirmModal } from "../../../core/notifications";
import { importQuickPrompts } from "../../../features/ai/prompts";

const prompt = (text: string) => ({
  name: "Mine",
  icon: "x",
  scope: "selection",
  prompt: text,
  systemPrompt: "",
});
const existing = [prompt("old")];
const incoming = [prompt("new")];

describe("importQuickPrompts overwrite confirmation", () => {
  const ctx = {
    globalStorageUri: vscode.Uri.file("/storage"),
  } as unknown as vscode.ExtensionContext;
  const fsMock = vscode.workspace.fs as unknown as {
    readFile: jest.Mock;
    writeFile: jest.Mock;
    createDirectory: jest.Mock;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (vscode.window.showOpenDialog as jest.Mock).mockResolvedValue([
      vscode.Uri.file("/import.json"),
    ]);
    fsMock.createDirectory = jest.fn(async () => undefined);
    fsMock.writeFile = jest.fn(async () => undefined);
    fsMock.readFile = jest.fn(async (uri: { fsPath: string }) =>
      Buffer.from(
        JSON.stringify(
          uri.fsPath.endsWith("import.json") ? incoming : existing,
        ),
      ),
    );
  });

  it("asks via confirmModal, not a raw showWarningMessage", async () => {
    (confirmModal as jest.Mock).mockResolvedValue(true);
    await importQuickPrompts(ctx);
    expect(confirmModal).toHaveBeenCalledTimes(1);
    expect((confirmModal as jest.Mock).mock.calls[0][0]).toContain("Mine");
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it("does nothing when the user cancels", async () => {
    (confirmModal as jest.Mock).mockResolvedValue(false);
    const result = await importQuickPrompts(ctx);
    expect(result).toBeNull();
    expect(fsMock.writeFile).not.toHaveBeenCalled();
  });
});
