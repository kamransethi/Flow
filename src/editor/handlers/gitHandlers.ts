/**
 * Git history handlers — GET_GIT_HISTORY, GET_GIT_DIFF, GET_WORKING_DIFF.
 *
 * Uses the vscode.git extension API for commit history.
 * Diff handlers return two full document strings (original + modified) so the
 * webview can feed them directly into CodeMirror MergeView.
 */

import { execFile } from "child_process";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { logWarn } from "../../core/logger";
import { getGitRepo, repoRelativePath } from "../../features/gitUtils";
import {
  restoreFileVersion,
  undoLastRestore,
} from "../../features/gitSync/gitRestoreService";
import { RESTORE_UNDO_COPY } from "../../shared/restoreCopy";
import {
  showSuccessWithActions,
  showWarningWithActions,
} from "../../features/notifications";
import type { MessageHandler } from "../messageRouter";
import type { MessageRouter } from "../messageRouter";

function runGit(args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout);
      },
    );
  });
}

const handleGetGitHistory: MessageHandler = async (_message, ctx) => {
  const filePath = ctx.document.uri.fsPath;

  try {
    const { repo } = await getGitRepo(filePath);
    if (!repo) {
      void ctx.webview.postMessage({
        type: MessageType.GIT_HISTORY_RESULT,
        path: filePath,
        commits: [],
      });
      return;
    }

    const log = await repo.log({ path: filePath, maxEntries: 10 });
    void ctx.webview.postMessage({
      type: MessageType.GIT_HISTORY_RESULT,
      path: filePath,
      commits: log.map((c) => ({
        hash: c.hash,
        shortHash: c.hash.substring(0, 7),
        message: c.message.split("\n")[0],
        date: Math.floor(new Date(c.commitDate ?? "").getTime() / 1000),
        author: c.authorName ?? undefined,
      })),
    });
  } catch (err) {
    logWarn(
      "[Flow][Git]",
      `git.getHistory error: ${err instanceof Error ? err.message : String(err)}`,
    );
    void ctx.webview.postMessage({
      type: MessageType.GIT_HISTORY_RESULT,
      path: filePath,
      commits: [],
    });
  }
};

const handleGetGitDiff: MessageHandler = async (message, ctx) => {
  const filePath = ctx.document.uri.fsPath;
  const commitHash = message.commitHash as string | undefined;
  if (!commitHash) return;

  try {
    const { repoRoot } = await getGitRepo(filePath);
    const relPath = repoRelativePath(repoRoot, filePath);

    // Fetch the file as it was IN this commit (modified side).
    const modified = await runGit(
      ["show", `${commitHash}:${relPath}`],
      repoRoot,
    );

    // Fetch the file from the parent commit (original side).
    // Falls back to empty string for the first commit (no parent).
    let original = "";
    try {
      original = await runGit(["show", `${commitHash}~1:${relPath}`], repoRoot);
    } catch {
      // First commit — no parent, original is empty
    }

    void ctx.webview.postMessage({
      type: MessageType.GIT_DIFF_RESULT,
      path: filePath,
      commitHash,
      original,
      modified,
    });
  } catch (err) {
    logWarn(
      "[Flow][Git]",
      `git.getDiff error: ${err instanceof Error ? err.message : String(err)}`,
    );
    void ctx.webview.postMessage({
      type: MessageType.GIT_DIFF_RESULT,
      path: filePath,
      commitHash,
      original: "",
      modified: "",
      error: err instanceof Error ? err.message : String(err),
    });
  }
};

const handleGetWorkingDiff: MessageHandler = async (_message, ctx) => {
  const filePath = ctx.document.uri.fsPath;

  try {
    const { repoRoot } = await getGitRepo(filePath);
    const relPath = repoRelativePath(repoRoot, filePath);

    // Original: file content at HEAD.
    // Falls back to empty if file is untracked (new file).
    let original = "";
    try {
      original = await runGit(["show", `HEAD:${relPath}`], repoRoot);
    } catch {
      // Untracked file — no HEAD version
    }

    // Modified: live document content (includes unsaved edits).
    const modified = ctx.document.getText();

    void ctx.webview.postMessage({
      type: MessageType.WORKING_DIFF_RESULT,
      path: filePath,
      original,
      modified,
    });
  } catch (err) {
    logWarn(
      "[Flow][Git]",
      `git.getWorkingDiff error: ${err instanceof Error ? err.message : String(err)}`,
    );
    void ctx.webview.postMessage({
      type: MessageType.WORKING_DIFF_RESULT,
      path: filePath,
      original: "",
      modified: ctx.document.getText(),
    });
  }
};

const handleRestoreFileVersion: MessageHandler = async (message, ctx) => {
  const filePath = ctx.document.uri.fsPath;
  const commitHash =
    typeof message.commitHash === "string" ? message.commitHash : "";
  if (!commitHash) return;
  if (!/^[0-9a-f]{7,40}$/i.test(commitHash)) {
    void showWarningWithActions(RESTORE_UNDO_COPY.emptyVersion);
    return;
  }
  const result = await restoreFileVersion(filePath, commitHash);
  if (!result.restored) {
    void showWarningWithActions(result.message);
    return;
  }
  const choice = await showSuccessWithActions(
    result.message,
    RESTORE_UNDO_COPY.undoLabel,
  );
  if (choice !== RESTORE_UNDO_COPY.undoLabel) return;
  const undoResult = await undoLastRestore(path.dirname(filePath));
  if (undoResult.restored) void showSuccessWithActions(undoResult.message);
  else void showWarningWithActions(undoResult.message);
};

export function registerGitHandlers(router: MessageRouter): void {
  router.register(MessageType.GET_GIT_HISTORY, handleGetGitHistory);
  router.register(MessageType.GET_GIT_DIFF, handleGetGitDiff);
  router.register(MessageType.GET_WORKING_DIFF, handleGetWorkingDiff);
  router.register(MessageType.RESTORE_FILE_VERSION, handleRestoreFileVersion);
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerGitHandlers(router);
  },
};
