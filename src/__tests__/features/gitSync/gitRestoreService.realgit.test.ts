/**
 * Real-git tests for restore version, undo last share, safety snapshot and
 * history showing the restore as a new version (spec 244).
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import * as vscode from "vscode";
import {
  restoreFileVersion,
  undoLastRestore,
  undoLastShare,
} from "../../../features/gitSync/gitRestoreService";
import {
  readGitShareInfo,
  saveAndShareGitFiles,
} from "../../../features/gitSync/gitShareService";
import { RESTORE_UNDO_COPY } from "../../../shared/restoreCopy";
import { cleanGitEnv } from "../../helpers/gitEnv";
import {
  getRestoreSnapshot,
  resetShareStateForTests,
} from "../../../features/gitSync/gitShareState";

const WEBSITE = "Website Redesign.md";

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
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-gitrestore-")),
  );
  remoteDir = path.join(root, "remote.git");
  cloneA = path.join(root, "a");
  cloneB = path.join(root, "b");
  git(root, "init", "--bare", "-b", "main", remoteDir);
  git(root, "clone", remoteDir, cloneA);
  configure(cloneA);
  write(cloneA, WEBSITE, "# Website Redesign\n\nyesterday version\n");
  git(cloneA, "add", ".");
  git(cloneA, "commit", "-m", "Yesterday version");
  write(cloneA, WEBSITE, "# Website Redesign\n\ntoday version\n");
  git(cloneA, "add", ".");
  git(cloneA, "commit", "-m", "Today version");
  git(cloneA, "push", "-u", "origin", "main");
  git(root, "clone", remoteDir, cloneB);
  configure(cloneB, "Team Mate");
});

afterEach(() => {
  jest.restoreAllMocks();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

jest.setTimeout(60_000);

function historyHashes(dir: string): string[] {
  return git(dir, "log", "--format=%H", "main")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
}

describe("restore a past version", () => {
  it("restores yesterday's content as a new working change, can undo it, and shares as a new version", async () => {
    const oldHash = historyHashes(cloneA)[1];
    const beforeHistory = historyHashes(cloneA);
    const file = path.join(cloneA, WEBSITE);

    const result = await restoreFileVersion(file, oldHash);
    expect(result.restored).toBe(true);
    expect(result.canUndo).toBe(true);
    expect(result.message).toBe(RESTORE_UNDO_COPY.restoredNotice);
    expect(fs.readFileSync(file, "utf-8")).toContain("yesterday version");
    // History is untouched and the restore is a working change.
    expect(historyHashes(cloneA)).toEqual(beforeHistory);
    const info = await readGitShareInfo(cloneA);
    expect(info.files).toEqual([{ path: WEBSITE, kind: "edited" }]);

    // The action itself is undoable from the safety snapshot.
    const undone = await undoLastRestore(cloneA);
    expect(undone.restored).toBe(true);
    expect(fs.readFileSync(file, "utf-8")).toContain("today version");

    // Restore again and Save & share: history gains a new version on top.
    await restoreFileVersion(file, oldHash);
    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [file],
      commitMessage: "Restore Website Redesign",
    });
    const afterHistory = historyHashes(cloneA);
    expect(afterHistory).toHaveLength(beforeHistory.length + 1);
    expect(afterHistory.slice(1)).toEqual(beforeHistory);
    expect(git(cloneA, "log", "-1", "--format=%s").trim()).toBe(
      "Restore Website Redesign",
    );
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain(
      "yesterday version",
    );
    expect(git(cloneA, "show", `${oldHash}:${WEBSITE}`)).toContain(
      "yesterday version",
    );
  });

  it("keeps a reachable safety snapshot ref and refuses an unknown version", async () => {
    const oldHash = historyHashes(cloneA)[1];
    const file = path.join(cloneA, WEBSITE);
    await restoreFileVersion(file, oldHash);
    const refs = git(
      cloneA,
      "for-each-ref",
      "--format=%(refname)",
      "refs/flow",
    );
    expect(refs).toContain("refs/flow/safety/");

    const missing = await restoreFileVersion(
      file,
      "0000000000000000000000000000000000000000",
    );
    expect(missing.restored).toBe(false);
    expect(fs.readFileSync(file, "utf-8")).toContain("yesterday version");

    const bad = await restoreFileVersion(file, "--output=/tmp/escape");
    expect(bad.restored).toBe(false);
  });

  it("snapshots unsaved open-editor content before restoring", async () => {
    const oldHash = historyHashes(cloneA)[1];
    const file = path.join(cloneA, WEBSITE);
    const unsaved = "# Website Redesign\n\nunsaved draft\n";
    const workspace = vscode.workspace as unknown as {
      textDocuments: readonly vscode.TextDocument[];
    };
    const original = workspace.textDocuments;
    workspace.textDocuments = [
      {
        uri: vscode.Uri.file(file),
        getText: () => unsaved,
        isDirty: true,
        save: jest.fn(async () => true),
        positionAt: (offset: number) => ({ line: 0, character: offset }),
      } as unknown as vscode.TextDocument,
    ];
    try {
      const result = await restoreFileVersion(file, oldHash);
      expect(result.restored).toBe(true);
      expect(fs.readFileSync(file, "utf-8")).toContain("yesterday version");
      const undone = await undoLastRestore(cloneA);
      expect(undone.restored).toBe(true);
      expect(fs.readFileSync(file, "utf-8")).toBe(unsaved);
    } finally {
      workspace.textDocuments = original;
    }
  });

  it("refuses undo when the safety snapshot blob is missing", async () => {
    const oldHash = historyHashes(cloneA)[1];
    const file = path.join(cloneA, WEBSITE);
    await restoreFileVersion(file, oldHash);
    const snapshot = getRestoreSnapshot(cloneA);
    expect(snapshot).toBeDefined();
    snapshot!.files[0].blob = "0000000000000000000000000000000000000000";
    const undone = await undoLastRestore(cloneA);
    expect(undone.restored).toBe(false);
    expect(undone.message).toBe(RESTORE_UNDO_COPY.restoreFailed);
    expect(fs.readFileSync(file, "utf-8")).toContain("yesterday version");
  });

  it("does not overwrite disk with a stale buffer when buffer update fails", async () => {
    const oldHash = historyHashes(cloneA)[1];
    const file = path.join(cloneA, WEBSITE);
    const workspace = vscode.workspace as unknown as {
      textDocuments: readonly vscode.TextDocument[];
    };
    const original = workspace.textDocuments;
    workspace.textDocuments = [
      {
        uri: vscode.Uri.file(file),
        getText: () => "unsaved draft",
        isDirty: true,
        save: jest.fn(async () => true),
        positionAt: (offset: number) => ({ line: 0, character: offset }),
      } as unknown as vscode.TextDocument,
    ];
    jest
      .spyOn(vscode.workspace, "applyEdit")
      .mockRejectedValue(new Error("editor busy"));
    try {
      const result = await restoreFileVersion(file, oldHash);
      expect(result.restored).toBe(false);
      expect(fs.readFileSync(file, "utf-8")).toContain("today version");
    } finally {
      workspace.textDocuments = original;
    }
  });
});

describe("undo last share", () => {
  it("creates a reverting working change without rewriting history and keeps a snapshot", async () => {
    const beforeHistory = historyHashes(cloneA);
    const file = path.join(cloneA, WEBSITE);
    const info = await readGitShareInfo(cloneA);
    expect(info.undoSafe).toBe(true);

    const result = await undoLastShare(cloneA);
    expect(result.undone).toBe(true);
    expect(result.changedFiles).toEqual([WEBSITE]);
    expect(result.message).toBe(RESTORE_UNDO_COPY.undoShareReady);
    expect(fs.readFileSync(file, "utf-8")).toContain("yesterday version");
    // HEAD and remote are unchanged; the revert is a working change.
    expect(historyHashes(cloneA)).toEqual(beforeHistory);
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain(
      "today version",
    );

    // Undoing the undo restores the pre-undo content from the snapshot.
    const restored = await undoLastRestore(cloneA);
    expect(restored.restored).toBe(true);
    expect(fs.readFileSync(file, "utf-8")).toContain("today version");
    git(cloneA, "reset", "--hard");

    // Do it again and share the undo as a new version on top.
    await undoLastShare(cloneA);
    await saveAndShareGitFiles({
      workspacePath: cloneA,
      files: [file],
      commitMessage: "Undo Website Redesign",
    });
    const afterHistory = historyHashes(cloneA);
    expect(afterHistory).toHaveLength(beforeHistory.length + 1);
    expect(afterHistory.slice(1)).toEqual(beforeHistory);
    expect(git(remoteDir, "show", `main:${WEBSITE}`)).toContain(
      "yesterday version",
    );
  });

  it("explains plainly and offers restore when team changes arrived after the share", async () => {
    write(cloneB, WEBSITE, "# Website Redesign\n\nteam update\n");
    git(cloneB, "add", WEBSITE);
    git(cloneB, "commit", "-m", "Team update");
    git(cloneB, "push");
    git(cloneA, "fetch");

    const info = await readGitShareInfo(cloneA);
    expect(info.undoSafe).toBe(false);
    expect(info.undoUnsafeReason).toBe(RESTORE_UNDO_COPY.unsafeUndo.notLatest);

    const result = await undoLastShare(cloneA);
    expect(result.undone).toBe(false);
    expect(result.message).toBe(RESTORE_UNDO_COPY.unsafeUndo.notLatest);
    expect(fs.readFileSync(path.join(cloneA, WEBSITE), "utf-8")).toContain(
      "today version",
    );
  });

  it("explains plainly when the latest share was someone else's", async () => {
    write(cloneB, WEBSITE, "# Website Redesign\n\nteam leads\n");
    git(cloneB, "add", WEBSITE);
    git(cloneB, "commit", "-m", "Team Mate update");
    git(cloneB, "push");
    git(cloneA, "pull", "--rebase");

    const info = await readGitShareInfo(cloneA);
    expect(info.undoSafe).toBe(false);
    expect(info.undoUnsafeReason).toBe(RESTORE_UNDO_COPY.unsafeUndo.notOwn);
    const result = await undoLastShare(cloneA);
    expect(result.undone).toBe(false);
    expect(result.message).toBe(RESTORE_UNDO_COPY.unsafeUndo.notOwn);
  });

  it("explains plainly when there are unshared edits on top", async () => {
    write(cloneA, WEBSITE, "# Website Redesign\n\nlocal edit\n");
    const info = await readGitShareInfo(cloneA);
    expect(info.undoSafe).toBe(false);
    expect(info.undoUnsafeReason).toBe(
      RESTORE_UNDO_COPY.unsafeUndo.localPending,
    );
    const result = await undoLastShare(cloneA);
    expect(result.undone).toBe(false);
    expect(result.message).toBe(RESTORE_UNDO_COPY.unsafeUndo.localPending);
  });

  it("treats an unsaved open editor buffer as pending local work", async () => {
    const file = path.join(cloneA, WEBSITE);
    const workspace = vscode.workspace as unknown as {
      textDocuments: readonly vscode.TextDocument[];
    };
    const original = workspace.textDocuments;
    workspace.textDocuments = [
      {
        uri: vscode.Uri.file(file),
        getText: () => "unsaved draft",
        isDirty: true,
      } as unknown as vscode.TextDocument,
    ];
    try {
      const info = await readGitShareInfo(cloneA);
      expect(info.undoSafe).toBe(false);
      expect(info.undoUnsafeReason).toBe(
        RESTORE_UNDO_COPY.unsafeUndo.localPending,
      );
      const result = await undoLastShare(cloneA);
      expect(result.undone).toBe(false);
    } finally {
      workspace.textDocuments = original;
    }
  });

  it("undoes a first share and can undo that undo", async () => {
    const firstRemote = path.join(root, "first-remote.git");
    const firstClone = path.join(root, "first");
    git(root, "init", "--bare", "-b", "main", firstRemote);
    git(root, "clone", firstRemote, firstClone);
    configure(firstClone);
    write(firstClone, WEBSITE, "# Website Redesign\n\nfirst version\n");
    git(firstClone, "add", ".");
    git(firstClone, "commit", "-m", "First share");
    git(firstClone, "push", "-u", "origin", "main");

    const result = await undoLastShare(firstClone);
    expect(result.undone).toBe(true);
    expect(fs.existsSync(path.join(firstClone, WEBSITE))).toBe(false);
    const undone = await undoLastRestore(firstClone);
    expect(undone.restored).toBe(true);
    expect(fs.readFileSync(path.join(firstClone, WEBSITE), "utf-8")).toContain(
      "first version",
    );
  });
});
