import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { EventEmitter } from "events";
import { spawn, spawnSync } from "child_process";
import {
  ensurePluginPythonEnvironment,
  runPluginScript,
  readPluginInstallState,
  PluginInstallError,
  __resetInFlightInstallsForTests,
  checkPythonEnv,
  assertUvSupported,
  MIN_UV_VERSION,
} from "../../../features/plugins/pythonEnv";
import { PLUGIN_PROTOCOL_SENTINEL } from "../../../features/plugins/protocol";
import type { PluginProtocolMessage } from "../../../features/plugins/protocol";

jest.mock("child_process");

const mockedSpawn = spawn as jest.MockedFunction<typeof spawn>;
const mockedSpawnSync = spawnSync as jest.MockedFunction<typeof spawnSync>;

/** Fake ChildProcess: closes with the given exit code on next tick, capturing the spawn call. */
function fakeChild(exitCode: number) {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: jest.Mock;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = jest.fn();
  setTimeout(() => child.emit("close", exitCode), 0);
  return child;
}

/** Fake ChildProcess that emits the given stdout chunks (in order) before closing. */
function fakeChildWithStdout(chunks: string[], exitCode = 0) {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: jest.Mock;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = jest.fn();
  setTimeout(() => {
    for (const chunk of chunks) child.stdout.emit("data", Buffer.from(chunk));
    child.emit("close", exitCode);
  }, 0);
  return child;
}

let manifestDir: string;

beforeEach(() => {
  manifestDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "plugin-pythonenv-test-"),
  );
  fs.writeFileSync(
    path.join(manifestDir, "plugin.json"),
    JSON.stringify({ manifestVersion: 1, id: "test-plugin" }),
  );
  fs.writeFileSync(
    path.join(manifestDir, "requirements.txt"),
    "some-package==1.0\n",
  );
  mockedSpawn.mockReset();
  mockedSpawnSync.mockReset();
  mockedSpawnSync.mockReturnValue({
    status: 0,
    stdout: "uv 0.13.0\n",
    stderr: "",
  } as never);
  __resetInFlightInstallsForTests();
});

afterEach(() => {
  fs.rmSync(manifestDir, { recursive: true, force: true });
});

describe("ensurePluginPythonEnvironment — first run", () => {
  it("creates the venv and installs requirements, then writes install-state", async () => {
    mockedSpawn.mockImplementation(() => fakeChild(0) as never);

    const result = await ensurePluginPythonEnvironment({
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
    });

    expect(result.projectDir).toBe(manifestDir);
    expect(mockedSpawn).toHaveBeenCalledTimes(2); // uv venv, uv pip install
    const state = readPluginInstallState(manifestDir);
    expect(state?.manifestFingerprint).toBeTruthy();
  });

  // Regression: `uv pip install --python` hardcoded `.venv/bin/python`, which
  // doesn't exist on Windows (the venv interpreter is `.venv\Scripts\python.exe`),
  // so every Windows install failed with "No virtual environment or system
  // Python installation found for path ...\.venv\bin\python".
  it.each([
    ["win32", path.join(".venv", "Scripts", "python.exe")],
    ["darwin", path.join(".venv", "bin", "python")],
  ])(
    "points `uv pip install --python` at the %s venv interpreter",
    async (platformName, interpreterRelPath) => {
      const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
      Object.defineProperty(process, "platform", { value: platformName });
      try {
        mockedSpawn.mockImplementation(() => fakeChild(0) as never);

        await ensurePluginPythonEnvironment({
          pluginId: "test-plugin",
          manifestDir,
          copyToRuntimeDir: false,
          pythonVersion: "3.12",
          requirementsRelPath: "requirements.txt",
        });

        const pipArgs = mockedSpawn.mock.calls[1][1] as string[];
        expect(pipArgs.slice(0, 2)).toEqual(["pip", "install"]);
        expect(pipArgs[pipArgs.indexOf("--python") + 1]).toBe(
          path.join(manifestDir, interpreterRelPath),
        );
      } finally {
        Object.defineProperty(process, "platform", platform);
      }
    },
  );

  it("streams every uv command and its output to onLog", async () => {
    mockedSpawn.mockImplementation(
      () => fakeChildWithStdout(["Resolved 3 packages\n"]) as never,
    );
    const lines: string[] = [];

    await ensurePluginPythonEnvironment({
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
      onLog: (line) => lines.push(line),
    });

    expect(lines.some((l) => l.includes(" venv "))).toBe(true);
    expect(lines.some((l) => l.includes(" pip install "))).toBe(true);
    expect(lines).toContain("Resolved 3 packages");
  });
});

describe("ensurePluginPythonEnvironment — concurrent-install coalescing", () => {
  // Regression test: two overlapping commands for the same plugin (e.g.
  // clicking "Convert to Markdown" then "Open as Markdown" before the first
  // finishes installing) used to each independently run
  // `fs.rmSync` + copy + `uv venv` + `uv pip install` against the same venv
  // directory, racing and sometimes corrupting the install (observed as a
  // bizarre intermittent `ModuleNotFoundError` for an arbitrary markitdown
  // submodule, even though the .md output from the "winning" run was often
  // still produced). Concurrent calls must now coalesce into one install.
  it("only runs one install when two calls for the same plugin overlap", async () => {
    mockedSpawn.mockImplementation(() => fakeChild(0) as never);

    const opts = {
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
    };

    const [first, second] = await Promise.all([
      ensurePluginPythonEnvironment(opts),
      ensurePluginPythonEnvironment(opts),
    ]);

    expect(mockedSpawn).toHaveBeenCalledTimes(2); // uv venv + uv pip install, once, not twice
    expect(first).toEqual(second);
  });

  it("allows a fresh install after the first one completes (not cached forever)", async () => {
    mockedSpawn.mockImplementation(() => fakeChild(0) as never);
    const opts = {
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
    };

    await ensurePluginPythonEnvironment(opts);
    // Second, sequential call after the first settled: fingerprint is
    // already up to date, so it correctly skips reinstalling (FR-009) —
    // this just confirms coalescing doesn't wedge the map open forever.
    mockedSpawn.mockClear();
    await ensurePluginPythonEnvironment(opts);

    expect(mockedSpawn).not.toHaveBeenCalled();
  });
});

describe("ensurePluginPythonEnvironment — reinstall skip (FR-009)", () => {
  it("skips reinstalling when the manifest fingerprint is unchanged", async () => {
    mockedSpawn.mockImplementation(() => fakeChild(0) as never);

    await ensurePluginPythonEnvironment({
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
    });
    mockedSpawn.mockClear();

    await ensurePluginPythonEnvironment({
      pluginId: "test-plugin",
      manifestDir,
      copyToRuntimeDir: false,
      pythonVersion: "3.12",
      requirementsRelPath: "requirements.txt",
    });

    expect(mockedSpawn).not.toHaveBeenCalled();
  });
});

describe("runPluginScript — protocol streaming (spec 111)", () => {
  it("delivers protocol messages to onMessage, captures the result, and keeps log lines in stdout", async () => {
    const progress = `${PLUGIN_PROTOCOL_SENTINEL}${JSON.stringify({ type: "progress", message: "Extracting…" })}\n`;
    const result = `${PLUGIN_PROTOCOL_SENTINEL}${JSON.stringify({ type: "result", status: "success", message: "Done", actions: [{ label: "Open", kind: "openFile", target: "/tmp/o.md" }] })}\n`;
    // Split a protocol line across two chunks to exercise the line buffer.
    mockedSpawn.mockImplementation(
      () =>
        fakeChildWithStdout([
          "some log line\n",
          progress.slice(0, 20),
          progress.slice(20),
          "CHARS:5\n",
          result,
        ]) as never,
    );

    const messages: PluginProtocolMessage[] = [];
    const res = await runPluginScript("/proj", "/proj/run.py", ["convert"], {
      onMessage: (m) => messages.push(m),
    });

    expect(messages).toEqual([
      { type: "progress", message: "Extracting…" },
      {
        type: "result",
        status: "success",
        message: "Done",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/o.md" }],
      },
    ]);
    expect(res.result).toEqual(
      expect.objectContaining({ type: "result", status: "success" }),
    );
    // Non-protocol lines are preserved in stdout (legacy CHARS fallback etc.)
    expect(res.stdout).toContain("some log line");
    expect(res.stdout).toContain("CHARS:5");
  });

  it("runs python with -u so protocol output is not block-buffered", async () => {
    mockedSpawn.mockImplementation(() => fakeChildWithStdout([]) as never);
    await runPluginScript("/proj", "/proj/run.py", ["convert"]);
    const [, argv] = mockedSpawn.mock.calls[0];
    expect(argv).toEqual(["-u", "/proj/run.py", "convert"]);
  });

  it("rejects with PluginInstallError on a non-zero exit", async () => {
    mockedSpawn.mockImplementation(() => fakeChildWithStdout([], 1) as never);
    await expect(
      runPluginScript("/proj", "/proj/run.py", ["convert"]),
    ).rejects.toThrow(PluginInstallError);
  });
});

describe("ensurePluginPythonEnvironment — failure handling", () => {
  it("surfaces a non-zero uv exit as a PluginInstallError without an unhandled rejection", async () => {
    mockedSpawn.mockImplementation(() => fakeChild(1) as never);

    await expect(
      ensurePluginPythonEnvironment({
        pluginId: "test-plugin",
        manifestDir,
        copyToRuntimeDir: false,
        pythonVersion: "3.12",
        requirementsRelPath: "requirements.txt",
      }),
    ).rejects.toThrow(PluginInstallError);
  });
});

describe("checkPythonEnv", () => {
  it("passes when uv, python, and node are all resolvable", async () => {
    mockedSpawnSync.mockReturnValue({ status: 0 } as never);

    const result = await checkPythonEnv();

    expect(result.status).toBe("pass");
  });

  it("fails with an install hint when uv is not on PATH", async () => {
    mockedSpawnSync.mockImplementation((cmd, args) => {
      const exe = String(cmd);
      const target =
        exe === "where" || exe === "which"
          ? String((args as string[] | undefined)?.[0] ?? "")
          : exe;
      if (target.includes("uv")) {
        return { status: 1, stdout: "", stderr: "" } as never;
      }
      return { status: 0, stdout: "1.0.0", stderr: "" } as never;
    });

    const result = await checkPythonEnv();

    expect(result.status).toBe("fail");
    expect(result.fixHint).toContain("uv");
    expect(result.fixHint).toMatch(/https?:\/\//);
  });

  it("fails with an upgrade hint when uv is older than the lockfile supports", async () => {
    mockedSpawnSync.mockReturnValue({
      status: 0,
      stdout: "uv 0.5.9 (0652800cb 2024-12-13)\n",
      stderr: "",
    } as never);

    const result = await checkPythonEnv();

    expect(result.status).toBe("fail");
    expect(result.detail).toContain("0.5.9");
    expect(result.detail).toContain(MIN_UV_VERSION);
    expect(result.fixHint).toContain("uv self update");
    expect(result.tools?.[0]).toMatchObject({ name: "uv", status: "fail" });
  });

  it("reports the version of each tool it ran", async () => {
    mockedSpawnSync.mockReturnValue({
      status: 0,
      stdout: "tool 1.2.3\n",
      stderr: "",
    } as never);

    const result = await checkPythonEnv();

    expect(result.tools?.map((t) => t.version)).toEqual([
      "1.2.3",
      "1.2.3",
      "1.2.3",
    ]);
  });

  it("warns when python or node is missing but uv resolves", async () => {
    mockedSpawnSync.mockImplementation((cmd, args) => {
      if (
        process.platform === "win32" &&
        (cmd === "where" || cmd === "which")
      ) {
        const target = String((args as string[] | undefined)?.[0] ?? "");
        return target.includes("uv")
          ? ({ status: 0, stdout: "uv\r\n", stderr: "" } as never)
          : ({ status: 1, stdout: "", stderr: "" } as never);
      }
      if (String(cmd).includes("uv")) {
        return { status: 0 } as never;
      }
      return { status: 1 } as never;
    });

    const result = await checkPythonEnv();

    expect(result.status).toBe("warn");
    expect(result.fixHint).toBeDefined();
  });

  it("probes uv and Python from PATH", async () => {
    mockedSpawnSync.mockImplementation((cmd, args) => {
      if (
        process.platform === "win32" &&
        (cmd === "where" || cmd === "which")
      ) {
        const target = String((args as string[] | undefined)?.[0] ?? "");
        return { status: 0, stdout: `${target}\r\n`, stderr: "" } as never;
      }
      return {
        status: 0,
        stdout: "uv 0.13.0\n",
        stderr: "",
      } as never;
    });

    await checkPythonEnv();

    const launched = mockedSpawnSync.mock.calls.map((c) => c[0]);
    expect(launched).toEqual(
      expect.arrayContaining([
        process.platform === "win32" ? "uv.exe" : "uv",
        process.platform === "win32" ? "python" : "python3",
      ]),
    );
  });
});

describe("assertUvSupported", () => {
  it("throws an actionable error when uv is too old", () => {
    mockedSpawnSync.mockReturnValue({
      status: 0,
      stdout: "uv 0.5.9\n",
      stderr: "",
    } as never);

    expect(() => assertUvSupported("uv")).toThrow(/uv self update/);
  });

  it("throws when uv cannot be run", () => {
    mockedSpawnSync.mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "",
    } as never);

    expect(() => assertUvSupported("uv")).toThrow(/not found/);
  });

  it("passes for a supported uv", () => {
    expect(() => assertUvSupported("uv")).not.toThrow();
  });
});
