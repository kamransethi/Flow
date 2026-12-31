import * as vscode from "vscode";
import {
  FlowHomeViewProvider,
  type FlowHomeController,
} from "../../../features/home/flowHomeView";
import * as sources from "../../../features/home/homeSources";
import { MessageType } from "../../../shared/messageTypes";

const mockConfig = { homeShareEnabled: false };
jest.mock("../../../features/home/homeSources", () => ({
  readHomeSources: jest.fn(),
  readHomeBadge: jest.fn(),
}));
jest.mock("../../../features/home/homeSnapshot", () => ({
  buildHomeSnapshot: () => ({
    snapshot: { left: { badge: 0 } },
    actions: new Map(),
  }),
}));
jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../../config/extensionConfig", () => ({
  SECTION: "flow",
  getExtensionConfig: () => ({
    homeShareEnabled: mockConfig.homeShareEnabled,
    homePanelTheme: "vscode",
    theme: "dark",
    themePreset: "flow",
  }),
}));

const readHomeSources = sources.readHomeSources as jest.Mock;
const readHomeBadge = sources.readHomeBadge as jest.Mock;
const refreshRemote = jest.fn(async () => {});

afterEach(() => {
  mockConfig.homeShareEnabled = false;
  refreshRemote.mockClear();
  jest.useRealTimers();
});

function setup() {
  jest.useFakeTimers();
  const webview = { postMessage: jest.fn(async () => true) };
  const context = {
    extensionUri: vscode.Uri.file("/ext"),
    subscriptions: [],
  } as unknown as vscode.ExtensionContext;
  const state = {
    section: () => "share",
    setSection: jest.fn(async () => {}),
    setDismissed: jest.fn(async () => {}),
    touch: jest.fn(async () => {}),
    getStarted: () => ({ dismissed: false, walkthroughOpened: false }),
    markWalkthroughOpened: jest.fn(async () => {}),
    showGetStarted: jest.fn(async () => {}),
  };
  const provider = new FlowHomeViewProvider(context, {
    state: state as never,
    git: async () => undefined,
    refreshRemote,
  });
  const view = { visible: false, webview, badge: undefined as unknown };
  (provider as unknown as { view: unknown }).view = view;
  return { provider, view, webview };
}

describe("FlowHomeViewProvider hidden refresh", () => {
  it("updates only the interrupt badge from readHomeBadge without a snapshot", async () => {
    readHomeBadge.mockResolvedValue({
      count: 1,
      tooltip: "1 Inbox item needs attention",
    });
    const { provider, view } = setup();
    provider.scheduleRefresh();
    await jest.advanceTimersByTimeAsync(250);
    expect(readHomeBadge).toHaveBeenCalled();
    expect(readHomeSources).not.toHaveBeenCalled();
    expect(view.badge).toEqual({
      value: 1,
      tooltip: "1 Inbox item needs attention",
    });
  });

  it("clears the badge when readHomeBadge is zero", async () => {
    readHomeBadge.mockResolvedValue({ count: 0 });
    const { provider, view } = setup();
    provider.scheduleRefresh();
    await jest.advanceTimersByTimeAsync(250);
    expect(view.badge).toBeUndefined();
  });

  it("runs the background remote check only when Home sharing is enabled", async () => {
    const { provider } = setup();
    const controller = (
      provider as unknown as { controller: FlowHomeController }
    ).controller;
    readHomeSources.mockResolvedValue({});

    await controller.handle({ type: MessageType.HOME_READY });
    expect(refreshRemote).not.toHaveBeenCalled();

    mockConfig.homeShareEnabled = true;
    await controller.handle({ type: MessageType.HOME_READY });
    expect(refreshRemote).toHaveBeenCalledTimes(1);
  });
});
