/**
 * Tests for loggingHandler.ts — covers the SHOW_ERROR / SHOW_INFO / SHOW_STATUS /
 * WEBVIEW_LOG webview -> host notification relay.
 */

import * as vscode from "vscode";
import { registerLoggingHandlers } from "../../../editor/handlers/loggingHandler";
import { MessageType } from "../../../shared/messageTypes";
import { makeRouter } from "../../helpers/testProviderContext";
import { logError, logInfo, logWarn } from "../../../core/logger";

jest.mock("../../../core/logger", () => ({
  logError: jest.fn(),
  logInfo: jest.fn(),
  logWarn: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("registerLoggingHandlers", () => {
  it("registers SHOW_ERROR, SHOW_INFO, SHOW_STATUS, and WEBVIEW_LOG handlers", () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    expect(router.handlers.has(MessageType.SHOW_ERROR)).toBe(true);
    expect(router.handlers.has(MessageType.SHOW_INFO)).toBe(true);
    expect(router.handlers.has(MessageType.SHOW_STATUS)).toBe(true);
    expect(router.handlers.has(MessageType.WEBVIEW_LOG)).toBe(true);
  });
});

describe("handleShowError", () => {
  it("shows a VS Code error notification with the given message", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.SHOW_ERROR,
      { type: MessageType.SHOW_ERROR, message: "something failed" },
      {},
    );
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "something failed",
    );
  });
});

describe("handleShowInfo", () => {
  it("shows a VS Code information notification with the given message", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.SHOW_INFO,
      { type: MessageType.SHOW_INFO, message: "heads up" },
      {},
    );
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "heads up",
    );
  });
});

describe("handleShowStatus", () => {
  it("shows a transient status bar message with the default 3000ms duration", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.SHOW_STATUS,
      { type: MessageType.SHOW_STATUS, message: "$(check) Saved" },
      {},
    );
    expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
      "$(check) Saved",
      3000,
    );
  });

  it("honors a custom durationMs", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.SHOW_STATUS,
      {
        type: MessageType.SHOW_STATUS,
        message: "File URL copied to clipboard",
        durationMs: 5000,
      },
      {},
    );
    expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
      "File URL copied to clipboard",
      5000,
    );
  });
});

describe("handleWebviewLog", () => {
  it("logs error-level messages through logError without a toast", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.WEBVIEW_LOG,
      {
        type: MessageType.WEBVIEW_LOG,
        level: "error",
        message: "boom",
        details: { foo: "bar" },
      },
      {},
    );
    expect(logError).toHaveBeenCalledWith(
      "[Flow][WEBVIEW]",
      'boom {"foo":"bar"}',
      { toast: false },
    );
  });

  it("logs warning-level messages through logWarn", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.WEBVIEW_LOG,
      { type: MessageType.WEBVIEW_LOG, level: "warn", message: "careful" },
      {},
    );
    expect(logWarn).toHaveBeenCalledWith("[Flow][WEBVIEW]", "careful");
  });

  it("defaults to info-level logInfo when level is missing", async () => {
    const router = makeRouter();
    registerLoggingHandlers(router as never);
    await router.dispatch(
      MessageType.WEBVIEW_LOG,
      { type: MessageType.WEBVIEW_LOG, message: "hello" },
      {},
    );
    expect(logInfo).toHaveBeenCalledWith("[Flow][WEBVIEW]", "hello");
  });
});
