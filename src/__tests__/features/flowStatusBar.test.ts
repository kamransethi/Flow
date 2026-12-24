/**
 * Flow status bar host bridge (ADR 0017): state and the transient Done flash
 * are broadcast as plain snapshots to every registered Flow webview. Native
 * VS Code status bar items are never created — the shared Flow status bar
 * renders them once.
 */
import * as vscode from "vscode";
import { registerFlowStatusBar } from "../../features/flowStatusBar";
import { resetSuccessFlashForTests } from "../../core/successFlash";
import { flashSuccess } from "../../core/notifications";
import { STATUS_COMMANDS } from "../../features/flowStatusModel";
import { MessageType } from "../../shared/messageTypes";
import type { FlowStatusbarSnapshot } from "../../shared/flowStatusbar";
import {
  resetFlowStatusForTests,
  updateFlowStatus,
} from "../../services/flowStatusState";
import { registerFlowWebview } from "../../services/flowThemeBroadcaster";

function context(): vscode.ExtensionContext {
  return { subscriptions: [] } as unknown as vscode.ExtensionContext;
}

function lastSnapshot(webview: {
  postMessage: jest.Mock;
}): FlowStatusbarSnapshot {
  const calls = webview.postMessage.mock.calls;
  const last = calls[calls.length - 1]?.[0] as
    { type?: string; snapshot?: FlowStatusbarSnapshot } | undefined;
  expect(last?.type).toBe(MessageType.FLOW_STATUS_UPDATE);
  return last?.snapshot as FlowStatusbarSnapshot;
}

let webview: { postMessage: jest.Mock };
let registration: vscode.Disposable;

beforeEach(() => {
  jest.clearAllMocks();
  resetFlowStatusForTests();
  resetSuccessFlashForTests();
  (vscode.window.createStatusBarItem as jest.Mock).mockClear();
  webview = { postMessage: jest.fn().mockResolvedValue(true) };
  registration = registerFlowWebview(webview as unknown as vscode.Webview);
});

afterEach(() => {
  registration.dispose();
});

describe("flowStatusBar host bridge", () => {
  it("never creates native VS Code status bar items", () => {
    registerFlowStatusBar(context());
    expect(vscode.window.createStatusBarItem).not.toHaveBeenCalled();
  });

  it("broadcasts the initial hidden snapshot to registered webviews", () => {
    registerFlowStatusBar(context());
    const snapshot = lastSnapshot(webview);
    expect(snapshot.items["flow.status.graph"]?.visible).toBe(false);
    expect(snapshot.items["flow.status.writing"]?.visible).toBe(false);
    expect(snapshot.items["flow.status.updates"]?.visible).toBe(false);
    expect(snapshot.flash).toBeUndefined();
  });

  it("broadcasts state changes: broken links, writing and updates", () => {
    registerFlowStatusBar(context());
    updateFlowStatus("graph", {
      phase: "ready",
      brokenLinks: 2,
      docCount: 4,
    });
    expect(lastSnapshot(webview).items["flow.status.graph"]?.text).toBe(
      "$(warning) 2 broken links",
    );
    expect(
      lastSnapshot(webview).items["flow.status.graph"]?.command?.command,
    ).toBe(STATUS_COMMANDS.showLinkIssues);

    updateFlowStatus("writing", {
      note: { fileName: "a.md", words: 3, characters: 10, readingTime: 1 },
    });
    expect(lastSnapshot(webview).items["flow.status.writing"]?.text).toBe(
      "$(pencil) 3 words",
    );

    updateFlowStatus("updates", { logSeverity: "warn" });
    expect(lastSnapshot(webview).items["flow.status.updates"]?.visible).toBe(
      true,
    );
  });

  it("broadcasts the Done flash and clears it after 5s", () => {
    jest.useFakeTimers();
    try {
      registerFlowStatusBar(context());
      flashSuccess("Updated 42 links");
      expect(lastSnapshot(webview).flash).toEqual(
        expect.objectContaining({
          message: "Updated 42 links",
          command: STATUS_COMMANDS.showLog,
        }),
      );
      jest.advanceTimersByTime(4999);
      expect(lastSnapshot(webview).flash).toBeDefined();
      jest.advanceTimersByTime(1);
      expect(lastSnapshot(webview).flash).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it("replaces an active flash and restarts the timer", () => {
    jest.useFakeTimers();
    try {
      registerFlowStatusBar(context());
      flashSuccess("first");
      jest.advanceTimersByTime(4000);
      flashSuccess("second");
      expect(lastSnapshot(webview).flash?.message).toBe("second");
      jest.advanceTimersByTime(4000);
      expect(lastSnapshot(webview).flash?.message).toBe("second");
      jest.advanceTimersByTime(1000);
      expect(lastSnapshot(webview).flash).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it("registers the internal show-log command and disposes with the extension", () => {
    const ctx = context();
    const spy = jest.spyOn(vscode.commands, "registerCommand");
    registerFlowStatusBar(ctx);
    expect(spy).toHaveBeenCalledWith(
      STATUS_COMMANDS.showLog,
      expect.any(Function),
    );
    expect(ctx.subscriptions.length).toBeGreaterThanOrEqual(3);
    spy.mockRestore();
  });

  it("drops a webview that rejects the broadcast without throwing", () => {
    const bad = {
      postMessage: jest.fn().mockRejectedValue(new Error("gone")),
    };
    const reg = registerFlowWebview(bad as unknown as vscode.Webview);
    try {
      expect(() => registerFlowStatusBar(context())).not.toThrow();
    } finally {
      reg.dispose();
    }
  });
});
