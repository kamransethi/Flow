/**
 * Spec 196: the host panel seam — options, registration, chrome/link pre-pass
 * and listener disposal shared by every Flow webview panel.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import * as flowChromeBridge from "../../editor/flowChromeBridge";
import * as linkRouting from "../../editor/utils/linkRouting";
import {
  attachFlowPanel,
  flowPanelOptions,
  flowWebviewOptions,
  openFlowPanel,
} from "../../editor/flowPanel";
import * as flowThemeBroadcaster from "../../services/flowThemeBroadcaster";

const extensionUri = vscode.Uri.file("/ext");
const column = vscode.ViewColumn.Active;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("flow panel options", () => {
  it("enables scripts, retains context and roots resources at the extension", () => {
    expect(flowWebviewOptions(extensionUri)).toEqual({
      enableScripts: true,
      localResourceRoots: [extensionUri],
    });
    expect(flowPanelOptions(extensionUri)).toEqual({
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [extensionUri],
    });
    expect(flowPanelOptions(extensionUri, undefined, false)).toEqual({
      enableScripts: true,
      retainContextWhenHidden: false,
      localResourceRoots: [extensionUri],
    });
  });
});

describe("openFlowPanel", () => {
  it("creates the panel with the shared options and registers it", () => {
    const panel = makeMockPanel();
    const create = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const register = jest.spyOn(flowThemeBroadcaster, "registerFlowPanel");

    const opened = openFlowPanel(
      "flow.test",
      "Test panel",
      column,
      extensionUri,
    );

    expect(opened).toBe(panel);
    expect(create).toHaveBeenCalledWith("flow.test", "Test panel", column, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [extensionUri],
    });
    expect(register).toHaveBeenCalledWith(panel);
  });

  it("honours retainContextWhenHidden: false for read-mostly panels (spec 235)", () => {
    const panel = makeMockPanel();
    const create = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    openFlowPanel("flow.test", "Test", column, extensionUri, {
      retainContextWhenHidden: false,
    });
    expect(create).toHaveBeenCalledWith("flow.test", "Test", column, {
      enableScripts: true,
      retainContextWhenHidden: false,
      localResourceRoots: [extensionUri],
    });
  });

  it("runs the chrome pre-pass before the caller handler", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const chrome = jest
      .spyOn(flowChromeBridge, "handleFlowChromeMessage")
      .mockImplementation(
        (message) => (message as { type?: string })?.type === "chrome",
      );
    const link = jest
      .spyOn(linkRouting, "handleLinkMessage")
      .mockReturnValue(false);
    const onMessage = jest.fn();

    openFlowPanel("flow.test", "Test", column, extensionUri, { onMessage });
    panel.simulateMessage({ type: "chrome" });
    panel.simulateMessage({ type: "app", value: 1 });
    await Promise.resolve();

    expect(chrome).toHaveBeenCalled();
    expect(link).toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith({ type: "app", value: 1 });
  });

  it("passes the document context to link routing", () => {
    const panel = makeMockPanel();
    const document = { uri: vscode.Uri.file("/ws/note.md") };
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const link = jest
      .spyOn(linkRouting, "handleLinkMessage")
      .mockReturnValue(true);

    openFlowPanel("flow.test", "Test", column, extensionUri, { document });
    panel.simulateMessage({ type: "link" });

    expect(link).toHaveBeenCalledWith({ type: "link" }, document);
  });

  it("disposes the message listener when the panel closes", () => {
    const panel = makeMockPanel();
    let onDispose: (() => void) | undefined;
    panel.onDidDispose = jest.fn((cb: () => void) => {
      onDispose = cb;
      return { dispose: jest.fn() };
    }) as unknown as typeof panel.onDidDispose;
    const subscription = { dispose: jest.fn() };
    panel.webview.onDidReceiveMessage = jest.fn(
      () => subscription,
    ) as unknown as typeof panel.webview.onDidReceiveMessage;
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    openFlowPanel("flow.test", "Test", column, extensionUri);
    onDispose?.();

    expect(subscription.dispose).toHaveBeenCalled();
  });

  it("can keep least-privilege resource roots", () => {
    const panel = makeMockPanel();
    const dist = vscode.Uri.file("/ext/dist");
    const create = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);

    openFlowPanel("flow.test", "Test", column, extensionUri, {
      localResourceRoots: [dist],
    });

    expect(create).toHaveBeenCalledWith(
      "flow.test",
      "Test",
      column,
      expect.objectContaining({ localResourceRoots: [dist] }),
    );
  });
});

describe("attachFlowPanel", () => {
  it("lets a custom editor opt out of chrome and links", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(flowChromeBridge, "handleFlowChromeMessage")
      .mockReturnValue(true);
    const link = jest
      .spyOn(linkRouting, "handleLinkMessage")
      .mockReturnValue(true);
    const onMessage = jest.fn();

    attachFlowPanel(panel as unknown as vscode.WebviewPanel, {
      chrome: false,
      links: false,
      onMessage,
    });
    panel.simulateMessage({ type: "app" });
    await Promise.resolve();

    expect(link).not.toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledWith({ type: "app" });
  });
});
