/** @jest-environment jsdom */
import {
  onHostMessage,
  setHostResponder,
  dispatchHostMessage,
  type HostMessageContext,
  _resetHostMessageRouterForTest,
} from "../../../webview/core/hostMessageRouter";
import { MessageType } from "../../../shared/messageTypes";

const ctx: HostMessageContext = {
  getEditor: () => null,
  vscode: { postMessage: jest.fn() },
  getCurrentFrontmatter: () => null,
};

afterEach(() => _resetHostMessageRouterForTest());

describe("hostMessageRouter", () => {
  it("delivers a message to the handler registered for its type, with the context", () => {
    const handler = jest.fn();
    onHostMessage(MessageType.SAVED, handler);

    const handled = dispatchHostMessage(
      { type: MessageType.SAVED, requestId: "r1" },
      ctx,
    );

    expect(handled).toBe(true);
    expect(handler).toHaveBeenCalledWith(
      { type: MessageType.SAVED, requestId: "r1" },
      ctx,
    );
  });

  it("delivers to every handler registered for the same type", () => {
    const a = jest.fn();
    const b = jest.fn();
    onHostMessage(MessageType.NOTE_INDEX, a);
    onHostMessage(MessageType.NOTE_INDEX, b);

    dispatchHostMessage({ type: MessageType.NOTE_INDEX, notes: [] }, ctx);

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("returns false when nothing is registered for the type", () => {
    expect(dispatchHostMessage({ type: "nobodyListens" }, ctx)).toBe(false);
  });

  it("stops delivering after the returned unsubscribe is called", () => {
    const handler = jest.fn();
    const off = onHostMessage(MessageType.SAVED, handler);
    off();

    expect(dispatchHostMessage({ type: MessageType.SAVED }, ctx)).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });

  it("a responder slot holds one handler: setting replaces, undefined clears", () => {
    const first = jest.fn();
    const second = jest.fn();
    setHostResponder(MessageType.SETTINGS_AI_HOST, first);
    setHostResponder(MessageType.SETTINGS_AI_HOST, second);
    dispatchHostMessage({ type: MessageType.SETTINGS_AI_HOST }, ctx);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    setHostResponder(MessageType.SETTINGS_AI_HOST, undefined);
    dispatchHostMessage({ type: MessageType.SETTINGS_AI_HOST }, ctx);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("keeps delivering to other handlers when one throws", () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation();
    const after = jest.fn();
    onHostMessage(MessageType.SAVED, () => {
      throw new Error("boom");
    });
    onHostMessage(MessageType.SAVED, after);

    dispatchHostMessage({ type: MessageType.SAVED }, ctx);

    expect(after).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
