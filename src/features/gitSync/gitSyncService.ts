/**
 * Save to Git — single-button commit, sync, and push for the currently open
 * file. See specs/superpowers/specs/2026-08-16-save-to-git-design.md.
 *
 * Orchestration only. No webview/message-passing concerns here — those live
 * in editor/handlers/gitSyncHandler.ts, which is the sole caller of
 * runGitSync().
 */

import * as vscode from "vscode";
import { pathStyleFor } from "../../core/graph/pathStyle";
import { execFile, type ExecFileException } from "child_process";
import {
  getGitRepo,
  getRepositoryFileUrl,
  repoRelativePath,
} from "../gitUtils";
import { logError } from "../../core/logger";
import {
  startLongRunningOperation,
  type LongRunningOperation,
} from "../../core/longRunningOperation";
import { showSuccessWithActions } from "../notifications";
import { buildRecoveryPlan } from "./gitRecovery";
import { setShareRecovery } from "./gitShareState";

export const LOG_SCOPE = "[Flow][Git]";

export interface GitSyncOptions {
  document: vscode.TextDocument;
  commitMessage: string;
}

/** Local plumbing (status/diff/add/commit) never talks to the network, so a
 * short timeout is just a safety net. `pull`/`push` can legitimately take a
 * while on a slow link, but must still give up rather than hang forever if
 * the remote never responds or a credential prompt is blocked (see below). */
const LOCAL_GIT_TIMEOUT_MS = 30_000;
const NETWORK_GIT_TIMEOUT_MS = 120_000;

function isNetworkCommand(args: string[]): boolean {
  return args[0] === "pull" || args[0] === "push" || args[0] === "fetch";
}

/**
 * Runs `git <args>` in `cwd`.
 *
 * `execFile` has no timeout by default: if `git push`/`pull` blocks forever —
 * stalled network, or waiting on a credential/terminal prompt that can never
 * be answered because this child process has no TTY — the returned promise
 * never settles. That left "Save to Git" stuck on "Git: Pushing…" in the
 * status bar forever and wedged `activeSyncRepos` for the rest of the
 * session. Two independent
 * defenses:
 *  - `GIT_TERMINAL_PROMPT=0` and `GIT_EDITOR=true` make git fail fast (or
 *    proceed with defaults) instead of silently waiting on input that will
 *    never arrive.
 *  - `timeout`/`killSignal` catch any other hang (e.g. a stalled TCP
 *    connection) that isn't a prompt.
 */
export function runGit(
  args: string[],
  cwd: string,
  log?: (line: string) => void,
): Promise<string> {
  const timeoutMs = isNetworkCommand(args)
    ? NETWORK_GIT_TIMEOUT_MS
    : LOCAL_GIT_TIMEOUT_MS;
  log?.(`$ git ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        maxBuffer: 4 * 1024 * 1024,
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          // `rebase --continue` would otherwise open an editor for the commit
          // message, which can never be answered without a TTY.
          GIT_EDITOR: "true",
        },
      },
      (err: ExecFileException | null, stdout, stderr) => {
        if (err) {
          if (err.killed) {
            const message = `git ${args[0]} timed out after ${timeoutMs}ms — it may be blocked on a credential prompt or a network issue. Check your git credentials and network connection.`;
            log?.(message);
            reject(new Error(message));
            return;
          }
          const detail = ((stderr as string) || err.message).trim();
          if (detail) log?.(detail);
          reject(new Error(detail));
          return;
        }
        const out = (stdout as string).trim();
        if (out) log?.(out);
        resolve(stdout as string);
      },
    );
  });
}

export function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function tryCommit(
  repoRoot: string,
  message: string,
  operation: LongRunningOperation,
  paths?: readonly string[],
): Promise<void> {
  const args =
    paths && paths.length > 0
      ? ["commit", "-m", message, "--", ...paths]
      : ["commit", "-m", message];
  try {
    await runGit(args, repoRoot, operation.log);
  } catch (err) {
    if (!/nothing to commit/i.test(errMessage(err))) {
      throw err;
    }
  }
}

export async function hasStagedChanges(
  repoRoot: string,
  relativePaths: readonly string[],
  operation: LongRunningOperation,
): Promise<boolean> {
  if (relativePaths.length === 0) return false;
  const output = await runGit(
    ["diff", "--cached", "--name-only", "--", ...relativePaths],
    repoRoot,
    operation.log,
  );
  return output.trim().length > 0;
}

const CONFLICT_STATUS_CODES = new Set([
  "UU",
  "AA",
  "DU",
  "UD",
  "AU",
  "UA",
  "DD",
]);

export async function getConflictedFiles(
  repoRoot: string,
  operation?: LongRunningOperation,
): Promise<string[]> {
  // -z disables path quoting so names with spaces stay usable.
  const output = await runGit(
    ["status", "--porcelain=v1", "-z"],
    repoRoot,
    operation?.log,
  );
  const entries = output.includes("\0")
    ? output.split("\0")
    : output.split("\n");
  const files: string[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry) continue;
    const code = entry.slice(0, 2);
    if (
      code[0] === "R" ||
      code[0] === "C" ||
      code[1] === "R" ||
      code[1] === "C"
    ) {
      i += 1;
    }
    if (CONFLICT_STATUS_CODES.has(code)) {
      const path = entry.slice(3);
      if (path) files.push(path);
    }
  }
  return files;
}

export async function isRebaseInProgress(repoRoot: string): Promise<boolean> {
  const p = pathStyleFor(repoRoot);
  const gitDir = p.join(repoRoot, ".git");
  for (const dir of ["rebase-merge", "rebase-apply"]) {
    try {
      await vscode.workspace.fs.stat(vscode.Uri.file(p.join(gitDir, dir)));
      return true;
    } catch {
      // not found — check the other rebase-state directory
    }
  }
  return false;
}

async function fileHasConflictMarkers(
  repoRoot: string,
  file: string,
): Promise<boolean> {
  const bytes = await vscode.workspace.fs.readFile(
    vscode.Uri.file(pathStyleFor(repoRoot, file).join(repoRoot, file)),
  );
  const text = Buffer.from(bytes).toString("utf-8");
  return /^<{7} |^={7}$|^>{7} /m.test(text);
}

/** Re-syncs `document`'s in-memory buffer with `file`'s current disk content,
 * if `document` is the one currently open for that file. Needed because our
 * own `git checkout --ours/--theirs` writes bypass VS Code's own file-change
 * detection timing — see spec §4d step 6. */
async function reloadDocumentFromDisk(
  repoRoot: string,
  file: string,
  document: vscode.TextDocument,
): Promise<void> {
  const uri = vscode.Uri.file(
    pathStyleFor(repoRoot, file).join(repoRoot, file),
  );
  if (document.uri.fsPath !== uri.fsPath) return;

  const bytes = await vscode.workspace.fs.readFile(uri);
  const freshText = Buffer.from(bytes).toString("utf-8");
  const fullRange = new vscode.Range(
    document.positionAt(0),
    document.positionAt(document.getText().length),
  );
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, fullRange, freshText);
  await vscode.workspace.applyEdit(edit);
}

/** Thrown when the user walks away from a conflict prompt; the caller aborts
 * the rebase so the repo is left exactly as it was before the pull. */
const SYNC_CANCELLED_MESSAGE = "Sync cancelled; your commit is still local";

/** How many times `rebase --continue` may fail before we give up and abort. */
const MAX_REBASE_CONTINUE_FAILURES = 5;

/** Loops "have you resolved it?" until the user confirms and the markers are
 * actually gone (true), or dismisses the prompt (false). Modal so it cannot
 * be lost behind other notifications. */
async function waitForManualResolution(
  repoRoot: string,
  file: string,
  operation: LongRunningOperation,
): Promise<boolean> {
  for (;;) {
    const choice = await vscode.window.showWarningMessage(
      `Have you resolved the conflict markers in "${file}"?`,
      { modal: true },
      "Yes, continue",
      "Not yet",
    );
    if (choice === "Not yet") continue;
    if (choice !== "Yes, continue") return false;

    const stillHasMarkers = await fileHasConflictMarkers(repoRoot, file);
    if (stillHasMarkers) {
      vscode.window.showErrorMessage(
        `"${file}" still has conflict markers — resolve them before continuing.`,
      );
      continue;
    }

    await runGit(["add", file], repoRoot, operation.log);
    return true;
  }
}

async function reloadOpenDocuments(
  repoRoot: string,
  file: string,
  documents: readonly vscode.TextDocument[],
): Promise<void> {
  for (const document of documents) {
    await reloadDocumentFromDisk(repoRoot, file, document);
  }
}

async function resolveConflict(
  repoRoot: string,
  file: string,
  documents: readonly vscode.TextDocument[],
  operation: LongRunningOperation,
): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    `"${file}" has a conflicting change.`,
    { modal: true },
    "Keep mine",
    "Keep theirs",
    "Open to resolve manually",
  );

  if (choice === "Keep mine" || choice === "Keep theirs") {
    // During a rebase git swaps the sides: `--ours` is the upstream branch we
    // are replaying onto (the remote edit) and `--theirs` is the user's own
    // commit being replayed.
    const flag = choice === "Keep mine" ? "--theirs" : "--ours";
    await runGit(["checkout", flag, "--", file], repoRoot, operation.log);
    await runGit(["add", file], repoRoot, operation.log);
    await reloadOpenDocuments(repoRoot, file, documents);
    return;
  }

  if (choice === "Open to resolve manually") {
    await vscode.commands.executeCommand(
      "vscode.open",
      vscode.Uri.file(pathStyleFor(repoRoot, file).join(repoRoot, file)),
    );
    if (!(await waitForManualResolution(repoRoot, file, operation))) {
      throw new Error(SYNC_CANCELLED_MESSAGE);
    }
    await reloadOpenDocuments(repoRoot, file, documents);
    return;
  }

  // Dismissed (Escape / click-away / Cancel).
  throw new Error(SYNC_CANCELLED_MESSAGE);
}

/** Resolves every conflicted file and continues the rebase until it finishes.
 * Throws on cancel or after too many failed `rebase --continue` attempts; the
 * caller is responsible for aborting the rebase. */
export async function resolveRebaseConflicts(
  repoRoot: string,
  documents: readonly vscode.TextDocument[],
  operation: LongRunningOperation,
): Promise<void> {
  let continueFailures = 0;
  for (;;) {
    const conflicts = await getConflictedFiles(repoRoot, operation);
    for (const file of conflicts) {
      operation.report(`Resolving conflict in ${file}…`);
      await resolveConflict(repoRoot, file, documents, operation);
    }

    try {
      await runGit(["rebase", "--continue"], repoRoot, operation.log);
    } catch (err) {
      // rebase --continue failed (e.g. a file was re-marked resolved
      // incorrectly) — retry a few times, then give up.
      continueFailures += 1;
      if (continueFailures >= MAX_REBASE_CONTINUE_FAILURES) {
        throw new Error(
          `Could not continue the rebase after ${MAX_REBASE_CONTINUE_FAILURES} attempts (${errMessage(err).trim()}). Sync cancelled; your commit is still local`,
          { cause: err },
        );
      }
      continue;
    }

    if (!(await isRebaseInProgress(repoRoot))) return;
    // Rebase replayed another commit that also conflicted — loop again.
  }
}

/**
 * Stash any remaining working-tree changes (files we did NOT just commit) so
 * that `git pull --rebase` can proceed — it refuses when there are unstaged
 * changes anywhere in the tree.  Returns true when a stash was actually
 * created so the caller knows to pop it afterwards.
 */
async function stashDirtyWorkingTree(
  repoRoot: string,
  operation: LongRunningOperation,
): Promise<boolean> {
  const out = await runGit(
    ["stash", "push", "--include-untracked", "-m", "git-sync-temp-stash"],
    repoRoot,
    operation.log,
  );
  // "No local changes to save" → nothing was stashed.
  return !/No local changes to save/i.test(out);
}

export async function pullRebaseWithConflictLoop(
  repoRoot: string,
  documents: readonly vscode.TextDocument[],
  operation: LongRunningOperation,
  restoreWarning = "Couldn't restore some local changes automatically. Your changes are still saved safely.",
): Promise<void> {
  // Stash any dirty files that aren't part of this commit so that
  // `git pull --rebase` doesn't refuse with "unstaged changes" errors.
  const stashed = await stashDirtyWorkingTree(repoRoot, operation);

  try {
    try {
      operation.report("Checking remote changes…");
      await runGit(["pull", "--rebase"], repoRoot, operation.log);
      return;
    } catch (err) {
      // A failed pull isn't necessarily a conflict — it could be a network
      // outage, an auth failure, or anything else `git pull` can fail on. Only
      // enter the conflict loop if git actually left the repo mid-rebase with
      // conflicted files; otherwise rethrow so the caller's catch surfaces the
      // real error instead of spinning forever with nothing to resolve.
      const [conflicts, rebasing] = await Promise.all([
        getConflictedFiles(repoRoot, operation),
        isRebaseInProgress(repoRoot),
      ]);
      if (conflicts.length === 0 && !rebasing) {
        throw err;
      }
    }

    try {
      await resolveRebaseConflicts(repoRoot, documents, operation);
    } catch (err) {
      // Abort before the stash is popped below: popping onto a half-applied
      // rebase would conflict, and a rebase left behind blocks every later run.
      try {
        await runGit(["rebase", "--abort"], repoRoot, operation.log);
      } catch (abortErr) {
        operation.log(`rebase --abort failed: ${errMessage(abortErr)}`);
      }
      throw err;
    }
  } finally {
    // Always restore the stash even if pull or conflict resolution threw.
    if (stashed) {
      try {
        operation.report("Restoring local changes…");
        await runGit(["stash", "pop"], repoRoot, operation.log);
      } catch {
        // stash pop can fail if the pop itself conflicts — record the plain
        // recovery plan and surface a warning so Home offers retry/keep/park.
        setShareRecovery(repoRoot, buildRecoveryPlan("stash"));
        operation.warning(restoreWarning);
      }
    }
  }
}

/**
 * Terminal success of a user-triggered "Save to Git" only needs a toast
 * when it can offer a follow-up action — reuses the same `getRepositoryFileUrl`
 * helper behind the "Copy file URL" command. No remote/hosting URL available
 * (e.g. no git remote) means nothing actionable to offer, so the status-bar
 * checkmark set above is left as the only feedback.
 */
async function notifyGitSyncSuccess(
  document: vscode.TextDocument,
): Promise<void> {
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const fileUrl = workspaceFolder
    ? await getRepositoryFileUrl(document.uri, workspaceFolder)
    : null;
  if (!fileUrl) return;

  const openLabel = "Open on GitHub";
  const choice = await showSuccessWithActions("Saved to Git", openLabel);
  if (choice === openLabel) {
    await vscode.env.openExternal(vscode.Uri.parse(fileUrl));
  }
}

/**
 * Repo roots with a sync currently in flight. `git stash`/`rebase --continue`
 * mutate whole-repo state, so two overlapping `runGitSync` calls against the
 * same repo (e.g. the user re-triggers "Save to Git" while a previous run is
 * still waiting on a conflict-resolution prompt, which doesn't block the
 * rest of the UI) can interleave and corrupt that shared state. Guarded per
 * repo root rather than per file so two different files in the same repo
 * can't race each other either.
 */
const activeSyncRepos = new Set<string>();

/** Per-repo sync lock shared with the Flow Home Share operations. */
export function tryLockSyncRepo(repoRoot: string): boolean {
  if (activeSyncRepos.has(repoRoot)) return false;
  activeSyncRepos.add(repoRoot);
  return true;
}

export function unlockSyncRepo(repoRoot: string): void {
  activeSyncRepos.delete(repoRoot);
}

export async function runGitSync(options: GitSyncOptions): Promise<void> {
  const { document, commitMessage } = options;
  const operation = startLongRunningOperation({
    title: "Save to Git",
    statusMessage: "Git: Saving document…",
    scope: LOG_SCOPE,
  });

  try {
    await document.save();

    const filePath = document.uri.fsPath;
    operation.report("Git: Checking repository…");
    const { repo, repoRoot } = await getGitRepo(filePath);
    if (!repo) {
      operation.failure(
        new Error("This file is not inside a Git repository."),
        "Git sync failed",
      );
      return;
    }

    if (activeSyncRepos.has(repoRoot)) {
      operation.log(`Sync already in progress for ${repoRoot}`);
      operation.warning(
        "Git sync is already running for this repository — please wait for it to finish.",
      );
      return;
    }
    activeSyncRepos.add(repoRoot);

    try {
      if (await isRebaseInProgress(repoRoot)) {
        throw new Error(
          "A previous update didn't finish. Finish it or put things back from Flow Home, then try again.",
        );
      }

      const relPath = repoRelativePath(repoRoot, filePath);

      operation.report("Git: Staging changes…");
      await runGit(["add", relPath], repoRoot, operation.log);
      // Only the currently open file is staged, so "nothing staged" just
      // means this file has no pending edits — it does NOT mean there's
      // nothing to sync. A previous run may have committed locally and then
      // failed to push (network blip, auth expiry); skip the commit but
      // still fall through to pull/push so that stranded local commit gets
      // pushed on retry instead of the button silently no-oping forever.
      if (await hasStagedChanges(repoRoot, [relPath], operation)) {
        operation.report("Git: Creating commit…");
        await tryCommit(repoRoot, commitMessage, operation);
      }

      operation.report("Git: Connecting to remote…");
      await pullRebaseWithConflictLoop(repoRoot, [document], operation);

      operation.report("Git: Pushing…");
      await runGit(["push"], repoRoot, operation.log);

      operation.flash("Saved to Git");
    } finally {
      activeSyncRepos.delete(repoRoot);
    }

    // After the lock is released: an unanswered toast must not block the next
    // sync, so it is neither awaited here nor allowed to reject unhandled.
    void notifyGitSyncSuccess(document).catch((err) =>
      logError(LOG_SCOPE, `Success notification failed: ${errMessage(err)}`, {
        toast: false,
      }),
    );
  } catch (err) {
    operation.failure(err, "Git sync failed");
  } finally {
    operation.dispose();
  }
}

/**
 * runGitSync with the shared long-running-operation feedback. Kept as the
 * editor-facing name; the status bar, output log and terminal toast are owned
 * by `runGitSync`.
 */
export async function runGitSyncWithStatus(
  document: vscode.TextDocument,
  commitMessage: string,
): Promise<void> {
  await runGitSync({ document, commitMessage });
}
