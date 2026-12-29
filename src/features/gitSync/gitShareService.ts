/**
 * Share card git operations for Flow Home (spec 237): local status, background
 * fetch, Get latest, Save & share the listed files, and conflict continuation.
 */

import * as vscode from "vscode";
import { pathStyleFor, slashNormalized } from "../../core/graph/pathStyle";
import { startLongRunningOperation } from "../../core/longRunningOperation";
import { repoRelativePath } from "../gitUtils";
import {
  errMessage,
  getConflictedFiles,
  hasStagedChanges,
  isRebaseInProgress,
  LOG_SCOPE,
  pullRebaseWithConflictLoop,
  resolveRebaseConflicts,
  runGit,
  tryCommit,
  tryLockSyncRepo,
  unlockSyncRepo,
} from "./gitSyncService";
import {
  buildRecoveryPlan,
  classifyGitFailure,
  evaluateUndoShareSafety,
} from "./gitRecovery";
import {
  clearShareArrivals,
  getShareArrivals,
  getShareRecovery,
  isShareOffline,
  parseArrivalsLog,
  parsePorcelainStatus,
  setShareArrivals,
  setShareOffline,
  setShareRecovery,
  type ShareGitInfo,
} from "./gitShareState";
import type { LongRunningOperation } from "../../core/longRunningOperation";

const OFFLINE_SHARE_MESSAGE =
  "Can't reach your team right now. Your work is safe here.";
const CALM_RESTORE_WARNING =
  "Couldn't restore some local changes automatically. Your changes are still saved safely.";

function cancelMessage(message: string): boolean {
  return /sync cancelled|could not continue the rebase/i.test(message);
}

/** Turn a raw failure into a plain recovery plan, store it, and report it. */
function presentShareFailure(
  repoRoot: string | null,
  err: unknown,
  operation: LongRunningOperation,
  title: string,
): void {
  const message = errMessage(err);
  operation.log(message);
  if (cancelMessage(message)) {
    operation.failure(new Error("Cancelled. Your work is still here."), title);
    return;
  }
  const plan = buildRecoveryPlan(classifyGitFailure(message));
  if (repoRoot) setShareRecovery(repoRoot, plan);
  const text =
    plan.kind === "offline"
      ? OFFLINE_SHARE_MESSAGE
      : `${plan.title} ${plan.safeText}`;
  operation.failure(new Error(text), title);
}

function sharePathKey(filePath: string): string {
  const norm = slashNormalized(filePath);
  return process.platform === "win32" ? norm.toLowerCase() : norm;
}

export async function findRepoRoot(
  workspacePath: string,
): Promise<string | null> {
  try {
    const out = (
      await runGit(["rev-parse", "--show-toplevel"], workspacePath)
    ).trim();
    return out ? pathStyleFor(out).normalize(out) : null;
  } catch {
    return null;
  }
}

function openDocumentsInRepo(repoRoot: string): vscode.TextDocument[] {
  const key = sharePathKey(repoRoot);
  return (vscode.workspace.textDocuments ?? []).filter((document) => {
    const norm = sharePathKey(document.uri.fsPath);
    return norm === key || norm.startsWith(`${key}/`);
  });
}

/** Local state for the Flow Home Share card: files, ahead/behind, conflicts. */
export async function readGitShareInfo(
  workspacePath: string,
): Promise<ShareGitInfo> {
  const empty: ShareGitInfo = {
    state: "noRepo",
    files: [],
    ahead: 0,
    behind: 0,
    conflict: false,
    offline: false,
    arrivals: [],
    lastCommit: null,
  };
  const repoRoot = (await findRepoRoot(workspacePath)) ?? "";
  if (!repoRoot) return empty;
  let parsed;
  try {
    const statusOut = await runGit(
      ["status", "--porcelain=v1", "-z", "--branch"],
      repoRoot,
    );
    parsed = parsePorcelainStatus(statusOut);
  } catch {
    return empty;
  }
  let state: ShareGitInfo["state"] = "ok";
  if (parsed.detached) {
    state = "detached";
  } else if (!parsed.hasUpstream) {
    let remotes: string;
    try {
      remotes = (await runGit(["remote"], repoRoot)).trim();
    } catch {
      remotes = "";
    }
    state = remotes ? "noUpstream" : "noRemote";
  }
  let lastCommit: ShareGitInfo["lastCommit"] = null;
  let lastOwn = false;
  if (state === "ok") {
    try {
      const raw = (
        await runGit(["log", "-1", "--format=%an%x00%aI%x00%ae"], repoRoot)
      ).trim();
      const [author, date, email] = raw.split("\u0000");
      if (author && date) lastCommit = { author, date };
      if (email) {
        let configured = "";
        try {
          configured = (
            await runGit(["config", "user.email"], repoRoot)
          ).trim();
        } catch {
          configured = "";
        }
        lastOwn =
          configured.length > 0 &&
          configured.toLowerCase() === email.toLowerCase();
      }
    } catch {
      // A repository with no commits yet has no last shared line.
    }
  }
  let recovery = getShareRecovery(repoRoot);
  const rebasing = await isRebaseInProgress(repoRoot);
  if (recovery?.kind === "rebase" && !rebasing) {
    setShareRecovery(repoRoot, null);
    recovery = null;
  }
  if (!recovery && rebasing) recovery = buildRecoveryPlan("rebase");
  const dirtyDocuments = openDocumentsInRepo(repoRoot).filter(
    (document) => document.isDirty === true,
  ).length;
  const undoSafety = evaluateUndoShareSafety({
    healthy: state === "ok",
    conflict: parsed.conflict,
    detached: parsed.detached === true,
    unsharedFiles: parsed.files.length + dirtyDocuments,
    ahead: parsed.ahead,
    behind: parsed.behind,
    lastOwn,
  });
  return {
    state,
    repoRoot,
    files: parsed.files,
    ahead: parsed.ahead,
    behind: parsed.behind,
    conflict: parsed.conflict,
    offline: state === "ok" ? isShareOffline(repoRoot) : false,
    arrivals: state === "ok" ? getShareArrivals(repoRoot) : [],
    lastCommit,
    ...(parsed.detached ? { detachedHead: true } : {}),
    recovery,
    undoSafe: undoSafety.safe,
    ...(!undoSafety.safe && undoSafety.reason
      ? { undoUnsafeReason: undoSafety.reason }
      : {}),
  };
}

/** Background fetch on panel open and after each share operation. */
export async function fetchGitShare(workspacePath: string): Promise<boolean> {
  const repoRoot = (await findRepoRoot(workspacePath)) ?? "";
  if (!repoRoot) return false;
  try {
    await runGit(["fetch"], repoRoot);
    setShareOffline(repoRoot, false);
    return true;
  } catch {
    setShareOffline(repoRoot, true);
    return false;
  }
}

async function collectArrivals(
  repoRoot: string,
  before: string,
  upstream: string,
): Promise<ShareGitInfo["arrivals"]> {
  if (!before || !upstream || before === upstream) return [];
  try {
    const out = await runGit(
      ["log", "--format=%x1e%an", "--name-only", `${before}..${upstream}`],
      repoRoot,
    );
    return parseArrivalsLog(out);
  } catch {
    return [];
  }
}

/** Pull-rebase only: bring in team updates without creating a commit. */
export async function getLatestGitShare(workspacePath: string): Promise<void> {
  const operation = startLongRunningOperation({
    title: "Get latest",
    statusMessage: "Checking for team updates…",
    scope: LOG_SCOPE,
  });
  let repoRoot = "";
  try {
    repoRoot = (await findRepoRoot(workspacePath)) ?? "";
    if (!repoRoot) {
      operation.failure(
        new Error("This workspace isn't shared yet."),
        "Get latest failed",
      );
      return;
    }
    if (!tryLockSyncRepo(repoRoot)) {
      operation.warning(
        "Getting latest is already running for this workspace — please wait for it to finish.",
      );
      return;
    }
    try {
      if (await isRebaseInProgress(repoRoot)) {
        throw new Error(
          "Some changes still need your decision before getting the latest.",
        );
      }
      const documents = openDocumentsInRepo(repoRoot);
      let before = "";
      try {
        before = (
          await runGit(["rev-parse", "HEAD"], repoRoot, operation.log)
        ).trim();
      } catch {
        before = "";
      }
      try {
        await runGit(["fetch"], repoRoot, operation.log);
        setShareOffline(repoRoot, false);
      } catch {
        setShareOffline(repoRoot, true);
        throw new Error(OFFLINE_SHARE_MESSAGE);
      }
      let upstream = "";
      try {
        upstream = (
          await runGit(["rev-parse", "@{upstream}"], repoRoot, operation.log)
        ).trim();
      } catch {
        upstream = "";
      }
      const arrivals = await collectArrivals(repoRoot, before, upstream);
      operation.report("Getting team updates…");
      await pullRebaseWithConflictLoop(
        repoRoot,
        documents,
        operation,
        CALM_RESTORE_WARNING,
      );
      setShareArrivals(repoRoot, arrivals);
      if (getShareRecovery(repoRoot)?.kind !== "stash") {
        setShareRecovery(repoRoot, null);
      }
      operation.flash(
        arrivals.length ? "Team updates received" : "Already up to date",
      );
    } finally {
      unlockSyncRepo(repoRoot);
    }
  } catch (err) {
    presentShareFailure(repoRoot, err, operation, "Get latest failed");
  } finally {
    operation.dispose();
  }
}

export interface ShareSaveOptions {
  workspacePath: string;
  /** Absolute paths of the listed files; staged together as one commit. */
  files: string[];
  commitMessage: string;
}

/** Save & share: stage the listed files together, commit, pull-rebase, push. */
export async function saveAndShareGitFiles(
  options: ShareSaveOptions,
): Promise<void> {
  const { workspacePath, files, commitMessage } = options;
  const operation = startLongRunningOperation({
    title: "Save & share",
    statusMessage: "Saving changes…",
    scope: LOG_SCOPE,
  });
  let repoRoot = "";
  try {
    repoRoot = (await findRepoRoot(workspacePath)) ?? "";
    if (!repoRoot) {
      operation.failure(
        new Error("This workspace isn't shared yet."),
        "Save failed",
      );
      return;
    }
    if (!tryLockSyncRepo(repoRoot)) {
      operation.warning(
        "Sharing is already running for this workspace — please wait for it to finish.",
      );
      return;
    }
    try {
      if (await isRebaseInProgress(repoRoot)) {
        throw new Error("Some changes still need your decision first.");
      }
      const unique = [...new Set(files)];
      const docs = openDocumentsInRepo(repoRoot).filter((document) =>
        unique.some(
          (file) => sharePathKey(file) === sharePathKey(document.uri.fsPath),
        ),
      );
      for (const doc of docs) await doc.save();
      const resolved = unique.map(
        (file) =>
          docs.find(
            (doc) => sharePathKey(doc.uri.fsPath) === sharePathKey(file),
          )?.uri.fsPath ?? file,
      );
      const relPaths = resolved
        .map((file) => repoRelativePath(repoRoot, file))
        .filter(Boolean);
      if (relPaths.length > 0) {
        operation.report("Preparing your changes…");
        await runGit(["add", "--", ...relPaths], repoRoot, operation.log);
      }
      // With no staged changes (e.g. a stranded local commit), skip the commit
      // but still pull and push so the retry never no-ops forever.
      if (await hasStagedChanges(repoRoot, relPaths, operation)) {
        operation.report("Saving changes…");
        await tryCommit(repoRoot, commitMessage, operation, relPaths);
      }
      operation.report("Connecting to your team…");
      await pullRebaseWithConflictLoop(
        repoRoot,
        openDocumentsInRepo(repoRoot),
        operation,
        CALM_RESTORE_WARNING,
      );
      operation.report("Sharing changes…");
      await runGit(["push"], repoRoot, operation.log);
      setShareOffline(repoRoot, false);
      clearShareArrivals(repoRoot);
      if (getShareRecovery(repoRoot)?.kind !== "stash") {
        setShareRecovery(repoRoot, null);
      }
      operation.flash("Saved and shared");
    } finally {
      unlockSyncRepo(repoRoot);
    }
  } catch (err) {
    presentShareFailure(repoRoot, err, operation, "Save failed");
  } finally {
    operation.dispose();
  }
}

/** Continue the existing conflict flow for a repo waiting on the user's choice. */
export async function resolveGitShareConflict(
  workspacePath: string,
): Promise<void> {
  const operation = startLongRunningOperation({
    title: "Resolve changes",
    statusMessage: "Checking changes…",
    scope: LOG_SCOPE,
  });
  let repoRoot = "";
  try {
    repoRoot = (await findRepoRoot(workspacePath)) ?? "";
    if (!repoRoot) return;
    if (!(await isRebaseInProgress(repoRoot))) {
      const conflicts = await getConflictedFiles(repoRoot, operation);
      const first = conflicts[0];
      if (first) {
        const abs = pathStyleFor(repoRoot, first).join(repoRoot, first);
        await vscode.commands.executeCommand(
          "vscode.open",
          vscode.Uri.file(abs),
        );
        operation.warning(
          "Open the marked file to finish resolving this change.",
        );
      } else {
        operation.flash("Nothing to resolve");
      }
      return;
    }
    if (!tryLockSyncRepo(repoRoot)) {
      operation.warning(
        "Sharing is already running for this workspace — please wait for it to finish.",
      );
      return;
    }
    try {
      await resolveRebaseConflicts(
        repoRoot,
        openDocumentsInRepo(repoRoot),
        operation,
      );
      clearShareArrivals(repoRoot);
      setShareRecovery(repoRoot, null);
      operation.flash("Changes resolved");
    } catch (err) {
      try {
        await runGit(["rebase", "--abort"], repoRoot, operation.log);
      } catch {
        // Nothing to abort.
      }
      setShareRecovery(repoRoot, buildRecoveryPlan("rebase"));
      throw err;
    } finally {
      unlockSyncRepo(repoRoot);
    }
  } catch (err) {
    presentShareFailure(repoRoot, err, operation, "Resolve failed");
  } finally {
    operation.dispose();
  }
}
