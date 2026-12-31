import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
  LEGACY_FOCUS_ALIASES,
  registerFlowHome,
} from "../../../features/home/flowHome";
import { HOME_SHARE_COMMANDS } from "../../../features/home/homeShareCommands";
import * as homeSources from "../../../features/home/homeSources";
import {
  showError,
  showWarningWithActions,
} from "../../../features/notifications";
import * as homeShareActions from "../../../features/home/homeShareActions";
import * as pluginsIndex from "../../../features/plugins/index";

const mockConfig = { homeShareEnabled: false };
const mockConfigListeners: Array<
  (config: { homeShareEnabled: boolean }) => void
> = [];

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: () => mockConfig,
  onConfigChange: (
    listener: (config: { homeShareEnabled: boolean }) => void,
  ) => {
    mockConfigListeners.push(listener);
    return { dispose: jest.fn() };
  },
}));
jest.mock("../../../features/home/homeShareActions", () => ({
  openShareDiff: jest.fn(),
  openShareHistory: jest.fn(),
  refreshShareRemote: jest.fn(async () => {}),
  runShareGetLatest: jest.fn(),
  runShareRecovery: jest.fn(),
  runShareResolve: jest.fn(),
  runShareSave: jest.fn(),
  runShareUndo: jest.fn(),
}));

const mockRefreshShareRemote = homeShareActions.refreshShareRemote as jest.Mock;

const providerMock = {
  scheduleRefresh: jest.fn(),
  reveal: jest.fn(async () => undefined),
  dispose: jest.fn(),
  visible: true,
};
let providerDeps: { onViewResolved?: () => void } = {};
jest.mock("../../../features/home/flowHomeView", () => ({
  FLOW_HOME_VIEW_ID: "flow.view.home",
  FlowHomeViewProvider: jest.fn((_ctx: unknown, deps: object) => {
    providerDeps = deps as { onViewResolved?: () => void };
    return providerMock;
  }),
}));
const touch = jest.fn(async () => undefined);
const showGetStarted = jest.fn(async () => undefined);
const markWalkthroughOpened = jest.fn(async () => undefined);
const migrateLegacyTab = jest.fn(async () => undefined);
jest.mock("../../../services/flowHomeState", () => ({
  createFlowHomeState: jest.fn(() => ({
    touch,
    showGetStarted,
    markWalkthroughOpened,
    migrateLegacyTab,
    section: () => "share",
  })),
}));
jest.mock("../../../features/home/homeSources", () => ({
  getGitApi: jest.fn(async () => undefined),
  readGitState: jest.fn(() => undefined),
  readActiveNote: jest.fn(() => ({ kind: "none" })),
  readTemplateNotes: jest.fn(() => []),
}));
jest.mock("../../../features/flow/flowCallbacks", () => ({
  getProgressState: jest.fn(() => ({ phase: "ready" })),
}));
const wikilinkListeners: Array<() => void> = [];
jest.mock("../../../features/flow/flowWikilinkQueries", () => ({
  onWikilinkIndexChange: jest.fn((l: () => void) => {
    wikilinkListeners.push(l);
    return { dispose: jest.fn() };
  }),
}));
jest.mock("../../../features/flow/linkGuardian/linkIgnore", () => ({
  onDidChangeLinkIgnore: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock("../../../features/flow/linkGuardian/linkHealthView", () => ({
  getLinkHealthRegistration: jest.fn(() => undefined),
}));
jest.mock("../../../services/flowStatusState", () => ({
  onFlowStatusChange: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock("../../../features/plugins/index", () => ({
  getExternalPluginsDir: jest.fn(() => "/home/plugins"),
  rediscoverPlugins: jest.fn(),
  onPluginsChanged: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock("../../../features/plugins/pythonEnv", () => ({
  getPluginsRuntimeDir: jest.fn(() => "/runtime"),
}));
jest.mock("../../../services/skillLibraryRuntime", () => ({
  onSkillCatalogChange: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock("../../../features/notifications", () => ({
  showError: jest.fn(),
  showWarningWithActions: jest.fn(),
}));

const win = vscode.window as unknown as Record<string, jest.Mock>;
const contexts: vscode.ExtensionContext[] = [];

function makeContext() {
  const context = {
    subscriptions: [] as vscode.Disposable[],
    extension: { id: "kamransethi.gpt-ai-markdown-editor" },
    secrets: {
      get: jest.fn(async () => undefined),
      onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    },
  } as unknown as vscode.ExtensionContext;
  contexts.push(context);
  return context;
}

function commandHandler(id: string): (...args: unknown[]) => unknown {
  const call = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
    ([name]) => name === id,
  );
  expect(call).toBeDefined();
  return call![1];
}

beforeEach(() => {
  jest.clearAllMocks();
  mockConfigListeners.length = 0;
  mockConfig.homeShareEnabled = false;
  wikiLinkReset();
  win.registerWebviewViewProvider = jest.fn(() => ({ dispose: jest.fn() }));
  win.onDidChangeActiveTextEditor = jest.fn(() => ({ dispose: jest.fn() }));
  (win.tabGroups as unknown as { onDidChangeTabs: jest.Mock }).onDidChangeTabs =
    jest.fn(() => ({ dispose: jest.fn() }));
  vscode.workspace.createFileSystemWatcher = jest.fn(() => ({
    dispose: jest.fn(),
    onDidCreate: jest.fn(() => ({ dispose: jest.fn() })),
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    onDidDelete: jest.fn(() => ({ dispose: jest.fn() })),
  })) as never;
});

function wikiLinkReset(): void {
  wikilinkListeners.length = 0;
}

afterEach(() => {
  for (const c of contexts.splice(0))
    c.subscriptions.forEach((d) => d.dispose());
});

describe("registerFlowHome", () => {
  it("registers the Home webview view without retaining hidden context (spec 235)", () => {
    registerFlowHome(makeContext());
    expect(win.registerWebviewViewProvider).toHaveBeenCalledWith(
      "flow.view.home",
      providerMock,
      { webviewOptions: { retainContextWhenHidden: false } },
    );
  });

  it("migrates the remembered legacy tab once", () => {
    registerFlowHome(makeContext());
    expect(migrateLegacyTab).toHaveBeenCalledTimes(1);
  });

  it("registers no refresh listeners or poll until the panel is first resolved (lazy)", () => {
    const interval = jest.spyOn(globalThis, "setInterval");
    const context = makeContext();
    registerFlowHome(context);
    expect(wikilinkListeners).toHaveLength(0);
    expect(win.onDidChangeActiveTextEditor).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
    providerDeps.onViewResolved?.();
    expect(wikilinkListeners).toHaveLength(1);
    expect(win.onDidChangeActiveTextEditor).toHaveBeenCalled();
    expect(interval).toHaveBeenCalled();
    interval.mockRestore();
  });

  it("refreshes Home and checks the remote only when the flag turns on", async () => {
    registerFlowHome(makeContext());
    providerDeps.onViewResolved?.();
    const onConfigChange = mockConfigListeners[0];
    expect(onConfigChange).toBeDefined();

    onConfigChange?.({ homeShareEnabled: false });
    expect(mockRefreshShareRemote).not.toHaveBeenCalled();

    onConfigChange?.({ homeShareEnabled: true });
    await Promise.resolve();
    expect(providerMock.scheduleRefresh).toHaveBeenCalled();
    expect(mockRefreshShareRemote).toHaveBeenCalledTimes(1);
  });

  it("schedules a refresh from the index, editor and tab triggers once opened", () => {
    registerFlowHome(makeContext());
    providerDeps.onViewResolved?.();
    wikilinkListeners.forEach((l) => l());
    (win.onDidChangeActiveTextEditor.mock.calls[0][0] as () => void)();
    expect(providerMock.scheduleRefresh).toHaveBeenCalledTimes(2);
  });

  it("puts every disposable on the extension context", () => {
    const context = makeContext();
    const disposables = registerFlowHome(context);
    providerDeps.onViewResolved?.();
    expect(disposables.length).toBeGreaterThan(0);
    for (const d of disposables) expect(context.subscriptions).toContain(d);
  });

  it("opens Home on a section, mapping legacy tab names and ignoring junk", async () => {
    registerFlowHome(makeContext());
    const open = commandHandler("flow.home.open");
    await open("setup");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("inbox");
    await open("workspace");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("share");
    await open("attention");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("inbox");
    await open("get-started");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("inbox");
    await open("create");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("docs");
    await open("health");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("inbox");
    await open("nope");
    expect(providerMock.reveal).toHaveBeenLastCalledWith("share");
    await open();
    expect(providerMock.reveal).toHaveBeenLastCalledWith("share");
  });

  it("re-shows the get-started checklist and refreshes Home on command", async () => {
    registerFlowHome(makeContext());
    await commandHandler("flow.home.showGetStarted")();
    expect(showGetStarted).toHaveBeenCalled();
    expect(providerMock.reveal).toHaveBeenCalledWith("inbox");
    commandHandler("flow.home.refresh")();
    expect(providerMock.scheduleRefresh).toHaveBeenCalled();
  });

  it.each(Object.entries(LEGACY_FOCUS_ALIASES))(
    "keeps %s working by opening Home on %s",
    async (id, section) => {
      registerFlowHome(makeContext());
      await commandHandler(id)();
      expect(providerMock.reveal).toHaveBeenCalledWith(section);
    },
  );

  it("keeps all share commands registered while the feature flag is off", () => {
    registerFlowHome(makeContext());
    for (const id of [
      "flow.home.newNote",
      "flow.home.newFromTemplate",
      "flow.home.retryShare",
      ...Object.values(HOME_SHARE_COMMANDS),
    ]) {
      expect(() => commandHandler(id)).not.toThrow();
    }
  });

  it("re-discovers plugins from flow.plugins.refresh", () => {
    registerFlowHome(makeContext());
    commandHandler("flow.plugins.refresh")();
    expect(pluginsIndex.rediscoverPlugins).toHaveBeenCalledTimes(1);
  });

  it("opens the walkthrough and records it", async () => {
    registerFlowHome(makeContext());
    await commandHandler("flow.openWalkthrough")();
    expect(markWalkthroughOpened).toHaveBeenCalled();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.action.openWalkthrough",
      "kamransethi.gpt-ai-markdown-editor#flow.getStarted",
      false,
    );
  });
});

describe("registerFlowHome new note commands", () => {
  let wsDir = "";
  const workspaceMock = vscode.workspace as unknown as {
    workspaceFolders?: Array<{ uri: vscode.Uri }>;
  };

  beforeEach(() => {
    wsDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-home-new-note-"));
    workspaceMock.workspaceFolders = [{ uri: vscode.Uri.file(wsDir) }];
  });

  afterEach(() => {
    workspaceMock.workspaceFolders = undefined;
    fs.rmSync(wsDir, { recursive: true, force: true });
  });

  it("creates the first free Untitled note and opens it", async () => {
    fs.writeFileSync(path.join(wsDir, "Untitled.md"), "keep");
    fs.writeFileSync(path.join(wsDir, "Untitled 2.md"), "keep 2");
    registerFlowHome(makeContext());
    await commandHandler("flow.home.newNote")();
    expect(fs.readFileSync(path.join(wsDir, "Untitled 3.md"), "utf8")).toBe(
      "# Untitled 3\n",
    );
    expect(fs.readFileSync(path.join(wsDir, "Untitled.md"), "utf8")).toBe(
      "keep",
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.open",
      expect.objectContaining({ fsPath: path.join(wsDir, "Untitled 3.md") }),
    );
  });

  it("creates a note from the picked template and warns when none exist", async () => {
    fs.mkdirSync(path.join(wsDir, "templates"));
    fs.writeFileSync(
      path.join(wsDir, "templates", "brief.md"),
      "# {{title}}\nBody {{title}}\n",
    );
    (homeSources.readTemplateNotes as jest.Mock).mockReturnValueOnce([
      { path: "templates/brief.md", title: "Brief" },
    ]);
    win.showQuickPick.mockResolvedValueOnce({
      label: "Brief",
      description: "templates/brief.md",
      templatePath: "templates/brief.md",
    });
    registerFlowHome(makeContext());
    await commandHandler("flow.home.newFromTemplate")();
    expect(fs.readFileSync(path.join(wsDir, "Untitled.md"), "utf8")).toBe(
      "# Untitled\nBody Untitled\n",
    );
    (homeSources.readTemplateNotes as jest.Mock).mockReturnValueOnce([]);
    await commandHandler("flow.home.newFromTemplate")();
    expect(showWarningWithActions).toHaveBeenCalledWith(
      expect.stringContaining("No templates found"),
    );
  });

  it("warns instead of creating a note without an open folder or on write errors", async () => {
    workspaceMock.workspaceFolders = undefined;
    registerFlowHome(makeContext());
    await commandHandler("flow.home.newNote")();
    expect(showWarningWithActions).toHaveBeenCalledWith(
      "Open a folder before creating a note.",
    );
    workspaceMock.workspaceFolders = [{ uri: vscode.Uri.file(wsDir) }];
    const blocked = path.join(wsDir, "not-a-dir");
    fs.writeFileSync(blocked, "x");
    (homeSources.readActiveNote as jest.Mock).mockReturnValueOnce({
      kind: "note",
      folder: { uri: vscode.Uri.file(blocked) },
    });
    await commandHandler("flow.home.newNote")();
    expect(showError).toHaveBeenCalled();
  });
});
