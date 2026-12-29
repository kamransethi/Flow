/**
 * Pure recovery plans and plain copy for restore/undo and failed sharing
 * (spec 244). No VS Code API, no subprocess and no Git vocabulary: these
 * strings are shown to product people on the Share card and in Properties.
 */

import { RESTORE_UNDO_COPY } from "../../shared/restoreCopy";

export { RESTORE_UNDO_COPY };

export type GitRecoveryKind =
  | "rebase"
  | "stash"
  | "protected"
  | "noUpstream"
  | "detached"
  | "noRemote"
  | "credentials"
  | "policy"
  | "offline"
  | "other";

export const GIT_RECOVERY_KINDS: readonly GitRecoveryKind[] = [
  "rebase",
  "stash",
  "protected",
  "noUpstream",
  "detached",
  "noRemote",
  "credentials",
  "policy",
  "offline",
  "other",
];

export const GIT_RECOVERY_ACTIONS = [
  "continueRebase",
  "abortRebase",
  "retryStash",
  "keepBoth",
  "parkStash",
  "retry",
  "askForHelp",
  "dismiss",
] as const;

export type GitRecoveryAction = (typeof GIT_RECOVERY_ACTIONS)[number];

export interface GitRecoveryChoice {
  action: GitRecoveryAction;
  label: string;
}

export interface GitRecoveryPlan {
  kind: GitRecoveryKind;
  /** One plain sentence: what happened. */
  title: string;
  /** What is safe right now. */
  safeText: string;
  recommended: GitRecoveryChoice;
  escape: GitRecoveryChoice;
  extra?: GitRecoveryChoice;
}

const SAVED_HERE = "Your work is saved on this device.";

const PLANS: Record<GitRecoveryKind, Omit<GitRecoveryPlan, "kind">> = {
  rebase: {
    title: "A previous team update didn't finish.",
    safeText: SAVED_HERE,
    recommended: { action: "continueRebase", label: "Finish the update" },
    escape: { action: "abortRebase", label: "Put things back" },
  },
  stash: {
    title: "Some of your changes couldn't be put back yet.",
    safeText: "Your changes are still saved safely.",
    recommended: { action: "retryStash", label: "Try putting them back" },
    escape: { action: "parkStash", label: "Leave them saved for now" },
    extra: { action: "keepBoth", label: "Keep both copies" },
  },
  protected: {
    title:
      "Your changes are safe, but this shared copy doesn't allow saving to it directly.",
    safeText: SAVED_HERE,
    recommended: { action: "retry", label: "Try saving again" },
    escape: { action: "askForHelp", label: "Ask for help" },
  },
  noUpstream: {
    title: "This workspace isn't connected to a shared copy yet.",
    safeText: SAVED_HERE,
    recommended: { action: "retry", label: "Try again" },
    escape: { action: "askForHelp", label: "Ask for help" },
  },
  detached: {
    title: "Flow isn't sure which shared copy this workspace belongs to.",
    safeText: SAVED_HERE,
    recommended: { action: "askForHelp", label: "Ask for help" },
    escape: { action: "dismiss", label: "Not now" },
  },
  noRemote: {
    title: "This workspace isn't connected to a shared copy yet.",
    safeText: SAVED_HERE,
    recommended: { action: "askForHelp", label: "Ask for help" },
    escape: { action: "dismiss", label: "Not now" },
  },
  credentials: {
    title: "Your team connection needs to be renewed.",
    safeText: SAVED_HERE,
    recommended: { action: "retry", label: "Try again" },
    escape: { action: "askForHelp", label: "Ask for help" },
  },
  policy: {
    title: "Your changes are safe, but the shared copy turned them down.",
    safeText: SAVED_HERE,
    recommended: { action: "askForHelp", label: "Ask for help" },
    escape: { action: "dismiss", label: "Not now" },
  },
  offline: {
    title: "Can't reach your team right now.",
    safeText: SAVED_HERE,
    recommended: { action: "retry", label: "Try again" },
    escape: { action: "dismiss", label: "Not now" },
  },
  other: {
    title: "Something went wrong while sharing.",
    safeText: SAVED_HERE,
    recommended: { action: "retry", label: "Try again" },
    escape: { action: "askForHelp", label: "Ask for help" },
  },
};

export function buildRecoveryPlan(kind: GitRecoveryKind): GitRecoveryPlan {
  return { kind, ...PLANS[kind] };
}

/** Map a raw failure or blocked state to its plain recovery kind. */
export function classifyGitFailure(raw: string): GitRecoveryKind {
  const message = raw || "";
  if (
    /rebase.*in progress|rebase-merge|rebase-apply|some changes still need your decision|could not continue the rebase|rebase from an earlier sync/i.test(
      message,
    )
  ) {
    return "rebase";
  }
  if (/stash(ed)?\b|stash pop|git-sync-temp-stash/i.test(message)) {
    return "stash";
  }
  if (
    /detached head|not currently on a branch|you are not on a branch|HEAD \(no branch\)/i.test(
      message,
    )
  ) {
    return "detached";
  }
  if (/protected branch|branch protection/i.test(message)) {
    return "protected";
  }
  if (
    /pre-receive hook declined|push declined|policy|not allowed to push|repository rule|refusing to allow|GH006/i.test(
      message,
    )
  ) {
    return "policy";
  }
  if (
    /authentication failed|permission denied|could not read username|terminal prompts disabled|invalid username or password|expired|forbidden|\b401\b|\b403\b/i.test(
      message,
    )
  ) {
    return "credentials";
  }
  if (
    /no upstream|has no upstream|set-upstream|doesn't have an upstream/i.test(
      message,
    )
  ) {
    return "noUpstream";
  }
  if (
    /no remote|no configured push destination|does not appear to be a git repository|no such remote/i.test(
      message,
    )
  ) {
    return "noRemote";
  }
  if (
    /could not resolve host|unable to access|failed to connect|could not read from remote|network|timed out|can't reach/i.test(
      message,
    )
  ) {
    return "offline";
  }
  return "other";
}

export interface UndoShareSafetyInput {
  healthy: boolean;
  conflict: boolean;
  detached: boolean;
  unsharedFiles: number;
  ahead: number;
  behind: number;
  lastOwn: boolean;
}

export interface UndoShareSafety {
  safe: boolean;
  reason?: string;
}

/** Whether "Undo last share" is safe, with a plain reason when it is not. */
export function evaluateUndoShareSafety(
  input: UndoShareSafetyInput,
): UndoShareSafety {
  const reasons = RESTORE_UNDO_COPY.unsafeUndo;
  if (!input.healthy || input.detached) {
    return { safe: false, reason: reasons.unavailable };
  }
  if (input.conflict) return { safe: false, reason: reasons.conflict };
  if (input.unsharedFiles > 0 || input.ahead > 0) {
    return { safe: false, reason: reasons.localPending };
  }
  if (input.behind > 0) return { safe: false, reason: reasons.notLatest };
  if (!input.lastOwn) return { safe: false, reason: reasons.notOwn };
  return { safe: true };
}
