import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { createMessageRouter } from "../../editor/messageRouter";

// The bridge pulls live Flow callbacks; stub them so the test doesn't depend on
// an initialized knowledge-graph database.
jest.mock("../../features/flow/index", () => ({
  getIndexerCallbacks: () => null,
  getGraphCallbacks: () => ({
    getStats: () => null,
    rebuild: async () => ({ docCount: 0, elapsedS: "0" }),
  }),
  setProgressPushCallback: () => {},
}));

import { plugin as settingsBridgePlugin } from "../../editor/handlers/settingsBridgeHandler";
import { SETTINGS_MESSAGE_HANDLERS } from "../../editor/SettingsPanel";

describe("settingsBridgeHandler", () => {
  const ctx = {
    extensionContext: {} as vscode.ExtensionContext,
    sync: {} as never,
    getWebviewSettings: () => ({}),
    getUpdateChecker: () => undefined,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    const mockConfig = {
      get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
      inspect: jest.fn(() => undefined),
      update: jest.fn().mockResolvedValue(undefined),
    };
    (vscode.workspace.getConfiguration as jest.Mock) = jest
      .fn()
      .mockReturnValue(mockConfig);
  });

  it("registers every handleSettingsMessage input type but never updateSetting", () => {
    const registered: string[] = [];
    const router = {
      register: (t: string) => registered.push(t),
      route: () => false,
    };

    settingsBridgePlugin.register(router as never, ctx);

    expect(registered).toContain(MessageType.SETTINGS_GET_ALL);
    expect(registered).toContain(MessageType.QUICK_PROMPTS_GET);
    // updateSetting is owned by the editor's uiHandlers — must not be re-bridged.
    expect(registered).not.toContain(MessageType.UPDATE_SETTING);
    // Regression guard: message *values* don't all start with "settings."
    // or "quickPrompts." (they use legacy "mcp."/"indexer."/"graph."
    // namespaces) — a naive prefix filter silently dropped them from the
    // in-editor overlay bridge entirely.
    expect(registered).toContain(MessageType.SETTINGS_INDEXER_GET_STATS);
    expect(registered).toContain(MessageType.SETTINGS_INDEXER_REBUILD);
  });

  it("forwards a settings request to handleSettingsMessage, replying on the editor webview", () => {
    const router = createMessageRouter();
    settingsBridgePlugin.register(router, ctx);

    const webview = { postMessage: jest.fn() };
    const handled = router.route(
      { type: MessageType.SETTINGS_GET_ALL },
      {
        document: {} as never,
        webview: webview as never,
        getConfig: <T>(_k: string, d: T) => d,
        createLlmProvider: () => ({}) as never,
      },
    );

    expect(handled).toBe(true);
    expect(webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.SETTINGS_ALL_DATA }),
    );
  });

  it("forwards exactly the Settings registry's types except updateSetting", () => {
    // BRIDGE_TYPES is derived from SETTINGS_MESSAGE_HANDLERS so a new
    // Settings handler can never be silently unreachable from the overlay
    // (the hand-maintained list once drifted from the handlers).
    const registered: string[] = [];
    settingsBridgePlugin.register(
      {
        register: (t: string) => registered.push(t),
        route: () => false,
      } as never,
      ctx,
    );
    const expected = Object.keys(SETTINGS_MESSAGE_HANDLERS).filter(
      (t) => t !== MessageType.UPDATE_SETTING,
    );
    expect(registered.sort()).toEqual(expected.sort());
  });
});
