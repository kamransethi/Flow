import * as vscode from "vscode";
import { execFileSync } from "child_process";
import {
  UpdateChecker,
  resolveGhPath,
  checkGhCli,
} from "../../services/updateChecker";

jest.mock("child_process", () => ({ execFileSync: jest.fn() }));
jest.mock("fs", () => ({
  ...jest.requireActual("fs"),
  existsSync: jest.fn(() => false),
}));

jest.mock("../../services/toolProbe");
import { probeTool } from "../../services/toolProbe";
const mockProbe = probeTool as jest.MockedFunction<typeof probeTool>;
const mockExec = execFileSync as jest.MockedFunction<typeof execFileSync>;

function makeContext(version = "3.1.76") {
  return {
    extension: { packageJSON: { version } },
    globalState: {
      get: jest.fn((_key: string, def: unknown) => def),
      update: jest.fn().mockResolvedValue(undefined),
    },
    subscriptions: [],
  } as unknown as vscode.ExtensionContext;
}

function makeConfig(overrides: Record<string, unknown> = {}) {
  return {
    get: jest.fn((key: string, def: unknown) => overrides[key] ?? def),
  };
}

beforeEach(() => jest.clearAllMocks());

describe("resolveGhPath", () => {
  it("returns 'gh' when no known paths exist", () => {
    expect(resolveGhPath()).toBe("gh");
  });

  it("finds the GitHub CLI in its Windows install folder", () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    const programFiles = process.env["ProgramFiles"];
    Object.defineProperty(process, "platform", { value: "win32" });
    process.env["ProgramFiles"] = "C:\\Program Files";
    const fs = jest.requireMock("fs") as { existsSync: jest.Mock };
    fs.existsSync.mockImplementation((p: string) => /GitHub CLI/.test(p));
    try {
      expect(resolveGhPath()).toMatch(/GitHub CLI.gh\.exe$/);
    } finally {
      Object.defineProperty(process, "platform", platform);
      if (programFiles === undefined) delete process.env["ProgramFiles"];
      else process.env["ProgramFiles"] = programFiles;
      fs.existsSync.mockImplementation(() => false);
    }
  });
});

describe("checkFrequency mapping", () => {
  it("daily frequency gates after 86400 seconds", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
      makeConfig({
        "autoUpdate.enabled": true,
        "autoUpdate.checkFrequency": "daily",
      }),
    );
    const ctx = makeContext();
    // Simulate last check 1 hour ago — within daily gate
    (ctx.globalState.get as jest.Mock).mockImplementation(
      (key: string, def: unknown) =>
        key === "flow.update.lastCheckTime" ? Date.now() - 3_600_000 : def,
    );
    const checker = new UpdateChecker(ctx);
    const result = await checker.check(/* silent= */ true);
    expect(result).toBe(false); // rate-gated
    expect(mockExec).not.toHaveBeenCalled();
  });

  it("weekly frequency gates after 604800 seconds", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
      makeConfig({
        "autoUpdate.enabled": true,
        "autoUpdate.checkFrequency": "weekly",
      }),
    );
    const ctx = makeContext();
    // Simulate last check 2 days ago — within weekly gate
    (ctx.globalState.get as jest.Mock).mockImplementation(
      (key: string, def: unknown) =>
        key === "flow.update.lastCheckTime" ? Date.now() - 172_800_000 : def,
    );
    const checker = new UpdateChecker(ctx);
    const result = await checker.check(/* silent= */ true);
    expect(result).toBe(false); // rate-gated
    expect(mockExec).not.toHaveBeenCalled();
  });
});

describe("releaseNotes", () => {
  beforeEach(() => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
      makeConfig({
        "autoUpdate.enabled": true,
        "autoUpdate.checkFrequency": "daily",
      }),
    );
  });

  it("populates releaseNotes from gh body field", async () => {
    const ctx = makeContext("3.1.76");
    mockExec.mockReturnValue(
      JSON.stringify({
        tagName: "v3.1.77",
        isDraft: false,
        isPrerelease: false,
        body: "## What's new\n- Fix foo",
        assets: [{ name: "flow-3.1.77.vsix" }],
      }),
    );
    const checker = new UpdateChecker(ctx);
    const states: unknown[] = [];
    checker.onStateChange((s) => states.push(s));
    await checker.check(true);
    const available = states.find((s: any) => s.state === "available") as any;
    expect(available).toBeDefined();
    expect(available.releaseNotes).toBe("## What's new\n- Fix foo");
    expect(mockExec).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--repo", "github.com/kamransethi/Flow"]),
      expect.anything(),
    );
  });

  it("sets releaseNotes to undefined when body is null", async () => {
    const ctx = makeContext("3.1.76");
    mockExec.mockReturnValue(
      JSON.stringify({
        tagName: "v3.1.77",
        isDraft: false,
        isPrerelease: false,
        body: null,
        assets: [{ name: "flow-3.1.77.vsix" }],
      }),
    );
    const checker = new UpdateChecker(ctx);
    const states: unknown[] = [];
    checker.onStateChange((s) => states.push(s));
    await checker.check(true);
    const available = states.find((s: any) => s.state === "available") as any;
    expect(available?.releaseNotes).toBeUndefined();
  });
});

describe("checkGhCli", () => {
  beforeEach(() => mockProbe.mockReset());

  it("passes and reports the gh version when gh --version succeeds", async () => {
    mockProbe.mockReturnValue({
      found: true,
      version: "2.40.0",
      resolvedPath: "/opt/homebrew/bin/gh",
      output: "gh version 2.40.0",
    });

    const result = await checkGhCli();

    expect(result.status).toBe("pass");
    expect(result.tools?.[0]).toMatchObject({
      name: "gh",
      version: "2.40.0",
      path: "/opt/homebrew/bin/gh",
    });
  });

  it("warns with a fix hint when gh is not resolvable", async () => {
    mockProbe.mockReturnValue({ found: false, output: "spawn gh ENOENT" });

    const result = await checkGhCli();

    expect(result.status).toBe("warn");
    expect(result.fixHint).toContain("gh");
  });
});

describe("auto-update feature flag", () => {
  it("blocks manual checks when the flag is off and makes no network call", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
      makeConfig({ "autoUpdate.enabled": false }),
    );
    const checker = new UpdateChecker(makeContext("3.1.76"));
    const states: unknown[] = [];
    checker.onStateChange((s) => states.push(s));
    expect(await checker.check(false)).toBe(false);
    expect(mockExec).not.toHaveBeenCalled();
    expect(states).toEqual([{ state: "idle" }]);
  });
});

describe("background scheduling", () => {
  const release = (tagName: string) =>
    JSON.stringify({
      tagName,
      isDraft: false,
      isPrerelease: false,
      body: null,
      assets: [],
    });
  const enable = (enabled: boolean) =>
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
      makeConfig({
        "autoUpdate.enabled": enabled,
        "autoUpdate.checkFrequency": "daily",
      }),
    );
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("checks 60 s after start and again on every hourly tick", async () => {
    enable(true);
    mockExec.mockReturnValue(release("v3.1.76"));
    const checker = new UpdateChecker(makeContext("3.1.76"));
    checker.start();

    jest.advanceTimersByTime(59_000);
    expect(mockExec).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);
    await flush();
    expect(mockExec).toHaveBeenCalledTimes(1);

    // Nothing stored in the mock globalState, so the gate is open again.
    jest.advanceTimersByTime(60 * 60_000);
    await flush();
    expect(mockExec).toHaveBeenCalledTimes(2);
    checker.dispose();
  });

  it("does not advance the gate when the check fails, so the next tick retries", async () => {
    enable(true);
    mockExec.mockImplementation(() => {
      throw new Error("network unreachable");
    });
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const ctx = makeContext("3.1.76");
    const checker = new UpdateChecker(ctx);
    await checker.check(true);
    expect(checker.state.state).toBe("error");
    expect(ctx.globalState.update).not.toHaveBeenCalledWith(
      "flow.update.lastCheckTime",
      expect.anything(),
    );
  });

  it("records the gate after a completed check", async () => {
    enable(true);
    mockExec.mockReturnValue(release("v3.1.76"));
    const ctx = makeContext("3.1.76");
    await new UpdateChecker(ctx).check(true);
    expect(ctx.globalState.update).toHaveBeenCalledWith(
      "flow.update.lastCheckTime",
      expect.any(Number),
    );
  });

  it("reads autoUpdate.enabled on every tick", async () => {
    enable(false);
    mockExec.mockReturnValue(release("v3.1.76"));
    const checker = new UpdateChecker(makeContext("3.1.76"));
    checker.start();
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(mockExec).not.toHaveBeenCalled();

    enable(true);
    jest.advanceTimersByTime(60 * 60_000);
    await flush();
    expect(mockExec).toHaveBeenCalledTimes(1);
    checker.dispose();
  });

  it("stops ticking after dispose", async () => {
    enable(true);
    mockExec.mockReturnValue(release("v3.1.76"));
    const checker = new UpdateChecker(makeContext("3.1.76"));
    checker.start();
    checker.dispose();
    jest.advanceTimersByTime(3 * 60 * 60_000);
    await flush();
    expect(mockExec).not.toHaveBeenCalled();
  });
});
