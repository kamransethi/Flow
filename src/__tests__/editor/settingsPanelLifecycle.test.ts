import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";
import { openSettingsPanel } from "../../editor/SettingsPanel";

type Disposable = { dispose: jest.Mock };

/** A mock panel whose onDidDispose callback the test can fire. */
function makeDisposablePanel() {
  const panel = makeMockPanel();
  const onDispose: Array<() => void> = [];
  return Object.assign(panel, {
    onDidDispose: jest.fn((cb: () => void) => {
      onDispose.push(cb);
      return { dispose: jest.fn() };
    }),
    close: () => onDispose.forEach((cb) => cb()),
  });
}

function makeContext() {
  return {
    subscriptions: [] as Disposable[],
    extensionUri: vscode.Uri.file("/ext"),
  } as unknown as vscode.ExtensionContext;
}

// Regression: openSettingsPanel registered its message listener and an
// onDidChangeConfiguration listener into context.subscriptions — the
// extension's lifetime, not the panel's. Every open/close cycle leaked both,
// and the stale config listener kept posting to the disposed panel.
describe("openSettingsPanel lifecycle", () => {
  it("does not accumulate listeners in context.subscriptions across reopen", () => {
    const context = makeContext();
    for (let i = 0; i < 2; i++) {
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );
      openSettingsPanel(context);
      panel.close();
    }
    expect(context.subscriptions).toHaveLength(0);
  });

  it("drops retainContextWhenHidden for the read-mostly Settings panel (spec 235)", () => {
    const context = makeContext();
    const panel = makeDisposablePanel();
    (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(panel);
    openSettingsPanel(context);
    const options = (vscode.window.createWebviewPanel as jest.Mock).mock
      .calls[0][3] as { retainContextWhenHidden?: boolean };
    expect(options.retainContextWhenHidden).toBe(false);
    panel.close();
  });

  it("disposes the panel's message listener when it closes", () => {
    const context = makeContext();
    const panel = makeDisposablePanel();
    (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(panel);

    openSettingsPanel(context);
    const messageListener = (panel.webview.onDidReceiveMessage as jest.Mock)
      .mock.results[0].value as Disposable;
    panel.close();

    expect(messageListener.dispose).toHaveBeenCalled();
  });

  it("renders the theme up front and leaves theme changes to the shared broadcaster", () => {
    const context = makeContext();
    const panel = makeDisposablePanel();
    (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(panel);

    openSettingsPanel(context);

    expect(panel.webview.html).toContain(
      '<html lang="en" data-theme="light" data-theme-preset="flow"',
    );
    expect(panel.webview.html).toContain(
      '<body data-theme="light" data-theme-preset="flow" data-flow-mode="light">',
    );
    panel.close();
  });

  it("registers a configuration listener for the panel only and disposes it on close", () => {
    const context = makeContext();
    const panel = makeDisposablePanel();
    (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(panel);
    const configMock = vscode.workspace.onDidChangeConfiguration as jest.Mock;
    configMock.mockClear();

    openSettingsPanel(context);

    expect(configMock).toHaveBeenCalledTimes(1);
    const configListener = configMock.mock.results[0].value as Disposable;
    expect(context.subscriptions).toHaveLength(0);
    panel.close();
    expect(configListener.dispose).toHaveBeenCalled();
  });

  describe("refresh on configuration change", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("pushes a fresh snapshot (settings and overrides) after a debounce, only for this extension's section", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );
      const configMock = vscode.workspace.onDidChangeConfiguration as jest.Mock;
      configMock.mockClear();
      openSettingsPanel(context);
      const listener = configMock.mock.calls[0][0] as (e: {
        affectsConfiguration: (s: string) => boolean;
      }) => void;
      const post = panel.webview.postMessage as jest.Mock;
      post.mockClear();

      listener({ affectsConfiguration: () => false });
      jest.advanceTimersByTime(500);
      expect(post).not.toHaveBeenCalled();

      listener({ affectsConfiguration: () => true });
      listener({ affectsConfiguration: () => true });
      jest.advanceTimersByTime(500);
      expect(post).toHaveBeenCalledTimes(1);
      expect(post.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          type: MessageType.SETTINGS_ALL_DATA,
          settings: expect.any(Object),
          overrides: expect.any(Object),
        }),
      );
      panel.close();
    });

    it("does not push after the panel closed", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );
      const configMock = vscode.workspace.onDidChangeConfiguration as jest.Mock;
      configMock.mockClear();
      openSettingsPanel(context);
      const listener = configMock.mock.calls[0][0] as (e: {
        affectsConfiguration: (s: string) => boolean;
      }) => void;
      const post = panel.webview.postMessage as jest.Mock;
      post.mockClear();

      listener({ affectsConfiguration: () => true });
      panel.close();
      jest.advanceTimersByTime(500);
      expect(post).not.toHaveBeenCalled();
    });
  });

  describe("deep links", () => {
    it("writes the target onto the root element for a fresh panel", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );

      openSettingsPanel(context, {
        page: "indexer",
        anchor: "flow.indexer.enabled",
      });

      expect(panel.webview.html).toContain(
        '<div id="settings-root" data-page="indexer" data-anchor="indexer.enabled">',
      );
      panel.close();
    });

    it("emits no target attributes when opened without one", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );

      openSettingsPanel(context);

      expect(panel.webview.html).toContain('<div id="settings-root"></div>');
      panel.close();
    });

    it("drops an invalid page and escapes the anchor", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );

      openSettingsPanel(context, {
        page: "nope" as never,
        anchor: 'x"><script>',
      });

      expect(panel.webview.html).not.toContain("data-page");
      expect(panel.webview.html).not.toContain('"><script>');
      panel.close();
    });

    it("reveals an open panel, refreshes it and navigates to the target", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );
      openSettingsPanel(context);
      const post = panel.webview.postMessage as jest.Mock;
      post.mockClear();

      openSettingsPanel(context, { page: "ai", anchor: "aiModel" });

      expect(panel.reveal).toHaveBeenCalled();
      const types = post.mock.calls.map((c) => (c[0] as { type: string }).type);
      expect(types).toEqual([
        MessageType.SETTINGS_ALL_DATA,
        MessageType.SETTINGS_NAVIGATE,
      ]);
      expect(post.mock.calls[1][0]).toEqual({
        type: MessageType.SETTINGS_NAVIGATE,
        page: "ai",
        anchor: "aiModel",
      });
      panel.close();
    });

    it("refreshes an open panel without navigating when no target is given", () => {
      const context = makeContext();
      const panel = makeDisposablePanel();
      (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(
        panel,
      );
      openSettingsPanel(context);
      const post = panel.webview.postMessage as jest.Mock;
      post.mockClear();

      openSettingsPanel(context);

      const types = post.mock.calls.map((c) => (c[0] as { type: string }).type);
      expect(types).toEqual([MessageType.SETTINGS_ALL_DATA]);
      panel.close();
    });
  });
});
