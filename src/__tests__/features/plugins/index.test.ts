import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { getFlowHomeDir } from "../../../core/graph/storagePaths";
import { getOutputChannel } from "../../../core/logger";
import {
  activatePlugins,
  checkMarkitdownPlugin,
  getExternalPluginsDir,
  isInstallingPlugins,
  onPluginsChanged,
  rediscoverPlugins,
} from "../../../features/plugins/index";
import * as installer from "../../../features/plugins/installer";
import { __resetDoctorChecksForTest } from "../../../services/doctorChecks";
import * as registry from "../../../features/plugins/registry";
import * as pythonEnv from "../../../features/plugins/pythonEnv";

// fs exports are non-configurable, so jest.spyOn can't replace mkdirSync;
// the Open plugins folder command must not create a real folder in the home.
jest.mock("fs", () => ({
  ...jest.requireActual("fs"),
  mkdirSync: jest.fn(),
}));

jest.mock("../../../features/plugins/registry", () => ({
  discoverPlugins: jest.fn(() => ({
    plugins: [],
    diagnostics: [{ dir: "/some/bad/plugin", reason: "missing manifest" }],
  })),
  computeContextMenuExtensions: jest.fn(() => []),
}));

jest.mock("../../../features/plugins/installer", () => ({
  installAllPlugins: jest.fn(async () => []),
  pruneOrphanedEnvironments: jest.fn(),
}));

jest.mock("../../../features/plugins/pythonEnv", () => ({
  readPluginInstallState: jest.fn(),
}));

function makeContext(): vscode.ExtensionContext {
  return {
    subscriptions: { push: jest.fn() },
    extensionPath: "/ext",
  } as unknown as vscode.ExtensionContext;
}

describe("activatePlugins — discovery diagnostics logging", () => {
  it("logs plugin discovery diagnostics through the shared logger", () => {
    activatePlugins(makeContext());
    const channel = getOutputChannel();
    expect(channel.appendLine).toHaveBeenCalledWith(
      expect.stringContaining("Skipped /some/bad/plugin: missing manifest"),
    );
  });
});

describe("checkMarkitdownPlugin", () => {
  afterEach(() => jest.restoreAllMocks());

  it("passes when the markitdown plugin is discovered and installed", async () => {
    jest.spyOn(registry, "discoverPlugins").mockReturnValue({
      plugins: [
        {
          manifest: { id: "markitdown", name: "markitdown" } as any,
          source: "bundled",
          manifestDir: "/ext/dist/plugins/markitdown",
          projectDir: "/.flow/plugins-runtime/markitdown",
        },
      ],
      diagnostics: [],
    });
    jest
      .spyOn(pythonEnv, "readPluginInstallState")
      .mockReturnValue({ requirementsHash: "x", pythonVersion: "3.12" } as any);

    const result = await checkMarkitdownPlugin("/ext");

    expect(result.status).toBe("pass");
  });

  it("warns when the markitdown plugin isn't installed yet", async () => {
    jest.spyOn(registry, "discoverPlugins").mockReturnValue({
      plugins: [
        {
          manifest: { id: "markitdown", name: "markitdown" } as any,
          source: "bundled",
          manifestDir: "/ext/dist/plugins/markitdown",
          projectDir: "/.flow/plugins-runtime/markitdown",
        },
      ],
      diagnostics: [],
    });
    jest.spyOn(pythonEnv, "readPluginInstallState").mockReturnValue(undefined);

    const result = await checkMarkitdownPlugin("/ext");

    expect(result.status).toBe("warn");
    expect(result.fixHint).toBeDefined();
  });

  it("fails when the markitdown plugin isn't discovered at all", async () => {
    jest
      .spyOn(registry, "discoverPlugins")
      .mockReturnValue({ plugins: [], diagnostics: [] });

    const result = await checkMarkitdownPlugin("/ext");

    expect(result.status).toBe("fail");
  });
});

function commandHandler(id: string): (...args: unknown[]) => unknown {
  const calls = (vscode.commands.registerCommand as jest.Mock).mock.calls;
  const call = [...calls].reverse().find(([name]) => name === id);
  expect(call).toBeDefined();
  return call![1];
}

const plugin = {
  manifest: { id: "hello", displayName: "Hello", runtime: "node" },
  source: "external",
  manifestDir: "/home/plugins/hello",
  projectDir: "/home/plugins/hello",
} as unknown as registry.ExternalPlugin;

describe("rediscoverPlugins", () => {
  beforeEach(() => __resetDoctorChecksForTest());
  afterEach(() => jest.clearAllMocks());

  it("re-scans the plugin folders and tells listeners", () => {
    activatePlugins(makeContext());
    const discover = registry.discoverPlugins as jest.Mock;
    const before = discover.mock.calls.length;
    const listener = jest.fn();
    const sub = onPluginsChanged(listener);

    rediscoverPlugins();
    sub.dispose();
    rediscoverPlugins();

    expect(discover.mock.calls.length).toBe(before + 2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("lets Install all plugins see a plugin added after startup", async () => {
    const discover = registry.discoverPlugins as jest.Mock;
    discover.mockReturnValueOnce({ plugins: [], diagnostics: [] });
    activatePlugins(makeContext());
    discover.mockReturnValueOnce({ plugins: [plugin], diagnostics: [] });
    rediscoverPlugins();

    await commandHandler("flow.plugins.installAllPlugins")();

    expect(installer.installAllPlugins).toHaveBeenCalledWith(
      [plugin],
      expect.any(Function),
      expect.any(Function),
    );
  });
});

describe("flow.plugins.installAllPlugins", () => {
  beforeEach(() => __resetDoctorChecksForTest());
  afterEach(() => jest.clearAllMocks());

  it("reports progress on the Plugins view and flags the install while it runs", async () => {
    const discover = registry.discoverPlugins as jest.Mock;
    discover.mockReturnValueOnce({ plugins: [plugin], diagnostics: [] });
    activatePlugins(makeContext());
    const states: boolean[] = [];
    const sub = onPluginsChanged(() => states.push(isInstallingPlugins()));

    await commandHandler("flow.plugins.installAllPlugins")();
    sub.dispose();

    expect(vscode.window.withProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        location: { viewId: "flow.view.home" },
      }),
      expect.any(Function),
    );
    expect(states).toEqual([true, false]);
    expect(isInstallingPlugins()).toBe(false);
  });
});

describe("Open plugins folder", () => {
  beforeEach(() => __resetDoctorChecksForTest());
  afterEach(() => jest.clearAllMocks());

  it("creates the external plugins folder and reveals it in the file manager", async () => {
    const mkdir = fs.mkdirSync as jest.Mock;
    activatePlugins(makeContext());

    await commandHandler("flow.plugins.openFolder")();

    const dir = getExternalPluginsDir();
    expect(mkdir).toHaveBeenCalledWith(dir, { recursive: true });
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "revealFileInOS",
      expect.objectContaining({ fsPath: dir }),
    );
  });
});

describe("getExternalPluginsDir", () => {
  it("is <flow home>/plugins, out of OneDrive-synced ~/Documents (spec 165)", () => {
    expect(getExternalPluginsDir()).toBe(
      path.join(getFlowHomeDir(), "plugins"),
    );
  });
});
