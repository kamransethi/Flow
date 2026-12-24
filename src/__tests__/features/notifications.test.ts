import * as vscode from "vscode";
import {
  showSuccessWithActions,
  showWarningWithActions,
  showError,
  confirmModal,
} from "../../features/notifications";

describe("notifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("showSuccessWithActions", () => {
    it("passes the message and action labels to showInformationMessage and returns the clicked action", async () => {
      (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
        "Open",
      );

      const choice = await showSuccessWithActions(
        "Exported to file.pdf",
        "Open",
        "Show in Folder",
      );

      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
        "Exported to file.pdf",
        "Open",
        "Show in Folder",
      );
      expect(choice).toBe("Open");
    });

    it("works as a plain toast with no actions", async () => {
      (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
        undefined,
      );

      await showSuccessWithActions("Saved");

      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
        "Saved",
      );
    });
  });

  describe("showWarningWithActions", () => {
    it("routes through showWarningMessage and returns the clicked action", async () => {
      (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(
        "Open Settings",
      );

      const choice = await showWarningWithActions(
        "Configure a base URL first",
        "Open Settings",
      );

      expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
        "Configure a base URL first",
        "Open Settings",
      );
      expect(choice).toBe("Open Settings");
    });
  });

  describe("showError", () => {
    it("prefixes an Error's message when a prefix is given", () => {
      showError(new Error("boom"), "Export failed");

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        "Export failed: boom",
      );
    });

    it("stringifies non-Error thrown values", () => {
      showError("plain string error");

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        "plain string error",
      );
    });

    it("forwards action labels", () => {
      showError(new Error("nope"), "Failed", "Retry");

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        "Failed: nope",
        "Retry",
      );
    });
  });

  describe("confirmModal", () => {
    it("shows a warning modal by default and returns true when the confirm label is clicked", async () => {
      (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(
        "Continue",
      );

      const confirmed = await confirmModal(
        "Write token in plaintext?",
        "Continue",
      );

      expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
        "Write token in plaintext?",
        { modal: true },
        "Continue",
      );
      expect(confirmed).toBe(true);
    });

    it("returns false when the user dismisses the modal", async () => {
      (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(
        undefined,
      );

      const confirmed = await confirmModal("Proceed?", "Yes");

      expect(confirmed).toBe(false);
    });

    it("uses an informational modal when severity is 'info'", async () => {
      (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
        "Use This Path",
      );

      const confirmed = await confirmModal(
        "Use detected path?",
        "Use This Path",
        {
          severity: "info",
        },
      );

      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
        "Use detected path?",
        { modal: true },
        "Use This Path",
      );
      expect(confirmed).toBe(true);
    });
  });
});
