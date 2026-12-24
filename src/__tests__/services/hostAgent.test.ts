import * as vscode from "vscode";
import {
  askHostAgent,
  detectHostAgent,
  resetHostAgentCache,
  VSCODE_CHAT_COMMAND,
} from "../../services/hostAgent";

const logInfo = jest.fn();
const logWarn = jest.fn();
jest.mock("../../core/logger", () => ({
  logInfo: (...a: unknown[]) => logInfo(...a),
  logWarn: (...a: unknown[]) => logWarn(...a),
}));

const getCommands = vscode.commands.getCommands as jest.Mock;
const executeCommand = vscode.commands.executeCommand as jest.Mock;
const writeText = vscode.env.clipboard.writeText as jest.Mock;
const showInfo = vscode.window.showInformationMessage as jest.Mock;

function hostWith(...ids: string[]) {
  getCommands.mockResolvedValue(["workbench.action.files.save", ...ids]);
}

beforeEach(() => {
  resetHostAgentCache();
  getCommands.mockReset();
  executeCommand.mockReset().mockResolvedValue(undefined);
  writeText.mockClear();
  showInfo.mockClear();
  (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(undefined);
  logInfo.mockClear();
  logWarn.mockClear();
});

describe("detectHostAgent", () => {
  it("detects VS Code Chat", async () => {
    hostWith(VSCODE_CHAT_COMMAND);
    await expect(detectHostAgent()).resolves.toBe("vscodeChat");
  });

  it("falls back to the clipboard when neither command exists", async () => {
    hostWith();
    await expect(detectHostAgent()).resolves.toBe("clipboard");
  });

  it("probes once and caches the result", async () => {
    hostWith(VSCODE_CHAT_COMMAND);
    await detectHostAgent();
    await detectHostAgent();
    expect(getCommands).toHaveBeenCalledTimes(1);
  });

  it("treats a failing probe as clipboard", async () => {
    getCommands.mockRejectedValue(new Error("boom"));
    await expect(detectHostAgent()).resolves.toBe("clipboard");
  });
});

describe("askHostAgent", () => {
  it("VS Code: opens Chat with a partial, editable query and attached files", async () => {
    hostWith(VSCODE_CHAT_COMMAND);
    const file = vscode.Uri.file("/ws/notes.md");
    const result = await askHostAgent({
      prompt: "Shorten this",
      files: [file as unknown as vscode.Uri],
      editable: true,
    });
    expect(executeCommand).toHaveBeenCalledWith(VSCODE_CHAT_COMMAND, {
      query: "Shorten this",
      isPartialQuery: true,
      attachFiles: [file],
    });
    expect(result.adapter).toBe("vscodeChat");
    expect(writeText).not.toHaveBeenCalled();
    expect(logInfo).toHaveBeenCalledWith(
      "[Flow][HostAgent]",
      expect.stringContaining("vscodeChat"),
    );
  });

  it("VS Code: sends straight away when not editable", async () => {
    hostWith(VSCODE_CHAT_COMMAND);
    await askHostAgent({ prompt: "Hi" });
    expect(executeCommand).toHaveBeenCalledWith(VSCODE_CHAT_COMMAND, {
      query: "Hi",
      isPartialQuery: false,
    });
  });

  it("no agent: copies the prompt and says so", async () => {
    hostWith();
    const result = await askHostAgent({ prompt: "Hello" });
    expect(writeText).toHaveBeenCalledWith("Hello");
    expect(showInfo).toHaveBeenCalledWith(expect.stringContaining("clipboard"));
    expect(result.adapter).toBe("clipboard");
  });

  it("shows an error with Retry when the chat command throws, keeping the prompt on the clipboard", async () => {
    hostWith(VSCODE_CHAT_COMMAND);
    executeCommand.mockRejectedValue(new Error("command changed"));
    const result = await askHostAgent({ prompt: "Hello" });
    expect(result.adapter).toBe("clipboard");
    expect(writeText).toHaveBeenCalledWith("Hello");
    expect(logWarn).toHaveBeenCalledWith(
      "[Flow][HostAgent]",
      expect.stringContaining("command changed"),
    );
    expect(vscode.window.showErrorMessage).toHaveBeenCalled();
  });

  it("still resolves when even the clipboard fails", async () => {
    hostWith();
    writeText.mockRejectedValueOnce(new Error("no clipboard"));
    const result = await askHostAgent({ prompt: "Hello" });
    expect(result.adapter).toBe("clipboard");
    expect(result.message).toContain("Could not");
  });
});
