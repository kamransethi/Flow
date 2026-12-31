/**
 * Real-git tests for the Flow Home Share card state and operations (spec 237):
 * changed files, Save & share staging the listed set, stranded-local retry,
 * Get latest with and without arrivals, and no-repo / no-remote / no-upstream.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import * as vscode from "vscode";
import {
  fetchGitShare,
  getLatestGitShare,
  readGitShareInfo,
  resolveGitShareConflict,
  saveAndShareGitFiles,
} from "../../../features/gitSync/gitShareService";
import { resetShareStateForTests } from "../../../features/gitSync/gitShareState";
import { cleanGitEnv } from "../../helpers/gitEnv";

const WEBSITE = "Website Redesign.md";
const ROADMAP = "Q1 Roadmap.md";
const HANDBOOK = "Team Handbook.md";
const CHECKLIST = "Launch Checklist.md";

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

function makeRepo(): void {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-gitshare-")),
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
  makeRepo();
});

afterEach(() => {
  jest.restoreAllMocks();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

jest.setTimeout(60_000);

describe("readGitShareInfo against a real repository", () => {
  it("lists changed files as new, edited and deleted with ahead/behind", async () => {
    write(cloneA, WEBSITE, "# Website Redesign\n\nlocal edit\n");
    write(cloneA, CHECKLIST, "# Launch Checklist\n\nnew\n");
    fs.unlinkSync(path.join(cloneA, ROADMAP));

    const info = await readGitShareInfo(cloneA);
    expect(info.state).toBe("ok");
    expect(info.repoRoot).toBe(cloneA);
    expect(info.conflict).toBe(false);
    expect(info.ahead).toBe(0);
    expect(info.behind).toBe(0);
    const byPath = Object.fromEntries(info.files.map((f) => [f.path, f.kind]));
    expect(byPath).toEqual({
      [WEBSITE]: "edited",
      [CHECKLIST]: "new",
      [ROADMAP]: "deleted",
    });
    expect(info.lastCommit?.author).toBe("Alex");
  });

  it("reports a folder that is not a repository", async () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), "flow-not-a-repo-"));
    try {
      const info = await readGitShareInfo(plain);
      expect(info.state).toBe("noRepo");
      expect(info.repoRoot).toBeUndefined();
      expect(info.files).toEqual([]);
    } finally {
      fs.rmSync(plain, { recursive: true, force: true });
    }
  });

  it("reports a local repository with no shared destination", async () => {
    const dir = path.join(root, "local-only");
    fs.mkdirSync(dir);
    git(dir, "init", "-b", "main");
    configure(dir);
    write(dir, WEBSITE, "# Website Redesign\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "base");
    expect((await readGitShareInfo(dir)).state).toBe("noRemote");
  });

  it("reports a shared destination with no connected copy for this branch", async () => {
    const dir = path.join(root, "no-upstream");
    fs.mkdirSync(dir);
    git(dir, "init", "-b", "main");
    configure(dir);
    write(dir, WEBSITE, "# Website Redesign\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "base");
    git(dir, "remote", "add", "origin", remoteDir);
    expect((await readGitShareInfo(dir)).state).toBe("noUpstream");
  });

  it("marks the workspace offline when the background check cannot reach the team", async () => {
    git(
      cloneA,
      "remote",
      "set-url",
      "origin",
      path.join(root, "missing-remote.git"),
    );
    expect(await fetchGitShare(cloneA)).toBe(false);
    expect((await readGitShareInfo(cloneA)).offline).toBe(true);
  });
});

describe("saveAndShareGitFiles against a real remote", () => {
  it("stages the listed files together in one commit and leaves other edits alone", async () => {
    write(cloneA, WEBSITE, "# Website Redesign\n\nlocal edit\n");
    write(cloneA, CHECKLIST, "# Launch Checklist\n\nnew\n");
    write(cloneA, HANDBOOK, "# Team Handbook\n\nunlisted edit\n");

    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [path.join(cloneA, WEBSITE), path.join(cloneA, CHECKLIST)],
      commitMessage: "Update Website Redesign, Launch Checklist",
    });

    expect(git(cloneA, "log", "-1", "--format=%s").trim()).toBe(
      "Update Website Redesign, Launch Checklist",
    );
    const committed = git(cloneA, "show", "--name-only", "--format=", "HEAD")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .sort();
    expect(committed).toEqual([CHECKLIST, WEBSITE].sort());
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain("local edit");
    expect(git(remoteDir, "show", `main:${CHECKLIST}`)).toContain("Launch");
    expect(
      git(remoteDir, "log", "--oneline", "main").trim().split("\n"),
    ).toHaveLength(2);
    // The unlisted edit was not committed and is still present locally.
    expect(git(cloneA, "status", "--porcelain")).toContain(HANDBOOK);
    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "unlisted edit",
    );
  });

  it("does not commit unrelated files that were already staged", async () => {
    write(cloneA, WEBSITE, "# Website Redesign\n\nlisted edit\n");
    write(cloneA, HANDBOOK, "# Team Handbook\n\npre-staged edit\n");
    git(cloneA, "add", HANDBOOK);

    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [path.join(cloneA, WEBSITE)],
      commitMessage: "Update Website Redesign",
    });

    const committed = git(cloneA, "show", "--name-only", "--format=", "HEAD")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    expect(committed).toEqual([WEBSITE]);
    expect(git(remoteDir, "show", `main:${HANDBOOK}`)).not.toContain(
      "pre-staged edit",
    );
    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "pre-staged edit",
    );
  });

  it("saves matching open documents before staging and matching ignores slash style", async () => {
    write(cloneA, WEBSITE, "# Website Redesign\n\nstale disk\n");
    const doc = {
      uri: vscode.Uri.file(path.join(cloneA, WEBSITE)),
      save: jest.fn(async () => {
        write(cloneA, WEBSITE, "# Website Redesign\n\nsaved buffer\n");
        return true;
      }),
    } as unknown as vscode.TextDocument;
    const workspace = vscode.workspace as unknown as {
      textDocuments: readonly vscode.TextDocument[];
    };
    const original = workspace.textDocuments;
    workspace.textDocuments = [doc];
    try {
      await saveAndShareGitFiles({
        workspacePath: cloneA,
        files: [path.join(cloneA, WEBSITE).replace(/\\/g, "/")],
        commitMessage: "Update Website Redesign",
      });
    } finally {
      workspace.textDocuments = original;
    }

    expect(doc.save).toHaveBeenCalledTimes(1);
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain("saved buffer");
  });

  it("still pushes a stranded local commit when no files are listed", async () => {
    write(cloneA, ROADMAP, "# Q1 Roadmap\n\nstranded\n");
    git(cloneA, "add", ROADMAP);
    git(cloneA, "commit", "-m", "local only");

    const before = await readGitShareInfo(cloneA);
    expect(before.files).toEqual([]);
    expect(before.ahead).toBe(1);

    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [],
      commitMessage: "retry",
    });

    expect(git(remoteDir, "show", `main:${ROADMAP}`)).toContain("stranded");
    expect((await readGitShareInfo(cloneA)).ahead).toBe(0);
  });
});

describe("getLatestGitShare against a real remote", () => {
  it("pulls team changes without committing and lists what arrived", async () => {
    write(cloneB, HANDBOOK, "# Team Handbook\n\nfrom the team\n");
    git(cloneB, "add", HANDBOOK);
    git(cloneB, "commit", "-m", "team edit");
    git(cloneB, "push");

    await getLatestGitShare(cloneA);

    expect(fs.readFileSync(path.join(cloneA, HANDBOOK), "utf-8")).toContain(
      "from the team",
    );
    expect(git(cloneA, "status", "--porcelain").trim()).toBe("");
    const info = await readGitShareInfo(cloneA);
    expect(info.arrivals).toEqual([{ path: HANDBOOK, author: "Team Mate" }]);
    expect(info.files).toEqual([]);
    expect(info.behind).toBe(0);
  });

  it("clears arrivals when there is nothing new", async () => {
    await getLatestGitShare(cloneA);
    expect((await readGitShareInfo(cloneA)).arrivals).toEqual([]);
  });

  it("continues the existing conflict flow for a rebase left mid-way", async () => {
    write(cloneA, ROADMAP, "# Q1 Roadmap\n\nlocal choice\n");
    git(cloneA, "add", ROADMAP);
    git(cloneA, "commit", "-m", "local");
    write(cloneB, ROADMAP, "# Q1 Roadmap\n\nremote choice\n");
    git(cloneB, "add", ROADMAP);
    git(cloneB, "commit", "-m", "remote");
    git(cloneB, "push");
    expect(() => git(cloneA, "pull", "--rebase")).toThrow();
    expect((await readGitShareInfo(cloneA)).conflict).toBe(true);
    jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue("Keep mine" as never);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockImplementation(async (uri) => fs.readFileSync(uri.fsPath));
    jest.spyOn(vscode.workspace, "applyEdit").mockResolvedValue(true);

    await resolveGitShareConflict(cloneA);

    expect(fs.readFileSync(path.join(cloneA, ROADMAP), "utf-8")).toContain(
      "local choice",
    );
    expect((await readGitShareInfo(cloneA)).conflict).toBe(false);
  });
});
