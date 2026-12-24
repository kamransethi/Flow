import * as vscode from "vscode";
import {
  renderResult,
  executeAction,
} from "../../../features/plugins/reporting";
import type { PluginAction } from "../../../features/plugins/protocol";

import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../../core/successFlash";

beforeEach(() => {
  jest.clearAllMocks();
  resetSuccessFlashForTests();
});

describe("renderResult — surface mapping (harness/docs/DESIGN.md § 8)", () => {
  it("success without actions → transient status-bar check, no toast", () => {
    renderResult({ type: "result", status: "success", message: "Done" }, "P");
    expect(getSuccessFlash()?.message).toBe("Done");
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it("success with actions → info toast with the action labels as buttons", () => {
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
      undefined,
    );
    renderResult(
      {
        type: "result",
        status: "success",
        message: "Converted",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/x.md" }],
      },
      "P",
    );
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "Converted",
      "Open",
    );
    expect(vscode.window.setStatusBarMessage).not.toHaveBeenCalled();
  });

  it("warning → warning toast", () => {
    (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(
      undefined,
    );
    renderResult({ type: "result", status: "warning", message: "Hmm" }, "P");
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith("Hmm");
  });

  it("error → error toast with detail appended", () => {
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(undefined);
    renderResult(
      { type: "result", status: "error", message: "Failed", detail: "boom" },
      "P",
    );
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Failed — boom",
    );
  });

  it("uses the plugin display name when no message is provided", () => {
    renderResult({ type: "result", status: "success" }, "My Plugin");
    expect(getSuccessFlash()?.message).toBe("My Plugin");
  });

  it("runs the chosen action when the user clicks a button", async () => {
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
      "Open",
    );
    renderResult(
      {
        type: "result",
        status: "success",
        message: "Converted",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/x.md" }],
      },
      "P",
    );
    // let the toast promise resolve
    await new Promise((r) => setTimeout(r, 0));
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.open",
      expect.objectContaining({ fsPath: "/tmp/x.md" }),
    );
  });
});

describe("executeAction — kind → vscode call", () => {
  it("openFile uses vscode.open with a file URI", async () => {
    await executeAction({ label: "x", kind: "openFile", target: "/a/b.md" });
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.open",
      expect.objectContaining({ fsPath: "/a/b.md" }),
    );
  });

  it("revealInExplorer uses the revealInExplorer command", async () => {
    await executeAction({
      label: "x",
      kind: "revealInExplorer",
      target: "/a/b.md",
    });
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "revealInExplorer",
      expect.objectContaining({ fsPath: "/a/b.md" }),
    );
  });

  it("openExternal parses a URL target", async () => {
    await executeAction({
      label: "x",
      kind: "openExternal",
      target: "https://example.com",
    });
    expect(vscode.env.openExternal).toHaveBeenCalled();
  });

  it("openExternal treats a plain path as a file URI", async () => {
    await executeAction({
      label: "x",
      kind: "openExternal",
      target: "/a/b.pdf",
    });
    expect(vscode.env.openExternal).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/a/b.pdf" }),
    );
  });

  it("ignores an empty target without throwing", async () => {
    const action = {
      label: "x",
      kind: "openFile",
      target: "  ",
    } as PluginAction;
    await expect(executeAction(action)).resolves.toBeUndefined();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
  });

  it("ignores an openExternal target with a disallowed scheme", async () => {
    // The shared vscode mock's Uri.parse hardcodes scheme:"file"; override it
    // here so this test exercises the real scheme-allowlist branch.
    (vscode.Uri.parse as jest.Mock).mockReturnValueOnce({
      scheme: "javascript",
      toString: () => "javascript:alert(1)",
    });
    await executeAction({
      label: "x",
      kind: "openExternal",
      target: "javascript:alert(1)",
    });
    expect(vscode.env.openExternal).not.toHaveBeenCalled();
  });
});
