/**
 * Tests for gitSyncService.ts — non-conflict paths (happy path, nothing to
 * commit, no repo found, push failure). Conflict-loop paths are covered in
 * gitSyncService.conflicts.test.ts.
 */

import * as vscode from "vscode";
import { execFile } from "child_process";
import { runGitSync } from "../../../features/gitSync/gitSyncService";
import * as gitUtils from "../../../features/gitUtils";
import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../../core/successFlash";
import { OPEN_OUTPUT_ACTION } from "../../../core/longRunningOperation";
import { getOutputChannel } from "../../../core/logger";

jest.mock("child_process", () => ({
  execFile: jest.fn(),
}));

function mockDocument(fsPath: string): vscode.TextDocument {
  return {
    uri: vscode.Uri.file(fsPath),
    save: jest.fn().mockResolvedValue(true),
    getText: jest.fn(() => ""),
    positionAt: jest.fn(() => new vscode.Position(0, 0)),
  } as unknown as vscode.TextDocument;
}

function mockExecFileSequence(
  results: Array<{ error?: Error; stdout?: string; stderr?: string }>,
) {
  const calls: string[][] = [];
  let i = 0;
  (execFile as unknown as jest.Mock).mockImplementation(
    (
      _cmd: string,
      args: string[],
      _opts: unknown,
      cb: (...a: any[]) => void,
    ) => {
      calls.push(args);
      const result = results[i] ?? { stdout: "" };
      i += 1;
      cb(result.error ?? null, result.stdout ?? "", result.stderr ?? "");
    },
  );
  return calls;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetSuccessFlashForTests();
});

describe("runGitSync — happy path", () => {
  it("adds, commits, stashes, pulls, pops, and pushes, then shows success", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    const calls = mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "Saved working directory and index state" }, // stash push — something stashed
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // stash pop
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    expect(calls[0]).toEqual(["add", "notes.md"]);
    expect(calls[1]).toEqual([
      "diff",
      "--cached",
      "--name-only",
      "--",
      "notes.md",
    ]);
    expect(calls[2]).toEqual(["commit", "-m", "Update notes"]);
    expect(calls[3]).toEqual([
      "stash",
      "push",
      "--include-untracked",
      "-m",
      "git-sync-temp-stash",
    ]);
    expect(calls[4]).toEqual(["pull", "--rebase"]);
    expect(calls[5]).toEqual(["stash", "pop"]);
    expect(calls[6]).toEqual(["push"]);
    expect(getSuccessFlash()?.message).toBe("Saved to Git");
  });

  it("shows an 'Open on GitHub' toast on success when a repository URL is available", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue({ uri: vscode.Uri.file("/repo") } as any);
    jest
      .spyOn(gitUtils, "getRepositoryFileUrl")
      .mockResolvedValue("https://github.com/acme/repo/blob/main/notes.md");
    const infoSpy = jest
      .spyOn(vscode.window, "showInformationMessage")
      .mockResolvedValue("Open on GitHub" as any);
    const openExternalSpy = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);

    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    // The toast is fire-and-forget (it must not hold the sync lock), so let
    // its promise chain settle before asserting.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(infoSpy).toHaveBeenCalledWith("Saved to Git", "Open on GitHub");
    expect(openExternalSpy).toHaveBeenCalledTimes(1);
    expect(openExternalSpy.mock.calls[0][0].fsPath).toBe(
      "https://github.com/acme/repo/blob/main/notes.md",
    );
  });

  it("skips the success toast when no repository URL is available (e.g. no remote)", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue({ uri: vscode.Uri.file("/repo") } as any);
    jest.spyOn(gitUtils, "getRepositoryFileUrl").mockResolvedValue(null);
    const infoSpy = jest.spyOn(vscode.window, "showInformationMessage");

    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    expect(infoSpy).not.toHaveBeenCalled();
  });

  it("reports each step in the status bar and Flow output log", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    const statusMessages = (
      vscode.window.setStatusBarMessage as jest.Mock
    ).mock.calls.map((call) => String(call[0]));
    const logged = (getOutputChannel().appendLine as jest.Mock).mock.calls.map(
      (call) => String(call[0]),
    );
    for (const step of [
      "Save to Git",
      "Saving document",
      "Checking repository",
      "Staging changes",
      "Creating commit",
      "Connecting to remote",
      "Checking remote changes",
      "Pushing",
    ]) {
      expect(logged.some((line) => line.includes(step))).toBe(true);
    }
    expect(
      statusMessages.some((message) => message.includes("Saving document")),
    ).toBe(true);
    expect(statusMessages.some((message) => message.includes("Pushing"))).toBe(
      true,
    );
  });

  it("skips stash pop when working tree was already clean", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });

    const calls = mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push — nothing stashed
      { stdout: "" }, // pull --rebase
      // NO stash pop
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    expect(calls).toHaveLength(6);
    const stashPopCall = calls.find((c) => c[0] === "stash" && c[1] === "pop");
    expect(stashPopCall).toBeUndefined();
    expect(calls[5]).toEqual(["push"]);
  });
});

describe("runGitSync — nothing to commit", () => {
  it("skips the commit call but still pulls and pushes (retries a previously stranded commit)", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });

    const calls = mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "" }, // staged changes — no-op case
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    expect(calls[1]).toEqual([
      "diff",
      "--cached",
      "--name-only",
      "--",
      "notes.md",
    ]);
    // No "commit" call in between — it was skipped since nothing was staged.
    expect(calls.some((c) => c[0] === "commit")).toBe(false);
    expect(calls.some((c) => c[0] === "pull")).toBe(true);
    expect(calls.at(-1)).toEqual(["push"]);
    expect(getSuccessFlash()?.message).toBe("Saved to Git");
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
  });
});

describe("runGitSync — concurrent invocations on the same repo", () => {
  it("rejects a second sync while one is already running for the repo", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");

    // First call's "add" hangs until we manually resolve it, simulating a
    // long-running sync (e.g. stuck mid conflict-resolution prompt).
    let resolveAdd!: (v: { stdout: string }) => void;
    const addPromise = new Promise<{ stdout: string }>((resolve) => {
      resolveAdd = resolve;
    });
    (execFile as unknown as jest.Mock).mockImplementation(
      (
        _cmd: string,
        args: string[],
        _opts: unknown,
        cb: (...a: any[]) => void,
      ) => {
        if (args[0] === "add") {
          addPromise.then((r) => cb(null, r.stdout, ""));
        } else {
          cb(null, "", "");
        }
      },
    );

    const doc1 = mockDocument("/repo/notes.md");
    const doc2 = mockDocument("/repo/notes.md");

    const firstRun = runGitSync({ document: doc1, commitMessage: "first" });
    // Second call starts while the first is still stuck in "add".
    await runGitSync({ document: doc2, commitMessage: "second" });

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("already running"),
      OPEN_OUTPUT_ACTION,
    );

    resolveAdd({ stdout: "" });
    await firstRun;
  });
});

describe("runGitSync — no repository found", () => {
  it("shows an error and makes no git calls", async () => {
    jest
      .spyOn(gitUtils, "getGitRepo")
      .mockResolvedValue({ repo: undefined, repoRoot: "/repo" });
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    mockExecFileSequence([]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("not inside a Git repository"),
      OPEN_OUTPUT_ACTION,
    );
    expect(execFile).not.toHaveBeenCalled();
  });

  it("disposes the status bar spinner when the sync ends", async () => {
    jest
      .spyOn(gitUtils, "getGitRepo")
      .mockResolvedValue({ repo: undefined, repoRoot: "/repo" });
    const statusBarSpy = jest.spyOn(vscode.window, "setStatusBarMessage");
    mockExecFileSequence([]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    const lastHandle = statusBarSpy.mock.results.at(-1)?.value as {
      dispose: jest.Mock;
    };
    expect(lastHandle.dispose).toHaveBeenCalled();
  });
});

describe("runGitSync — push failure (e.g. auth)", () => {
  it("surfaces the raw git stderr via showErrorMessage, stash is still popped", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");

    const calls = mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "Saved working directory and index state" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // stash pop (in finally)
      {
        error: new Error("git push failed"),
        stderr: "fatal: Authentication failed",
      }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Authentication failed"),
      OPEN_OUTPUT_ACTION,
    );
    // stash pop still ran before push
    expect(calls[5]).toEqual(["stash", "pop"]);
  });

  it("disposes the status bar spinner when the sync fails", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    const statusBarSpy = jest.spyOn(vscode.window, "setStatusBarMessage");

    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push — nothing stashed
      { stdout: "" }, // pull --rebase
      {
        error: new Error("git push failed"),
        stderr: "remote: Permission denied\nfatal: unable to access",
      }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    const lastHandle = statusBarSpy.mock.results.at(-1)?.value as {
      dispose: jest.Mock;
    };
    expect(lastHandle.dispose).toHaveBeenCalled();
  });
});

describe("runGitSync — hung process (no timeout was the root cause of a perpetually-stuck 'Pushing…' status)", () => {
  it("passes a timeout and GIT_TERMINAL_PROMPT=0 to every execFile call so a blocked credential prompt or network stall can't hang forever", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });

    const seenOpts: Array<{ args: string[]; opts: any }> = [];
    (execFile as unknown as jest.Mock).mockImplementation(
      (_cmd: string, args: string[], opts: any, cb: (...a: any[]) => void) => {
        seenOpts.push({ args, opts });
        cb(null, "", "");
      },
    );

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "Update notes" });

    expect(seenOpts.length).toBeGreaterThan(0);
    for (const { opts } of seenOpts) {
      expect(typeof opts.timeout).toBe("number");
      expect(opts.timeout).toBeGreaterThan(0);
      expect(opts.env.GIT_TERMINAL_PROMPT).toBe("0");
      expect(opts.env.GIT_EDITOR).toBe("true");
    }

    const pushCall = seenOpts.find(({ args }) => args[0] === "push");
    const addCall = seenOpts.find(({ args }) => args[0] === "add");
    // Network calls (push/pull) get a longer timeout than local plumbing
    // (add/commit/status) — both still bounded, never infinite.
    expect(pushCall?.opts.timeout).toBeGreaterThan(addCall?.opts.timeout);
  });

  it("surfaces a clear timeout error — instead of hanging forever — when the push process is killed for exceeding its timeout, and releases the repo lock for the next attempt", async () => {
    jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
      repo: { rootUri: { fsPath: "/repo" }, log: jest.fn() },
      repoRoot: "/repo",
    });
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");

    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      {
        // Simulates execFile's own behavior when `timeout` elapses: the
        // child is killed and the callback fires with `err.killed === true`
        // instead of the promise simply never resolving.
        error: Object.assign(new Error("push killed"), { killed: true }),
      }, // push
    ]);

    const document = mockDocument("/repo/notes.md");
    await runGitSync({ document, commitMessage: "msg" });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("timed out"),
      OPEN_OUTPUT_ACTION,
    );

    // The per-repo guard must have been released — a second "Save to Git"
    // on the same repo must proceed instead of being rejected as
    // "already running" (the other half of the original bug: a hung push
    // wedged every future sync for that repo until a window reload).
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");
    mockExecFileSequence([
      { stdout: "" }, // add
      { stdout: "notes.md" }, // staged changes
      { stdout: "" }, // commit
      { stdout: "No local changes to save" }, // stash push
      { stdout: "" }, // pull --rebase
      { stdout: "" }, // push
    ]);
    await runGitSync({ document, commitMessage: "retry" });
    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("already running"),
    );
  });
});
