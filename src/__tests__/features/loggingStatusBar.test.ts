import * as vscode from "vscode";
import {
  raiseLogSeverity,
  registerLoggingStatusBar,
} from "../../features/loggingStatusBar";
import { getOutputChannel, logWarn, logError } from "../../core/logger";
import {
  getFlowStatus,
  resetFlowStatusForTests,
} from "../../services/flowStatusState";

// The severity feeds the Updates status item (flow.status.updates); its
// presentation is tested in src/__tests__/features/flowStatusModel.test.ts.

describe("raiseLogSeverity", () => {
  it("raises none → warn → error and never lowers", () => {
    expect(raiseLogSeverity("none", "info")).toBe("none");
    expect(raiseLogSeverity("none", "warn")).toBe("warn");
    expect(raiseLogSeverity("warn", "error")).toBe("error");
    expect(raiseLogSeverity("error", "warn")).toBe("error");
  });
});

describe("registerLoggingStatusBar", () => {
  let commands: Map<string, () => unknown>;

  beforeEach(() => {
    resetFlowStatusForTests();
    commands = new Map();
    (vscode.commands.registerCommand as jest.Mock).mockImplementation(
      (id: string, cb: () => unknown) => {
        commands.set(id, cb);
        return { dispose: jest.fn() };
      },
    );
  });

  function register(): void {
    registerLoggingStatusBar({
      subscriptions: { push: jest.fn() },
    } as unknown as vscode.ExtensionContext);
  }

  it("raises to 'error' even if a 'warn' fired first, until clicked", () => {
    register();
    expect(getFlowStatus().updates.logSeverity).toBe("none");

    logWarn("[Flow][Test]", "a warning");
    expect(getFlowStatus().updates.logSeverity).toBe("warn");

    logError("[Flow][Test]", "an error", { toast: false });
    expect(getFlowStatus().updates.logSeverity).toBe("error");
  });

  it("the click command opens the Flow log and clears the indicator", () => {
    register();
    logError("[Flow][Test]", "an error", { toast: false });
    const show = jest.spyOn(getOutputChannel(), "show");
    commands.get("flow.logging.statusBarClick")?.();
    expect(getFlowStatus().updates.logSeverity).toBe("none");
    expect(show).toHaveBeenCalledWith(true);
  });
});
