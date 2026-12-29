/**
 * Restore a past version and undo the last share as new working changes
 * (spec 244). Never rewrites history and never forces. Every action records a
 * safety snapshot first so the action itself can be undone.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { pathStyleFor } from "../../core/graph/pathStyle";
import { repoRelativePath } from "../gitUtils";
import { RESTORE_UNDO_COPY } from "./gitRecovery";
import { findRepoRoot, readGitShareInfo } from "./gitShareService";
import {
  clearRestoreSnapshot,
  getRestoreSnapshot,
  setRestoreSnapshot,
  type RestoreSnapshot,
} from "./gitShareState";
import {
  isRebaseInProgress,
  runGit,
  tryLockSyncRepo,
  unlockSyncRepo,
} from "./gitSyncService";

function fileKey(filePath: string): string {
  const norm = path.resolve(filePath).replace(/\\/g, "/");
  return process.platform === "win32" ? norm.toLowerCase() : norm;
}

function repoSafePath(repoRoot: string, relPath: string): string {
  return pathStyleFor(repoRoot, relPath).join(repoRoot, relPath);
}

function findOpenDocument(filePath: string): vscode.TextDocument | undefined {
  const key = fileKey(filePath);
  return (vscode.workspace.textDocuments ?? []).find(
    (document) => fileKey(document.uri.fsPath) === key,
  );
}

/** Write file content to disk and keep an open editor buffer in sync. */
async function writeFileContent(
  filePath: string,
  content: string,
): Promise<void> {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
  const document = findOpenDocument(filePath);
  if (!document) return;
  if (document.getText() !== content) {
    const fullRange = new vscode.Range(
      document.positionAt(0),
      document.positionAt(document.getText().length),
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, fullRange, content);
    try {
      await vscode.workspace.applyEdit(edit);
    } catch {
      // Disk already has the content; reopening the editor reads it fresh.
    }
  }
  try {
    await document.save();
  } catch {
    // Saving is best effort; the file on disk is already current.
  }
}

async function hashBlob(repoRoot: string, content: string): Promise<string> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-safety-"));
  try {
    const tempFile = path.join(tempDir, "content");
    fs.writeFileSync(tempFile, content, "utf8");
    const blob = (
      await runGit(["hash-object", "-w", "--", tempFile], repoRoot)
    ).trim();
    return blob;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/** Record each file's current content as a blob kept alive by a private ref. */
async function recordSafetySnapshot(
  repoRoot: string,
  filePaths: string[],
  label: string,
): Promise<RestoreSnapshot> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const files: RestoreSnapshot["files"] = [];
  for (let i = 0; i < filePaths.length; i += 1) {
    const absolute = path.resolve(filePaths[i]);
    const content = fs.existsSync(absolute)
      ? fs.readFileSync(absolute, "utf8")
      : "";
    const blob = await hashBlob(repoRoot, content);
    if (blob) {
      try {
        await runGit(
          ["update-ref", `refs/flow/safety/${stamp}-${i}`, blob],
          repoRoot,
        );
      } catch {
        // The blob is still referenced until the session ends; undo uses it.
      }
    }
    files.push({ filePath: absolute, blob });
  }
  const snapshot: RestoreSnapshot = { label, files };
  setRestoreSnapshot(repoRoot, snapshot);
  return snapshot;
}

export interface RestoreVersionResult {
  restored: boolean;
  filePath?: string;
  message: string;
  canUndo: boolean;
}

/** Restore a past version's content as a new working change. */
export async function restoreFileVersion(
  filePath: string,
  commitHash: string,
): Promise<RestoreVersionResult> {
  const repoRoot = await findRepoRoot(path.dirname(filePath));
  if (!repoRoot) {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.emptyVersion,
      canUndo: false,
    };
  }
  if (!tryLockSyncRepo(repoRoot)) {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.busy,
      canUndo: false,
    };
  }
  try {
    const relPath = repoRelativePath(repoRoot, filePath);
    let content: string;
    try {
      content = await runGit(["show", `${commitHash}:${relPath}`], repoRoot);
    } catch {
      return {
        restored: false,
        message: RESTORE_UNDO_COPY.emptyVersion,
        canUndo: false,
      };
    }
    const absolute = repoSafePath(repoRoot, relPath);
    await recordSafetySnapshot(repoRoot, [absolute], "restore");
    await writeFileContent(absolute, content);
    return {
      restored: true,
      filePath: absolute,
      message: RESTORE_UNDO_COPY.restoredNotice,
      canUndo: true,
    };
  } catch {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.restoreFailed,
      canUndo: false,
    };
  } finally {
    unlockSyncRepo(repoRoot);
  }
}

/** Undo the last restore/undo by writing its safety snapshot back. */
export async function undoLastRestore(
  workspacePath: string,
): Promise<RestoreVersionResult> {
  const repoRoot = await findRepoRoot(workspacePath);
  if (!repoRoot) {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.unsafeUndo.unavailable,
      canUndo: false,
    };
  }
  const snapshot = getRestoreSnapshot(repoRoot);
  if (!snapshot || snapshot.files.length === 0) {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.unsafeUndo.unavailable,
      canUndo: false,
    };
  }
  if (!tryLockSyncRepo(repoRoot)) {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.busy,
      canUndo: false,
    };
  }
  try {
    for (const file of snapshot.files) {
      let content = "";
      try {
        content = await runGit(["cat-file", "-p", file.blob], repoRoot);
      } catch {
        content = "";
      }
      await writeFileContent(file.filePath, content);
    }
    clearRestoreSnapshot(repoRoot);
    return {
      restored: true,
      filePath: snapshot.files[0]?.filePath,
      message: RESTORE_UNDO_COPY.undoneNotice,
      canUndo: false,
    };
  } catch {
    return {
      restored: false,
      message: RESTORE_UNDO_COPY.restoreFailed,
      canUndo: false,
    };
  } finally {
    unlockSyncRepo(repoRoot);
  }
}

export interface UndoShareResult {
  undone: boolean;
  changedFiles: string[];
  message: string;
}

/** Undo the user's own latest share as a new working change when safe. */
export async function undoLastShare(
  workspacePath: string,
): Promise<UndoShareResult> {
  const info = await readGitShareInfo(workspacePath);
  if (info.state !== "ok" || !info.repoRoot) {
    return {
      undone: false,
      changedFiles: [],
      message:
        info.undoUnsafeReason ?? RESTORE_UNDO_COPY.unsafeUndo.unavailable,
    };
  }
  const repoRoot = info.repoRoot;
  if (!info.undoSafe) {
    return {
      undone: false,
      changedFiles: [],
      message:
        info.undoUnsafeReason ?? RESTORE_UNDO_COPY.unsafeUndo.unavailable,
    };
  }
  if (!tryLockSyncRepo(repoRoot)) {
    return {
      undone: false,
      changedFiles: [],
      message: RESTORE_UNDO_COPY.busy,
    };
  }
  try {
    if (await isRebaseInProgress(repoRoot)) {
      return {
        undone: false,
        changedFiles: [],
        message: RESTORE_UNDO_COPY.unsafeUndo.conflict,
      };
    }
    const changed = (
      await runGit(
        ["diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"],
        repoRoot,
      )
    )
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const absoluteFiles = changed.map((rel) => repoSafePath(repoRoot, rel));
    await recordSafetySnapshot(repoRoot, absoluteFiles, "undo-last-share");
    try {
      await runGit(["revert", "--no-commit", "HEAD"], repoRoot);
    } catch {
      try {
        await runGit(["revert", "--abort"], repoRoot);
      } catch {
        // Nothing in progress to abort.
      }
      return {
        undone: false,
        changedFiles: [],
        message: RESTORE_UNDO_COPY.undoShareFailed,
      };
    }
    return {
      undone: true,
      changedFiles: changed,
      message: RESTORE_UNDO_COPY.undoShareReady,
    };
  } catch {
    return {
      undone: false,
      changedFiles: [],
      message: RESTORE_UNDO_COPY.undoShareFailed,
    };
  } finally {
    unlockSyncRepo(repoRoot);
  }
}
