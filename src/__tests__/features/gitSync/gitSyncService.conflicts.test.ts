/**
 * Tests for gitSyncService.ts — conflict resolution loop (Keep mine, Keep
 * theirs, manual resolution, multi-round conflicts, document reload).
 */

import * as vscode from "vscode";
import { execFile } from "child_process";
import { runGitSync } from "../../../features/gitSync/gitSyncService";
import * as gitUtils from "../../../features/gitUtils";
import { OPEN_OUTPUT_ACTION } from "../../../core/longRunningOperation";

jest.mock("child_process", () => ({
  execFile: jest.fn(),
}));

function mockDocument(fsPath: string): vscode.TextDocument {
  return {
    uri: vscode.Uri.file(fsPath),
    save: jest.fn().mockResolvedValue(true),
    getText: jest.fn(() => "old content"),
    positionAt: jest.fn(() => new vscode.Position(0, 0)),
  } as unknown as vscode.TextDocument;
}

/** Each entry is either a fixed result, or a function of the call args (for
 * git calls whose args vary, like `checkout --ours` on different files). */
type ExecResult = { error?: Error; stdout?: string; stderr?: string };
function mockExecFileScript(script: (args: string[]) => ExecResult) {
  const calls: string[][] = [];
  (execFile as unknown as jest.Mock).mockImplementation(
    (
      _cmd: string,
      args: string[],
      _opts: unknown,
      cb: (...a: any[]) => void,
    ) => {
      calls.push(args);
      const result = script(args);
      cb(result.error ?? null, result.stdout ?? "", result.stderr ?? "");
    },
  );
  return calls;
}

function repoStub() {
  jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
    repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
    repoRoot: "/repo",
  });
}

beforeEach(() => jest.clearAllMocks());

describe("runGitSync — single conflict, Keep mine", () => {
  it("checks out --theirs (the user's replayed commit), adds, continues the rebase, then pushes", async () => {
    repoStub();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValueOnce("Keep mine" as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("resolved content"));
    const applyEditSpy = jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockResolvedValue(true);
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("ENOENT"));

    const calls = mockExecFileScript((args) => {
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "pull")
        return { error: new Error("conflict"), stderr: "CONFLICT" };
      if (args[0] === "status") {
        return { stdout: "UU notes.md\n" };
      }
      return { stdout: "" };
    });

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(
      calls.some((c) => c.join(" ") === "checkout --theirs -- notes.md"),
    ).toBe(true);
    expect(calls.some((c) => c.join(" ") === "add notes.md")).toBe(true);
    expect(calls.some((c) => c.join(" ") === "rebase --continue")).toBe(true);
    expect(calls[calls.length - 1]).toEqual(["push"]);
    expect(applyEditSpy).toHaveBeenCalled(); // document reloaded from disk
  });
});

describe("runGitSync — single conflict, Keep theirs", () => {
  it("checks out --ours (the upstream side during a rebase) for the conflicted file", async () => {
    repoStub();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValueOnce("Keep theirs" as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from(""));
    jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("ENOENT"));

    const calls = mockExecFileScript((args) => {
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "pull")
        return { error: new Error("conflict"), stderr: "CONFLICT" };
      if (args[0] === "status") return { stdout: "UU notes.md\n" };
      return { stdout: "" };
    });

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(
      calls.some((c) => c.join(" ") === "checkout --ours -- notes.md"),
    ).toBe(true);
  });
});

describe("runGitSync — manual resolution", () => {
  it("opens the file, re-prompts on 'Not yet', and continues once markers are gone", async () => {
    repoStub();
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");
    // Flow: resolveConflict asks per-file → "Open to resolve manually"
    // waitForManualResolution asks "have you resolved?" → "Not yet" (loop)
    // waitForManualResolution asks again → "Yes, continue"
    // readFile returns clean content → success
    warnSpy
      .mockResolvedValueOnce("Open to resolve manually" as never) // per-file choice
      .mockResolvedValueOnce("Not yet" as never) // first re-check → re-loop
      .mockResolvedValueOnce("Yes, continue" as never); // second re-check → check markers
    const execCmdSpy = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined);

    // readFile always returns clean (no markers) so "Yes, continue" check passes immediately.
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("resolved content, no markers"));
    jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("ENOENT"));

    const calls = mockExecFileScript((args) => {
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "pull")
        return { error: new Error("conflict"), stderr: "CONFLICT" };
      if (args[0] === "status") return { stdout: "UU notes.md\n" };
      return { stdout: "" };
    });

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(execCmdSpy).toHaveBeenCalledWith("vscode.open", expect.anything());
    expect(calls.some((c) => c.join(" ") === "add notes.md")).toBe(true);
    expect(calls[calls.length - 1]).toEqual(["push"]);
  });
});

describe("runGitSync — pull fails for a non-conflict reason", () => {
  it("surfaces the error and does not enter the conflict loop", async () => {
    repoStub();
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("ENOENT"));

    const calls = mockExecFileScript((args) => {
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "pull") {
        return {
          error: new Error("network down"),
          stderr: "Could not resolve host",
        };
      }
      if (args[0] === "status") return { stdout: "" }; // no conflicted files
      return { stdout: "" };
    });

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Could not resolve host"),
      OPEN_OUTPUT_ACTION,
    );
    expect(warnSpy).not.toHaveBeenCalled(); // never entered the conflict loop
    expect(calls.some((c) => c[0] === "push")).toBe(false);
  });
});

describe("runGitSync — multi-round conflicts", () => {
  it("re-enters the conflict loop when rebase --continue reports a second conflict", async () => {
    repoStub();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep mine" as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from(""));
    jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);

    let statusCallCount = 0;
    let continueCallCount = 0;
    let rebaseInProgress = false;
    jest.spyOn(vscode.workspace.fs, "stat").mockImplementation(async () => {
      if (rebaseInProgress) return {} as vscode.FileStat;
      throw new Error("ENOENT");
    });

    const calls = mockExecFileScript((args) => {
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "pull") {
        rebaseInProgress = true; // the pull leaves the repo mid-rebase
        return { error: new Error("conflict"), stderr: "CONFLICT" };
      }
      if (args[0] === "status") {
        statusCallCount += 1;
        return { stdout: statusCallCount === 1 ? "UU a.md\n" : "UU b.md\n" };
      }
      if (args.join(" ") === "rebase --continue") {
        continueCallCount += 1;
        if (continueCallCount === 1) {
          rebaseInProgress = true; // still mid-rebase — second conflict
          return { stdout: "" };
        }
        rebaseInProgress = false; // done
        return { stdout: "" };
      }
      return { stdout: "" };
    });

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(statusCallCount).toBeGreaterThanOrEqual(2);
    expect(calls[calls.length - 1]).toEqual(["push"]);
  });
});

describe("runGitSync — giving up on a conflict", () => {
  function conflictScript(
    extra: (args: string[]) => ExecResult | undefined = () => undefined,
  ) {
    return (args: string[]): ExecResult => {
      const custom = extra(args);
      if (custom) return custom;
      if (args[0] === "diff") return { stdout: "notes.md" };
      if (args[0] === "stash") return { stdout: "Saved working directory" };
      if (args[0] === "pull")
        return { error: new Error("conflict"), stderr: "CONFLICT" };
      if (args[0] === "status") return { stdout: "UU notes.md\n" };
      return { stdout: "" };
    };
  }

  function rebaseStatSpy() {
    jest.spyOn(vscode.workspace.fs, "stat").mockImplementation(async () => {
      throw new Error("ENOENT");
    });
  }

  it("asks with a modal prompt, aborts the rebase before popping the stash when dismissed", async () => {
    repoStub();
    rebaseStatSpy();
    const warnSpy = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined);
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    const calls = mockExecFileScript(conflictScript());

    await runGitSync({
      document: mockDocument("/repo/notes.md"),
      commitMessage: "msg",
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({ modal: true });
    const flat = calls.map((c) => c.join(" "));
    const abortAt = flat.indexOf("rebase --abort");
    const popAt = flat.indexOf("stash pop");
    expect(abortAt).toBeGreaterThan(-1);
    expect(popAt).toBeGreaterThan(abortAt);
    expect(flat).not.toContain("push");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Sync cancelled; your commit is still local"),
      OPEN_OUTPUT_ACTION,
    );
  });

  it("aborts when the manual-resolution wait is dismissed", async () => {
    repoStub();
    rebaseStatSpy();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValueOnce("Open to resolve manually" as never)
      .mockResolvedValueOnce(undefined);
    jest.spyOn(vscode.commands, "executeCommand").mockResolvedValue(undefined);
    const calls = mockExecFileScript(conflictScript());

    await runGitSync({
      document: mockDocument("/repo/notes.md"),
      commitMessage: "msg",
    });

    expect(calls.some((c) => c.join(" ") === "rebase --abort")).toBe(true);
    expect(calls.some((c) => c[0] === "push")).toBe(false);
  });

  it("stops after 5 failed 'rebase --continue' attempts and aborts", async () => {
    repoStub();
    rebaseStatSpy();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep mine" as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from(""));
    jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    const calls = mockExecFileScript(
      conflictScript((args) =>
        args.join(" ") === "rebase --continue"
          ? { error: new Error("nope"), stderr: "cannot continue" }
          : undefined,
      ),
    );

    await runGitSync({
      document: mockDocument("/repo/notes.md"),
      commitMessage: "msg",
    });

    const flat = calls.map((c) => c.join(" "));
    expect(flat.filter((c) => c === "rebase --continue")).toHaveLength(5);
    expect(flat).toContain("rebase --abort");
    expect(flat).not.toContain("push");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("cannot continue"),
      OPEN_OUTPUT_ACTION,
    );
  });
});
