import * as vscode from "vscode";
import {
  getOutputChannel,
  initializeLogger,
  log,
  logInfo,
  logWarn,
  logError,
  onLogSeverity,
} from "../../core/logger";

beforeEach(() => jest.clearAllMocks());

describe("core/logger", () => {
  it("lazily creates a single shared 'Flow' output channel", () => {
    const channel = getOutputChannel();
    expect(vscode.window.createOutputChannel).toHaveBeenCalledWith("Flow");
    expect(getOutputChannel()).toBe(channel);
    expect(vscode.window.createOutputChannel).toHaveBeenCalledTimes(1);
  });

  it("registers the channel for disposal via the extension context", () => {
    const context = {
      subscriptions: { push: jest.fn() },
    } as unknown as vscode.ExtensionContext;
    initializeLogger(context);
    expect(context.subscriptions.push).toHaveBeenCalledWith(getOutputChannel());
  });

  it("formats lines as '<timestamp> [level] <scope> <message>'", () => {
    const channel = getOutputChannel();
    log("[Flow][Git]", "info", "Initial repository scan started");
    expect(channel.appendLine).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} \[info] \[Flow]\[Git] Initial repository scan started$/,
      ),
    );
  });

  it("logInfo/logWarn/logError use the matching level tag", () => {
    const channel = getOutputChannel();
    logInfo("[Flow][Git]", "a");
    logWarn("[Flow][Git]", "b");
    logError("[Flow][Git]", "c");
    expect(channel.appendLine).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("[info] [Flow][Git] a"),
    );
    expect(channel.appendLine).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("[warn] [Flow][Git] b"),
    );
    expect(channel.appendLine).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("[error] [Flow][Git] c"),
    );
  });

  it("logError defaults to showing a toast with a 'Show Output' action", () => {
    logError("[Flow][Test]", "boom", { toast: false });
    logError("[Flow][Test]", "boom2");
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "boom2",
      "Show Output",
    );
    expect(vscode.window.showErrorMessage).toHaveBeenCalledTimes(1);
  });

  it("logError({ toast: false }) logs without showing a toast", () => {
    logError("[Flow][Test]", "boom", { toast: false });
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
  });

  it("selecting 'Show Output' on the error toast reveals the channel", async () => {
    const channel = getOutputChannel();
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValueOnce(
      "Show Output",
    );
    logError("[Flow][Test]", "boom");
    await Promise.resolve();
    await Promise.resolve();
    expect(channel.show).toHaveBeenCalledWith(true);
  });

  it("onLogSeverity fires for logWarn and logError but not logInfo", () => {
    const received: string[] = [];
    const sub = onLogSeverity((level) => received.push(level));
    logInfo("[Flow][Test]", "a");
    logWarn("[Flow][Test]", "b");
    logError("[Flow][Test]", "c", { toast: false });
    sub.dispose();
    expect(received).toEqual(["warn", "error"]);
  });
});
