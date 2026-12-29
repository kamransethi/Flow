/**
 * Apply a plain Share recovery choice inside Flow (spec 242): finish or put
 * back an unfinished team update, retry or park saved local changes, retry the
 * failed share, or dismiss. No terminal or Git instructions reach the surface.
 */

import { pathStyleFor } from "../../core/graph/pathStyle";
import { startLongRunningOperation } from "../../core/longRunningOperation";
import {
  buildRecoveryPlan,
  classifyGitFailure,
  RESTORE_UNDO_COPY,
  type GitRecoveryAction,
} from "./gitRecovery";
import {
  findRepoRoot,
  getLatestGitShare,
  readGitShareInfo,
  resolveGitShareConflict,
  saveAndShareGitFiles,
} from "./gitShareService";
import { setShareRecovery } from "./gitShareState";
import {
  errMessage,
  LOG_SCOPE,
  runGit,
  tryLockSyncRepo,
  unlockSyncRepo,
} from "./gitSyncService";

export interface RecoveryActionResult {
  done: boolean;
  message: string;
  /** Show a plain informational notification with this text. */
  help?: boolean;
}

function errorResult(err: unknown): RecoveryActionResult {
  const plan = buildRecoveryPlan(classifyGitFailure(errMessage(err)));
  return { done: false, message: `${plan.title} ${plan.safeText}` };
}

export async function runGitRecovery(
  workspacePath: string,
  action: GitRecoveryAction,
): Promise<RecoveryActionResult> {
  if (action === "askForHelp") {
    return {
      done: true,
      message: RESTORE_UNDO_COPY.askForHelp,
      help: true,
    };
  }
  if (action === "dismiss") {
    const root = await findRepoRoot(workspacePath);
    if (root) setShareRecovery(root, null);
    return { done: true, message: "" };
  }
  if (action === "continueRebase") {
    await resolveGitShareConflict(workspacePath);
    return { done: true, message: "" };
  }
  if (action === "retry") {
    const info = await readGitShareInfo(workspacePath);
    const repoRoot = info.repoRoot;
    if (info.behind > 0) {
      await getLatestGitShare(workspacePath);
      return { done: true, message: "" };
    }
    if (repoRoot) setShareRecovery(repoRoot, null);
    const files =
      info.state === "ok" && repoRoot
        ? info.files.map((file) =>
            pathStyleFor(repoRoot, file.path).join(repoRoot, file.path),
          )
        : [];
    await saveAndShareGitFiles({
      workspacePath,
      files,
      commitMessage: "Share changes",
    });
    return { done: true, message: "" };
  }

  const repoRoot = await findRepoRoot(workspacePath);
  if (!repoRoot) {
    return { done: false, message: buildRecoveryPlan("other").title };
  }
  const operation = startLongRunningOperation({
    title: "Recover sharing",
    statusMessage: "Checking your changes…",
    scope: LOG_SCOPE,
  });
  try {
    if (!tryLockSyncRepo(repoRoot)) {
      return {
        done: false,
        message: "Another share is still finishing. Try again in a moment.",
      };
    }
    try {
      if (action === "abortRebase") {
        await runGit(["rebase", "--abort"], repoRoot, operation.log);
        setShareRecovery(repoRoot, null);
        return { done: true, message: "Put things back." };
      }
      if (action === "retryStash") {
        await runGit(["stash", "pop"], repoRoot, operation.log);
        setShareRecovery(repoRoot, null);
        return { done: true, message: "Changes put back." };
      }
      if (action === "keepBoth") {
        // Current files stay as they are; the saved changes remain in the
        // existing stash entry so neither copy is lost.
        setShareRecovery(repoRoot, null);
        return { done: true, message: "Both copies are kept." };
      }
      if (action === "parkStash") {
        setShareRecovery(repoRoot, null);
        return { done: true, message: "Your changes are saved for later." };
      }
      return { done: true, message: "" };
    } catch (err) {
      operation.log(errMessage(err));
      const plan = buildRecoveryPlan(classifyGitFailure(errMessage(err)));
      setShareRecovery(repoRoot, plan);
      return errorResult(err);
    } finally {
      unlockSyncRepo(repoRoot);
    }
  } finally {
    operation.dispose();
  }
}
