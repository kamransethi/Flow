import * as vscode from "vscode";
import {
  OPEN_OUTPUT_ACTION,
  startLongRunningOperation,
  type LongRunningOperationLog,
} from "../../core/longRunningOperation";
import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../core/successFlash";
import { getOutputChannel } from "../../core/logger";

function makeLog(): jest.Mocked<LongRunningOperationLog> {
  return {
    header: jest.fn(),
    line: jest.fn(),
    error: jest.fn(),
    show: jest.fn(),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  resetSuccessFlashForTests();
});

describe("startLongRunningOperation", () => {
  it("writes the header and phase lines, updates the status bar, and disposes it", () => {
    const log = makeLog();
    const op = startLongRunningOperation({
      title: "Export to PDF",
      statusMessage: "Exporting to PDF...",
      log,
    });
    expect(log.header).toHaveBeenCalledWith("Export to PDF");
    expect(log.line).toHaveBeenCalledWith("Exporting to PDF...");
    expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
      "$(sync~spin) Exporting to PDF...",
    );

    op.report("Preparing PDF export…");
    expect(log.line).toHaveBeenCalledWith("Preparing PDF export…");
    expect(vscode.window.setStatusBarMessage).toHaveBeenLastCalledWith(
      "$(sync~spin) Preparing PDF export…",
    );

    op.report("Rendering PDF...", { log: false });
    expect(log.line).not.toHaveBeenCalledWith("Rendering PDF...");

    const handle = (
      vscode.window.setStatusBarMessage as jest.Mock
    ).mock.results.at(-1)?.value as { dispose: jest.Mock };
    op.dispose();
    expect(handle.dispose).toHaveBeenCalled();
  });

  it("logs success and flashes the Flow status bar", () => {
    const log = makeLog();
    const op = startLongRunningOperation({
      title: "Install D2",
      statusMessage: "Installing D2…",
      log,
    });
    op.flash("Installed D2 0.12.0");
    expect(log.line).toHaveBeenCalledWith("✓ Installed D2 0.12.0");
    expect(getSuccessFlash()?.message).toBe("Installed D2 0.12.0");
  });

  it("toasts failure with Open Output and reveals the log when chosen", async () => {
    const log = makeLog();
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValueOnce(
      OPEN_OUTPUT_ACTION,
    );
    const op = startLongRunningOperation({
      title: "Install D2",
      statusMessage: "Installing D2…",
      log,
    });
    op.failure(new Error("offline"), "Could not install D2");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(log.error).toHaveBeenCalledWith("✗ Could not install D2: offline");
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "Could not install D2: offline",
      OPEN_OUTPUT_ACTION,
    );
    expect(log.show).toHaveBeenCalled();
  });

  it("logs header and progress through the shared Flow output channel by default", () => {
    const logChannel = getOutputChannel();
    const op = startLongRunningOperation({
      title: "Save to Git",
      statusMessage: "Git: Saving document…",
      scope: "[Flow][Git]",
    });
    op.log("$ git push");
    op.dispose();
    const lines = (logChannel.appendLine as jest.Mock).mock.calls.map(
      (call) => call[0] as string,
    );
    expect(lines.some((line) => line.includes("Save to Git"))).toBe(true);
    expect(lines.some((line) => line.includes("Git: Saving document…"))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes("$ git push"))).toBe(true);
  });
});
