/**
 * Real-git tests for no-terminal recovery states (spec 244): leftover update
 * abort/continue, failed local-change restore retry/keep both/park, and a
 * rejected share recovered inside Flow.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import * as vscode from "vscode";
import { buildRecoveryPlan } from "../../../features/gitSync/gitRecovery";
import { runGitRecovery } from "../../../features/gitSync/gitRecoveryService";
import {
  getShareRecovery,
  resetShareStateForTests,
  setShareRecovery,
} from "../../../features/gitSync/gitShareState";
import {
  readGitShareInfo,
  saveAndShareGitFiles,
} from "../../../features/gitSync/gitShareService";
import { cleanGitEnv } from "../../helpers/gitEnv";

const WEBSITE = "Website Redesign.md";
const ROADMAP = "Q1 Roadmap.md";
const HANDBOOK = "Team Handbook.md";

let root: string;
let remoteDir: string;
let cloneA: string;
let cloneB: string;
let configDir: string;
const savedEnv: Record<string, string | undefined> = {};

function git(cwd: string, ...args: string[]): string {
  const gitDirArgs =
    cwd === remoteDir &&
    !args.some((arg) => arg === "--git-dir" || arg.startsWith("--git-dir="))
      ? ["--git-dir", remoteDir]
      : [];
  return execFileSync("git", [...gitDirArgs, ...args], {
    cwd,
    encoding: "utf-8",
    env: cleanGitEnv(),
  });
}

function configure(dir: string, name = "Alex"): void {
  git(dir, "config", "user.name", name);
  git(
    dir,
    "config",
    "user.email",
    `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`,
  );
  git(dir, "config", "commit.gpgsign", "false");
}

function write(dir: string, rel: string, content: string): void {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function rebaseInProgress(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, ".git", "rebase-merge")) ||
    fs.existsSync(path.join(dir, ".git", "rebase-apply"))
  );
}

beforeAll(() => {
  for (const key of ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM"]) {
    savedEnv[key] = process.env[key];
  }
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
  resetShareStateForTests();
  jest
    .spyOn(vscode.workspace.fs, "readFile")
    .mockImplementation(async (uri) => fs.readFileSync(uri.fsPath));
  jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);
  jest.spyOn(vscode.commands, "executeCommand").mockResolvedValue(undefined);
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-gitrecovery-")),
  );
  remoteDir = path.join(root, "remote.git");
  cloneA = path.join(root, "a");
  cloneB = path.join(root, "b");
  git(root, "init", "--bare", "-b", "main", remoteDir);
  git(root, "clone", remoteDir, cloneA);
  configure(cloneA);
  write(cloneA, WEBSITE, "# Website Redesign\n\nbase\n");
  write(cloneA, ROADMAP, "# Q1 Roadmap\n\nbase\n");
  write(cloneA, HANDBOOK, "# Team Handbook\n\nbase\n");
  git(cloneA, "add", ".");
  git(cloneA, "commit", "-m", "base");
  git(cloneA, "push", "-u", "origin", "main");
  git(root, "clone", remoteDir, cloneB);
  configure(cloneB, "Team Mate");
});

afterEach(() => {
  jest.restoreAllMocks();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

jest.setTimeout(60_000);

function divergeRoadmap(): void {
  write(cloneA, ROADMAP, "# Q1 Roadmap\n\nlocal choice\n");
  git(cloneA, "add", ROADMAP);
  git(cloneA, "commit", "-m", "local");
  write(cloneB, ROADMAP, "# Q1 Roadmap\n\nremote choice\n");
  git(cloneB, "add", ROADMAP);
  git(cloneB, "commit", "-m", "remote");
  git(cloneB, "push");
  expect(() => git(cloneA, "pull", "--rebase")).toThrow();
}

function failStashPop(): void {
  // Unlisted local edit gets stashed by Save & share; a teammate changes the
  // same lines so restoring the local edit conflicts and the stash stays.
  write(cloneA, HANDBOOK, "# Team Handbook\n\nmy local edit\n");
  write(cloneB, HANDBOOK, "# Team Handbook\n\nteam edit\n");
  git(cloneB, "add", HANDBOOK);
  git(cloneB, "commit", "-m", "team edit");
  git(cloneB, "push");
  write(cloneA, WEBSITE, "# Website Redesign\n\nshared edit\n");
}

describe("leftover unfinished update", () => {
  it("shows the recovery plan and puts things back on abort", async () => {
    divergeRoadmap();
    const info = await readGitShareInfo(cloneA);
    expect(rebaseInProgress(cloneA)).toBe(true);
    expect(info.recovery?.kind).toBe("rebase");
    expect(info.recovery?.recommended.action).toBe("continueRebase");
    expect(info.recovery?.escape.action).toBe("abortRebase");

    const result = await runGitRecovery(cloneA, "abortRebase");
    expect(result.done).toBe(true);
    expect(rebaseInProgress(cloneA)).toBe(false);
    expect(getShareRecovery(cloneA)).toBeNull();
    expect(fs.readFileSync(path.join(cloneA, ROADMAP), "utf-8")).toContain(
      "local choice",
    );
  });

  it("finishes the update through the existing Keep mine choice", async () => {
    divergeRoadmap();
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep mine" as never);
    const result = await runGitRecovery(cloneA, "continueRebase");
    expect(result.done).toBe(true);
    expect(rebaseInProgress(cloneA)).toBe(false);
    expect(fs.readFileSync(path.join(cloneA, ROADMAP), "utf-8")).toContain(
      "local choice",
    );
    expect((await readGitShareInfo(cloneA)).recovery).toBeNull();
  });
});

describe("local changes that could not be put back", () => {
  it("parks the saved changes safely after a failed restore", async () => {
    failStashPop();
    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [path.join(cloneA, WEBSITE)],
      commitMessage: "Update Website Redesign",
    });
    expect((await readGitShareInfo(cloneA)).recovery?.kind).toBe("stash");
    expect(git(cloneA, "stash", "list")).toContain("git-sync-temp-stash");

    const result = await runGitRecovery(cloneA, "parkStash");
    expect(result.done).toBe(true);
    expect(result.message).toBe("Your changes are saved for later.");
    expect(getShareRecovery(cloneA)).toBeNull();
    expect(git(cloneA, "stash", "list")).toContain("git-sync-temp-stash");
    expect(git(cloneA, "show", "stash@{0}:" + HANDBOOK)).toContain(
      "my local edit",
    );
  });

  it("keeps both the current file and the saved changes", async () => {
    failStashPop();
    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [path.join(cloneA, WEBSITE)],
      commitMessage: "Update Website Redesign",
    });
    const result = await runGitRecovery(cloneA, "keepBoth");
    expect(result.done).toBe(true);
    expect(result.message).toBe("Both copies are kept.");
    expect(getShareRecovery(cloneA)).toBeNull();
    // Current files are still there and the saved changes remain parked.
    expect(fs.existsSync(path.join(cloneA, HANDBOOK))).toBe(true);
    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "team edit",
    );
    expect(git(cloneA, "show", "stash@{0}:" + HANDBOOK)).toContain(
      "my local edit",
    );
  });

  it("puts saved changes back on retry", async () => {
    write(cloneA, HANDBOOK, "# Team Handbook\n\nmy parked edit\n");
    git(
      cloneA,
      "stash",
      "push",
      "--include-untracked",
      "-m",
      "git-sync-temp-stash",
    );
    setShareRecovery(cloneA, buildRecoveryPlan("stash"));
    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "base",
    );

    const result = await runGitRecovery(cloneA, "retryStash");
    expect(result.done).toBe(true);
    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "my parked edit",
    );
    expect(git(cloneA, "stash", "list").trim()).toBe("");
    expect((await readGitShareInfo(cloneA)).recovery).toBeNull();
  });
});

describe("a share turned down by the shared copy", () => {
  it("keeps the local change safe, shows a plain plan and shares it on retry", async () => {
    const hook = path.join(remoteDir, "hooks", "pre-receive");
    write(
      remoteDir,
      "hooks/pre-receive",
      '#!/bin/sh\necho "protected branch policy" >&2\nexit 1\n',
    );
    fs.chmodSync(hook, 0o755);
    write(cloneA, WEBSITE, "# Website Redesign\n\nblocked edit\n");

    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [path.join(cloneA, WEBSITE)],
      commitMessage: "Update Website Redesign",
    });
    const afterFail = await readGitShareInfo(cloneA);
    expect(afterFail.recovery?.kind).toBe("protected");
    expect(afterFail.recovery?.title).toBe(
      buildRecoveryPlan("protected").title,
    );
    // The local change is still saved on this device.
    expect(git(cloneA, "show", `HEAD:${WEBSITE}`)).toContain("blocked edit");
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).not.toContain(
      "blocked edit",
    );

    fs.unlinkSync(hook);
    const result = await runGitRecovery(cloneA, "retry");
    expect(result.done).toBe(true);
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain("blocked edit");
    expect((await readGitShareInfo(cloneA)).recovery).toBeNull();
  });
});
