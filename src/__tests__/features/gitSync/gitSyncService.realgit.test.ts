/**
 * Tests for gitSyncService.ts against the real git binary: a bare remote plus
 * two clones in a temp dir. Clone A is the editor; clone B plays the part of an
 * edit made on GitHub's web UI. Covers the stuck-lock regressions (spec 148 §10).
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import * as vscode from "vscode";
import { runGitSync } from "../../../features/gitSync/gitSyncService";
import { cleanGitEnv } from "../../helpers/gitEnv";
import * as gitUtils from "../../../features/gitUtils";
import { OPEN_OUTPUT_ACTION } from "../../../core/longRunningOperation";

const FILE = "notes.md";
const BASE = "# Notes\n\nbase line\n\nend\n";
const LOCAL = "# Notes\n\nlocal edit\n\nend\n";
const REMOTE = "# Notes\n\nweb edit\n\nend\n";

let root: string;
let remoteDir: string;
let cloneA: string;
let cloneB: string;
const savedEnv: Record<string, string | undefined> = {};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf-8",
    env: cleanGitEnv(),
  });
}

function configure(dir: string): void {
  git(dir, "config", "user.name", "Test");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "commit.gpgsign", "false");
}

function commitAndPush(dir: string, content: string, message: string): void {
  fs.writeFileSync(path.join(dir, FILE), content);
  git(dir, "add", FILE);
  git(dir, "commit", "-m", message);
  git(dir, "push");
}

function mockDocument(fsPath: string): vscode.TextDocument {
  return {
    uri: vscode.Uri.file(fsPath),
    save: jest.fn().mockResolvedValue(true),
    getText: jest.fn(() => ""),
    positionAt: jest.fn(() => new vscode.Position(0, 0)),
  } as unknown as vscode.TextDocument;
}

function rebaseDirExists(): boolean {
  const gitDir = path.join(cloneA, ".git");
  return (
    fs.existsSync(path.join(gitDir, "rebase-merge")) ||
    fs.existsSync(path.join(gitDir, "rebase-apply"))
  );
}

/** Fails the test instead of hanging Jest if the sync never settles. */
// 20 s: a loaded full-suite run on Windows can take >8 s to spawn the several
// real git processes this guard wraps (spec 209 flake fix).
async function settlesWithin<T>(promise: Promise<T>, ms = 20000): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`runGitSync still pending after ${ms}ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Local edit in A, diverging web edit pushed from B. */
function divergeSameLine(): void {
  commitAndPush(cloneB, REMOTE, "web edit");
  fs.writeFileSync(path.join(cloneA, FILE), LOCAL);
}

let configDir: string;
beforeAll(() => {
  for (const key of ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM"]) {
    savedEnv[key] = process.env[key];
  }
  // os.devNull ("\\.\nul") is rejected by Git for Windows; an empty real file
  // isolates the user's config on every platform.
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-gitconfig-"));
  fs.writeFileSync(path.join(configDir, "gitconfig"), "");
  process.env.GIT_CONFIG_GLOBAL = path.join(configDir, "gitconfig");
  process.env.GIT_CONFIG_NOSYSTEM = "1";
});

afterAll(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (configDir) fs.rmSync(configDir, { recursive: true, force: true });
});

beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-gitsync-")),
  );
  remoteDir = path.join(root, "remote.git");
  cloneA = path.join(root, "a");
  cloneB = path.join(root, "b");

  git(root, "init", "--bare", "-b", "main", remoteDir);
  git(root, "clone", remoteDir, cloneA);
  configure(cloneA);
  fs.writeFileSync(path.join(cloneA, FILE), BASE);
  git(cloneA, "add", FILE);
  git(cloneA, "commit", "-m", "base");
  git(cloneA, "push", "-u", "origin", "main");
  git(root, "clone", remoteDir, cloneB);
  configure(cloneB);

  jest.spyOn(gitUtils, "getGitRepo").mockResolvedValue({
    repo: { rootUri: { fsPath: cloneA }, log: jest.fn() },
    repoRoot: cloneA,
  });
  jest
    .spyOn(vscode.workspace.fs, "readFile")
    .mockImplementation(async (uri) => fs.readFileSync(uri.fsPath));
  jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);
  jest.spyOn(vscode.commands, "executeCommand").mockResolvedValue(undefined);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// Each case spawns several real git processes; under a loaded full-suite run
// they can take longer than the 10 s default (spec 209: 60 s ceiling).
jest.setTimeout(60_000);

describe("runGitSync against a real diverged remote", () => {
  it("dismissing the conflict prompt aborts the rebase, keeps the commit local and releases the lock", async () => {
    divergeSameLine();
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    const warnSpy = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined);

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({ modal: true });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Sync cancelled; your commit is still local"),
      OPEN_OUTPUT_ACTION,
    );
    expect(rebaseDirExists()).toBe(false);
    expect(git(cloneA, "log", "-1", "--format=%s").trim()).toBe("local edit");
    expect(git(cloneA, "status", "--porcelain").trim()).toBe("");
    expect(fs.readFileSync(path.join(cloneA, FILE), "utf-8")).toBe(LOCAL);

    // The lock is free again: a second run reaches the conflict prompt
    // instead of "already running", and "Keep mine" completes the push.
    warnSpy.mockReset();
    warnSpy.mockResolvedValue("Keep mine" as never);
    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).not.toMatch(/already running/);
    expect(git(remoteDir, "--git-dir", remoteDir, "show", `main:${FILE}`)).toBe(
      LOCAL,
    );
  });

  it("restores a stashed unrelated change after cancelling", async () => {
    divergeSameLine();
    fs.writeFileSync(path.join(cloneA, "other.md"), "untracked\n");
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined);

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );

    expect(rebaseDirExists()).toBe(false);
    expect(fs.readFileSync(path.join(cloneA, "other.md"), "utf-8")).toBe(
      "untracked\n",
    );
    expect(git(cloneA, "stash", "list").trim()).toBe("");
  });

  it("'Keep mine' keeps the local edit and pushes it", async () => {
    divergeSameLine();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep mine" as never);

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );

    expect(fs.readFileSync(path.join(cloneA, FILE), "utf-8")).toBe(LOCAL);
    expect(git(remoteDir, "--git-dir", remoteDir, "show", `main:${FILE}`)).toBe(
      LOCAL,
    );
    expect(rebaseDirExists()).toBe(false);
  });

  it("'Keep theirs' keeps the remote edit", async () => {
    divergeSameLine();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep theirs" as never);

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );

    expect(fs.readFileSync(path.join(cloneA, FILE), "utf-8")).toBe(REMOTE);
    expect(rebaseDirExists()).toBe(false);
  });

  it("dismissing the manual-resolution wait aborts the rebase", async () => {
    divergeSameLine();
    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValueOnce("Open to resolve manually" as never)
      .mockResolvedValueOnce(undefined);

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Sync cancelled; your commit is still local"),
      OPEN_OUTPUT_ACTION,
    );
    expect(rebaseDirExists()).toBe(false);
    expect(git(cloneA, "log", "-1", "--format=%s").trim()).toBe("local edit");
  });

  it("does not stay pending on an unanswered success toast", async () => {
    fs.writeFileSync(path.join(cloneA, FILE), LOCAL);
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue({ uri: vscode.Uri.file(cloneA) } as never);
    jest
      .spyOn(gitUtils, "getRepositoryFileUrl")
      .mockResolvedValue("https://github.com/acme/repo/blob/main/notes.md");
    const infoSpy = jest
      .spyOn(vscode.window, "showInformationMessage")
      .mockReturnValue(new Promise<undefined>(() => {}));

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "local edit",
      }),
    );
    expect(git(remoteDir, "--git-dir", remoteDir, "show", `main:${FILE}`)).toBe(
      LOCAL,
    );

    // A second run on the same repo is not blocked by the unanswered toast.
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");
    fs.writeFileSync(path.join(cloneA, FILE), `${LOCAL}more\n`);
    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "second",
      }),
    );
    expect(warnSpy).not.toHaveBeenCalled();
    expect(git(remoteDir, "--git-dir", remoteDir, "show", `main:${FILE}`)).toBe(
      `${LOCAL}more\n`,
    );
    expect(infoSpy).toHaveBeenCalled();
  });

  it("reports a rebase left over from an earlier run instead of continuing it", async () => {
    divergeSameLine();
    git(cloneA, "add", FILE);
    git(cloneA, "commit", "-m", "local edit");
    expect(() => git(cloneA, "pull", "--rebase")).toThrow();
    expect(rebaseDirExists()).toBe(true);

    const errorSpy = jest.spyOn(vscode.window, "showErrorMessage");
    const warnSpy = jest.spyOn(vscode.window, "showWarningMessage");

    await settlesWithin(
      runGitSync({
        document: mockDocument(path.join(cloneA, FILE)),
        commitMessage: "again",
      }),
    );

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("A previous update didn't finish"),
      OPEN_OUTPUT_ACTION,
    );
    expect(warnSpy).not.toHaveBeenCalled();
    expect(rebaseDirExists()).toBe(true);
  });
});
