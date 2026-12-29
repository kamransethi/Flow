/**
 * Host actions for the Flow Home Share card (spec 237): open a changed file's
 * diff, open file history, get latest, save and share, resolve conflicts.
 */

import * as vscode from "vscode";
import {
  getReadyWebview,
  setPendingOpenProperties,
} from "../../core/activeWebview";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import { pathStyleFor } from "../../core/graph/pathStyle";
import { MessageType } from "../../shared/messageTypes";
import { getActiveDocumentUri } from "../agentMarkdown/skillStatusBar";
import {
  fetchGitShare,
  getLatestGitShare,
  readGitShareInfo,
  resolveGitShareConflict,
  saveAndShareGitFiles,
} from "../gitSync/gitShareService";
import {
  flashSuccess,
  showSuccessWithActions,
  showWarningWithActions,
} from "../notifications";
import {
  GIT_RECOVERY_ACTIONS,
  RESTORE_UNDO_COPY,
  type GitRecoveryAction,
} from "../gitSync/gitRecovery";
import { runGitRecovery } from "../gitSync/gitRecoveryService";
import { undoLastRestore, undoLastShare } from "../gitSync/gitRestoreService";

const SCOPE = "[Flow home]";
const MARKDOWN_RE = /\.(md|markdown)$/i;

export function currentWorkspacePath(): string | undefined {
  const active = getActiveDocumentUri();
  if (active) {
    const folder = vscode.workspace.getWorkspaceFolder(active);
    if (folder) return folder.uri.fsPath;
  }
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

async function openFlowProperties(
  uri: vscode.Uri,
  payload: { tab: "properties"; showWorkingDiff?: boolean },
): Promise<void> {
  const ready = getReadyWebview(uri);
  if (ready) {
    await vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
    await postToWebview(ready, MessageType.OPEN_PROPERTIES_TAB, payload);
    return;
  }
  setPendingOpenProperties(uri, payload);
  await vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
}

/** Open the existing diff view for a changed file, or the file itself. */
export async function openShareDiff(target: unknown): Promise<void> {
  if (typeof target !== "string" || !target) return;
  const uri = vscode.Uri.file(target);
  if (MARKDOWN_RE.test(target)) {
    await openFlowProperties(uri, {
      tab: "properties",
      showWorkingDiff: true,
    });
    return;
  }
  await vscode.commands.executeCommand("vscode.open", uri);
}

/** Open the existing history view for the active note or a shared file. */
export async function openShareHistory(): Promise<void> {
  const active = getActiveDocumentUri();
  if (active && MARKDOWN_RE.test(active.fsPath)) {
    await openFlowProperties(active, { tab: "properties" });
    return;
  }
  const root = currentWorkspacePath();
  if (!root) return;
  const info = await readGitShareInfo(root);
  const repoRoot = info.repoRoot;
  if (info.state !== "ok" || !repoRoot) return;
  const first = info.files.find((file) => MARKDOWN_RE.test(file.path));
  if (!first) {
    logWarn(SCOPE, "No note available to show history for.");
    return;
  }
  const abs = pathStyleFor(repoRoot, first.path).join(repoRoot, first.path);
  await openFlowProperties(vscode.Uri.file(abs), { tab: "properties" });
}

export async function runShareGetLatest(): Promise<void> {
  const root = currentWorkspacePath();
  if (!root) return;
  await getLatestGitShare(root);
}

export async function runShareSave(commitMessage: unknown): Promise<void> {
  if (typeof commitMessage !== "string" || !commitMessage.trim()) return;
  const root = currentWorkspacePath();
  if (!root) return;
  const info = await readGitShareInfo(root);
  const repoRoot = info.repoRoot;
  if (info.state !== "ok" || !repoRoot) return;
  const files = info.files.map((file) =>
    pathStyleFor(repoRoot, file.path).join(repoRoot, file.path),
  );
  await saveAndShareGitFiles({
    workspacePath: root,
    files,
    commitMessage: commitMessage.trim(),
  });
}

export async function runShareResolve(): Promise<void> {
  const root = currentWorkspacePath();
  if (!root) return;
  await resolveGitShareConflict(root);
}

export async function runShareRecovery(action: unknown): Promise<void> {
  if (
    typeof action !== "string" ||
    !(GIT_RECOVERY_ACTIONS as readonly string[]).includes(action)
  ) {
    return;
  }
  const root = currentWorkspacePath();
  if (!root) return;
  const result = await runGitRecovery(root, action as GitRecoveryAction);
  if (result.help) {
    void showSuccessWithActions(result.message);
  } else if (result.message) {
    if (result.done) flashSuccess(result.message);
    else void showWarningWithActions(result.message);
  }
}

export async function runShareUndo(): Promise<void> {
  const root = currentWorkspacePath();
  if (!root) return;
  const result = await undoLastShare(root);
  if (!result.undone) {
    void showWarningWithActions(result.message);
    return;
  }
  const choice = await showSuccessWithActions(
    result.message,
    RESTORE_UNDO_COPY.undoLabel,
  );
  if (choice !== RESTORE_UNDO_COPY.undoLabel) return;
  const undoResult = await undoLastRestore(root);
  if (undoResult.restored) {
    void showSuccessWithActions(undoResult.message);
  } else {
    void showWarningWithActions(undoResult.message);
  }
}

/** Background fetch on panel open and after each share operation. */
export async function refreshShareRemote(): Promise<void> {
  const root = currentWorkspacePath();
  if (!root) return;
  await fetchGitShare(root);
}
