import { spawnSync } from "child_process";
import {
  compareVersions,
  parseVersion,
  probeTool,
} from "../../services/toolProbe";

jest.mock("child_process", () => ({ spawnSync: jest.fn() }));
const mockSpawnSync = spawnSync as jest.Mock;

describe("parseVersion / compareVersions", () => {
  it("extracts the first version from tool output", () => {
    expect(parseVersion("uv 0.5.9 (0652800cb 2024-12-13)")).toBe("0.5.9");
    expect(parseVersion("git version 2.43.0")).toBe("2.43.0");
    expect(parseVersion("no digits")).toBeUndefined();
  });

  it("compares numerically, not lexically", () => {
    expect(compareVersions("0.5.9", "0.8.0")).toBeLessThan(0);
    expect(compareVersions("0.13.0", "0.8.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0", "1.0.0")).toBe(0);
  });
});

describe("probeTool", () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(
    process,
    "platform",
  )!;
  beforeAll(() =>
    Object.defineProperty(process, "platform", { value: "darwin" }),
  );
  afterAll(() => Object.defineProperty(process, "platform", originalPlatform));
  beforeEach(() => mockSpawnSync.mockReset());

  it("reports version and resolved path when the tool runs", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "which"
        ? { status: 0, stdout: "/usr/local/bin/uv\n" }
        : { status: 0, stdout: "uv 0.13.0\n", stderr: "" },
    );

    expect(probeTool("uv")).toEqual({
      found: true,
      version: "0.13.0",
      resolvedPath: "/usr/local/bin/uv",
      output: "uv 0.13.0",
    });
  });

  it("is not found on launch error or non-zero exit", () => {
    mockSpawnSync.mockReturnValue({ error: new Error("ENOENT") });
    expect(probeTool("nope")).toMatchObject({ found: false, output: "ENOENT" });

    mockSpawnSync.mockReturnValue({ status: 2, stdout: "", stderr: "boom\n" });
    expect(probeTool("bad")).toMatchObject({ found: false, output: "boom" });
  });
});

describe("probeTool on win32", () => {
  const original = Object.getOwnPropertyDescriptor(process, "platform")!;
  beforeEach(() => {
    mockSpawnSync.mockReset();
    Object.defineProperty(process, "platform", { value: "win32" });
  });
  afterEach(() => Object.defineProperty(process, "platform", original));

  const NPM = "C:\\Users\\me\\AppData\\Roaming\\npm";

  it("runs an npm .cmd shim through cmd.exe with quoted arguments and no console window", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "where"
        ? { status: 0, stdout: `${NPM}\\mmdc\r\n${NPM}\\mmdc.cmd\r\n` }
        : { status: 0, stdout: "11.4.2\r\n", stderr: "" },
    );

    const result = probeTool("mmdc");

    expect(result).toMatchObject({
      found: true,
      version: "11.4.2",
      resolvedPath: `${NPM}\\mmdc.cmd`,
    });
    const run = mockSpawnSync.mock.calls.find((c) => c[0] !== "where")!;
    expect(String(run[0])).toMatch(/cmd(\.exe)?$/i);
    expect(run[1]).toEqual([
      "/d",
      "/s",
      "/c",
      `""${NPM}\\mmdc.cmd" "--version""`,
    ]);
    expect(run[2]).toMatchObject({
      windowsHide: true,
      windowsVerbatimArguments: true,
    });
  });

  it("spawns a real .exe directly and hides the window", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "where"
        ? { status: 0, stdout: "C:\\Program Files\\Git\\cmd\\git.exe\r\n" }
        : { status: 0, stdout: "git version 2.43.0\r\n", stderr: "" },
    );

    expect(probeTool("git")).toMatchObject({ found: true, version: "2.43.0" });
    const run = mockSpawnSync.mock.calls.find((c) => c[0] !== "where")!;
    expect(run[0]).toBe("C:\\Program Files\\Git\\cmd\\git.exe");
    expect(run[2]).toMatchObject({ windowsHide: true });
  });

  it("treats the Microsoft Store python stub as missing and never launches it", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "where"
        ? {
            status: 0,
            stdout:
              "C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe\r\n",
          }
        : { status: 0, stdout: "Python 3.13.0", stderr: "" },
    );

    const result = probeTool("python");

    expect(result.found).toBe(false);
    expect(result.output).toMatch(/Microsoft Store stub/);
    expect(mockSpawnSync.mock.calls.every((c) => c[0] === "where")).toBe(true);
  });

  it("skips a Store stub that precedes a real install on PATH", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "where"
        ? {
            status: 0,
            stdout:
              "C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe\r\nC:\\Python313\\python.exe\r\n",
          }
        : { status: 0, stdout: "Python 3.13.0", stderr: "" },
    );

    expect(probeTool("python")).toMatchObject({
      found: true,
      resolvedPath: "C:\\Python313\\python.exe",
    });
  });

  it("rejects an absolute WindowsApps path", () => {
    expect(
      probeTool(
        "C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe",
      ).found,
    ).toBe(false);
  });

  it("refuses to build a cmd.exe line from a path containing a percent sign", () => {
    mockSpawnSync.mockImplementation((cmd: string) =>
      cmd === "where"
        ? { status: 0, stdout: "C:\\%TEMP%\\tool.cmd\r\n" }
        : { status: 0, stdout: "1.0.0", stderr: "" },
    );

    const result = probeTool("tool");

    expect(result.found).toBe(false);
    expect(result.output).toMatch(/unsafe characters/);
    expect(mockSpawnSync.mock.calls.every((c) => c[0] === "where")).toBe(true);
  });

  it("is not found when the tool is not on PATH", () => {
    mockSpawnSync.mockReturnValue({ status: 1, stdout: "" });
    expect(probeTool("nope")).toMatchObject({
      found: false,
      output: "nope not found on PATH",
    });
  });
});
