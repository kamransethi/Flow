import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import { AutoInstaller } from "../../services/autoInstaller";
import { EventEmitter } from "../../__mocks__/vscode";
import type { UpdateState } from "../../services/updateTypes";
import { getOutputChannel } from "../../core/logger";

jest.mock("child_process", () => ({ execFileSync: jest.fn() }));
jest.mock("fs", () => ({
  ...jest.requireActual("fs"),
  mkdtempSync: jest.fn(() => "/tmp/flow-update-abc"),
  readdirSync: jest.fn(() => ["flow-3.1.77.vsix"]),
  rmSync: jest.fn(),
}));
jest.mock("os", () => ({ tmpdir: jest.fn(() => "/tmp") }));
jest.mock("../../services/updateChecker", () => ({
  resolveGhPath: jest.fn(() => "gh"),
}));

const mockExec = execFileSync as jest.MockedFunction<typeof execFileSync>;
const mockMkdtemp = fs.mkdtempSync as jest.MockedFunction<
  typeof fs.mkdtempSync
>;
const mockReaddir = fs.readdirSync as jest.MockedFunction<
  typeof fs.readdirSync
>;
const mockRmSync = fs.rmSync as jest.MockedFunction<typeof fs.rmSync>;

function makeContext(version = "3.1.76") {
  return {
    extension: { packageJSON: { version } },
    subscriptions: { push: jest.fn() },
  } as unknown as vscode.ExtensionContext;
}

function makeChecker() {
  const emitter = new EventEmitter<UpdateState>();
  return {
    state: { state: "idle" as const },
    onStateChange: emitter.event,
    _emit: (s: UpdateState) => emitter.fire(s),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockMkdtemp.mockReturnValue("/tmp/flow-update-abc");
  mockReaddir.mockReturnValue(["flow-3.1.77.vsix"] as any);
  (vscode.commands.executeCommand as jest.Mock).mockResolvedValue(undefined);
  (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
    "Later",
  );
  (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(undefined);
});

describe("AutoInstaller", () => {
  it("skips install when version matches current extension version", async () => {
    const ctx = makeContext("3.1.77");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
      releaseNotes: "notes",
    });
    await Promise.resolve(); // flush microtasks
    expect(mockExec).not.toHaveBeenCalled();
  });

  it("downloads vsix via gh release download on available state", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
      releaseNotes: "notes",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockExec).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "release",
        "download",
        "v3.1.77",
        "--repo",
        "github.com/kamransethi/Flow",
        "--pattern",
        "*.vsix",
      ]),
      expect.anything(),
    );
  });

  it("calls workbench.extensions.installExtension with the downloaded vsix path", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.extensions.installExtension",
      expect.objectContaining({
        fsPath: path.join("/tmp/flow-update-abc", "flow-3.1.77.vsix"),
      }),
    );
  });

  it("cleans up the temp directory on success", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockRmSync).toHaveBeenCalledWith("/tmp/flow-update-abc", {
      recursive: true,
      force: true,
    });
  });

  it("cleans up the temp directory even when install throws", async () => {
    (vscode.commands.executeCommand as jest.Mock).mockRejectedValue(
      new Error("install failed"),
    );
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockRmSync).toHaveBeenCalledWith("/tmp/flow-update-abc", {
      recursive: true,
      force: true,
    });
  });

  it("writes release notes to the output channel", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
      releaseNotes: "## Changes\n- fix foo",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("## Changes"),
    );
  });

  it("shows the output channel after install", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
      releaseNotes: "notes",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getOutputChannel().show).toHaveBeenCalledWith(true);
  });

  it("carries the release URL from the checker's available state into the installed state", async () => {
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    const installer = new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "https://github.com/kamransethi/Flow/releases/tag/v3.1.77",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(installer.state).toEqual({
      state: "installed",
      version: "v3.1.77",
      releaseUrl: "https://github.com/kamransethi/Flow/releases/tag/v3.1.77",
    });
  });

  it("triggers reloadWindow when user clicks Reload Now", async () => {
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
      "Reload Now",
    );
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.action.reloadWindow",
    );
  });

  it("does not trigger reloadWindow when user clicks Later", async () => {
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(
      "Later",
    );
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const reloadCalls = (
      vscode.commands.executeCommand as jest.Mock
    ).mock.calls.filter(([cmd]) => cmd === "workbench.action.reloadWindow");
    expect(reloadCalls).toHaveLength(0);
  });

  it("transitions state to error and shows an error toast with a 'Show Details' action when download fails", async () => {
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(undefined);
    mockExec.mockImplementation(() => {
      throw new Error("gh: command not found");
    });
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    const installer = new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(installer.state.state).toBe("error");
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("could not be installed automatically"),
      "Show Details",
    );
  });

  it("shows the output channel with error details when the user clicks 'Show Details'", async () => {
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(
      "Show Details",
    );
    mockExec.mockImplementation(() => {
      throw new Error("gh: command not found");
    });
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    const installer = new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(installer.state.state).toBe("error");
    expect(getOutputChannel().show).toHaveBeenCalledWith(true);
    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("auto-install failed"),
    );
  });

  it("logs install failures to the shared channel without an extra toast", async () => {
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValue(undefined);
    mockExec.mockImplementation(() => {
      throw new Error("gh: command not found");
    });
    const ctx = makeContext("3.1.76");
    const checker = makeChecker();
    new AutoInstaller(ctx, checker as any);
    checker._emit({
      state: "available",
      version: "v3.1.77",
      releaseUrl: "http://x",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("auto-install failed"),
    );
    // Only the installer's own bespoke "Show Details" error message is shown —
    // not a second generic one from logError's default toast.
    expect(vscode.window.showErrorMessage).toHaveBeenCalledTimes(1);
  });
});
