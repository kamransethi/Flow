jest.mock("../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

import type * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import {
  broadcastFlowTheme,
  flowWebviewCount,
  registerFlowPanel,
  registerFlowWebview,
} from "../../services/flowThemeBroadcaster";
import { MessageType } from "../../shared/messageTypes";

function makeWebview(postMessage: jest.Mock = jest.fn()) {
  return { postMessage } as unknown as vscode.Webview & {
    postMessage: jest.Mock;
  };
}

describe("flowThemeBroadcaster", () => {
  const registrations: vscode.Disposable[] = [];
  const track = (d: vscode.Disposable) => {
    registrations.push(d);
    return d;
  };

  afterEach(() => {
    registrations.splice(0).forEach((d) => d.dispose());
    jest.clearAllMocks();
  });

  it("posts the theme to every registered webview", () => {
    const a = makeWebview();
    const b = makeWebview();
    track(registerFlowWebview(a));
    track(registerFlowWebview(b));

    broadcastFlowTheme("dark");

    const msg = {
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "dark",
      preset: "flow",
    };
    expect(a.postMessage).toHaveBeenCalledWith(msg);
    expect(b.postMessage).toHaveBeenCalledWith(msg);
  });

  it("posts the selected preset and normalizes unknown values", () => {
    const a = makeWebview();
    track(registerFlowWebview(a));

    broadcastFlowTheme("light", "warm-editorial");
    expect(a.postMessage).toHaveBeenLastCalledWith({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "light",
      preset: "warm-editorial",
    });

    broadcastFlowTheme("dark", "sepia" as never);
    expect(a.postMessage).toHaveBeenLastCalledWith({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "dark",
      preset: "flow",
    });
  });

  it("posts the evening mode as-is and narrows unknown modes to light", () => {
    const a = makeWebview();
    track(registerFlowWebview(a));

    broadcastFlowTheme("evening", "nordic-paper");
    expect(a.postMessage).toHaveBeenLastCalledWith({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "evening",
      preset: "nordic-paper",
    });

    broadcastFlowTheme("sepia" as never);
    expect(a.postMessage).toHaveBeenLastCalledWith({
      type: MessageType.FLOW_THEME_UPDATE,
      theme: "light",
      preset: "flow",
    });
  });

  it("stops posting to a webview once its registration is disposed", () => {
    const a = makeWebview();
    const reg = registerFlowWebview(a);
    expect(flowWebviewCount()).toBe(1);
    reg.dispose();
    expect(flowWebviewCount()).toBe(0);

    broadcastFlowTheme("light");

    expect(a.postMessage).not.toHaveBeenCalled();
  });

  it("unregisters a panel's webview when the panel is disposed", () => {
    let onDispose: () => void = () => {};
    const webview = makeWebview();
    registerFlowPanel({
      webview,
      onDidDispose: ((cb: () => void) => {
        onDispose = cb;
        return { dispose: jest.fn() };
      }) as never,
    });
    expect(flowWebviewCount()).toBe(1);

    onDispose();

    expect(flowWebviewCount()).toBe(0);
  });

  it("swallows a throwing webview, logs it, and still reaches the others", () => {
    const bad = makeWebview(
      jest.fn(() => {
        throw new Error("Webview is disposed");
      }),
    );
    const good = makeWebview();
    track(registerFlowWebview(bad));
    track(registerFlowWebview(good));

    expect(() => broadcastFlowTheme("dark")).not.toThrow();

    expect(good.postMessage).toHaveBeenCalledTimes(1);
    expect(logWarn).toHaveBeenCalledWith(
      "[Flow][Theme]",
      expect.stringContaining("Webview is disposed"),
    );
    expect(flowWebviewCount()).toBe(1);
  });

  it("drops a webview whose postMessage promise rejects", async () => {
    const bad = makeWebview(jest.fn(() => Promise.reject(new Error("gone"))));
    track(registerFlowWebview(bad));

    broadcastFlowTheme("dark");
    await Promise.resolve();
    await Promise.resolve();

    expect(flowWebviewCount()).toBe(0);
    expect(logWarn).toHaveBeenCalled();
  });
});
