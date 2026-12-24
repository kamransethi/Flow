import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  installAllPlugins,
  pruneOrphanedEnvironments,
} from "../../../features/plugins/installer";
import type { ExternalPlugin } from "../../../features/plugins/registry";
import * as pythonEnv from "../../../features/plugins/pythonEnv";
import { getFlowHomeDir } from "../../../core/graph/storagePaths";

jest.mock("../../../features/plugins/pythonEnv", () => ({
  ...jest.requireActual("../../../features/plugins/pythonEnv"),
  ensurePluginPythonEnvironment: jest.fn(),
}));

// os.homedir is non-configurable, so jest.spyOn(os, "homedir") can't redefine
// it; replacing the whole module (which jest-environment-jsdom's sandboxed
// process.env also can't reach, unlike a plain process.env.HOME override)
// works because pythonEnv.ts's own `import * as os from "os"` resolves
// through the same mocked module registry.
jest.mock("os", () => ({
  ...jest.requireActual("os"),
  homedir: jest.fn(),
}));

const mockedEnsureEnv = pythonEnv.ensurePluginPythonEnvironment as jest.Mock;
const mockedHomedir = os.homedir as jest.Mock;

function plugin(
  id: string,
  runtime: "python" | "node" = "python",
): ExternalPlugin {
  return {
    source: "bundled",
    manifestDir: `/plugins/${id}`,
    projectDir: `/runtime/${id}`,
    manifest: {
      manifestVersion: 1,
      id,
      displayName: id,
      runtime,
      ...(runtime === "python"
        ? { pythonVersion: "3.12", requirements: "requirements.txt" }
        : {}),
      entry: runtime === "python" ? "run.py" : "index.js",
      commands: [{ id: "run", title: "Run" }],
    },
  } as ExternalPlugin;
}

beforeEach(() => {
  mockedEnsureEnv.mockReset();
});

describe("installAllPlugins — per-plugin failure isolation (FR-010)", () => {
  it("attempts every plugin even when one fails, and reports a per-plugin summary", async () => {
    mockedEnsureEnv
      .mockResolvedValueOnce({ uvPath: "uv", projectDir: "/runtime/a" }) // a succeeds
      .mockRejectedValueOnce(new Error("network error")) // b fails
      .mockResolvedValueOnce({ uvPath: "uv", projectDir: "/runtime/c" }); // c succeeds

    const summaries = await installAllPlugins([
      plugin("a"),
      plugin("b"),
      plugin("c"),
    ]);

    expect(mockedEnsureEnv).toHaveBeenCalledTimes(3);
    expect(summaries).toEqual([
      { id: "a", displayName: "a", success: true },
      { id: "b", displayName: "b", success: false, error: "network error" },
      { id: "c", displayName: "c", success: true },
    ]);
  });

  it("treats node-runtime plugins as a no-op success (no separate dependency step)", async () => {
    const summaries = await installAllPlugins([plugin("hello", "node")]);
    expect(mockedEnsureEnv).not.toHaveBeenCalled();
    expect(summaries).toEqual([
      { id: "hello", displayName: "hello", success: true },
    ]);
  });
});

describe("pruneOrphanedEnvironments (FR-017)", () => {
  let runtimeDir: string;
  const savedEnv = { ...process.env };

  beforeEach(() => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plugins-runtime-test-"));
    mockedHomedir.mockReturnValue(tmp);
    // The Flow home follows these on Windows and Linux; keep it inside tmp.
    process.env.LOCALAPPDATA = path.join(tmp, "AppData", "Local");
    process.env.XDG_DATA_HOME = path.join(tmp, ".local", "share");
    runtimeDir = path.join(getFlowHomeDir(), "plugins-runtime");
    expect(runtimeDir.startsWith(tmp)).toBe(true);
    fs.mkdirSync(path.join(runtimeDir, "current-plugin"), { recursive: true });
    fs.mkdirSync(path.join(runtimeDir, "orphaned-plugin"), { recursive: true });
  });

  afterEach(() => {
    process.env.LOCALAPPDATA = savedEnv.LOCALAPPDATA;
    process.env.XDG_DATA_HOME = savedEnv.XDG_DATA_HOME;
    if (savedEnv.LOCALAPPDATA === undefined) delete process.env.LOCALAPPDATA;
    if (savedEnv.XDG_DATA_HOME === undefined) delete process.env.XDG_DATA_HOME;
  });

  it("removes a directory with no matching discovered plugin id, and leaves current ones alone", () => {
    const pruned = pruneOrphanedEnvironments([plugin("current-plugin")]);

    expect(pruned).toEqual(["orphaned-plugin"]);
    expect(fs.existsSync(path.join(runtimeDir, "orphaned-plugin"))).toBe(false);
    expect(fs.existsSync(path.join(runtimeDir, "current-plugin"))).toBe(true);
  });

  it("returns an empty array without throwing when the runtime dir doesn't exist", () => {
    fs.rmSync(runtimeDir, { recursive: true, force: true });
    expect(pruneOrphanedEnvironments([plugin("anything")])).toEqual([]);
  });
});
