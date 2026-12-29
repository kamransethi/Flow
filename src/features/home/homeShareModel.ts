/**
 * homeShareModel.ts: the pure Share card / status strip model for Flow Home
 * (spec 237). Turns local Git state into calm plain-English copy with no Git
 * vocabulary, and registers the actions the card can run.
 */

import type {
  HomeShareArrival,
  HomeShareKind,
  HomeShareModel,
  HomeTone,
} from "../../shared/payloads/homePayloads";
import { pathStyleFor } from "../../core/graph/pathStyle";
import type { ShareGitInfo } from "../gitSync/gitShareState";
import {
  buildRecoveryPlan,
  RESTORE_UNDO_COPY,
  type GitRecoveryPlan,
} from "../gitSync/gitRecovery";
import { registerCommand, type ActionRegistry } from "./homeRows";
import { HOME_SHARE_COMMANDS } from "./homeShareCommands";

export interface ShareModelInput extends ShareGitInfo {
  workspaceLabel: string;
}

const OFFLINE_NOTE =
  "Can't reach your team right now. Your work is safe here — try again when you're back online.";

export function shareFileTitle(path: string): string {
  const base = path.split("/").pop() ?? path;
  return /\.md$/i.test(base) ? base.replace(/\.md$/i, "") : base;
}

export function relativeShareTime(iso: string, now: number): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(time).toLocaleDateString();
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function buildShareModel(
  input: ShareModelInput | null,
  registry: ActionRegistry,
  now = Date.now(),
): HomeShareModel | null {
  if (!input) return null;
  const workspaceLabel = input.workspaceLabel || "Main workspace";
  const repoRoot = input.repoRoot;
  const normal = input.state === "ok";
  const files =
    normal && repoRoot
      ? input.files.map((file) => ({
          path: file.path,
          title: shareFileTitle(file.path),
          state: file.kind,
          actionId: registerCommand(
            registry,
            `share:diff:${file.path}`,
            HOME_SHARE_COMMANDS.diff,
            pathStyleFor(repoRoot, file.path).join(repoRoot, file.path),
          ),
        }))
      : [];
  const arrivals: HomeShareArrival[] = normal
    ? input.arrivals.map((arrival) => ({
        path: arrival.path,
        title: shareFileTitle(arrival.path),
        ...(arrival.author ? { by: arrival.author } : {}),
      }))
    : [];
  const changesCount = normal ? files.length + input.ahead : 0;
  const updatesCount = normal ? input.behind : 0;
  const conflict = normal && input.conflict;
  const offline = normal && input.offline;
  const hasWork = changesCount > 0 || updatesCount > 0;

  let kind: HomeShareKind;
  let tone: HomeTone;
  let statusText: string;
  let note: string | undefined;

  if (input.state === "noRepo") {
    kind = "noRepo";
    tone = "muted";
    statusText = "Staying on this device";
    note = "Notes here stay on this device.";
  } else if (input.state === "noRemote") {
    kind = "noRemote";
    tone = "muted";
    statusText = "Sharing not set up yet";
    note = "Sharing isn't set up for this workspace yet.";
  } else if (input.state === "noUpstream") {
    kind = "noUpstream";
    tone = "muted";
    statusText = "Sharing not set up yet";
    note = "This workspace isn't connected to a shared copy yet.";
  } else if (input.state === "detached") {
    kind = "detached";
    tone = "warn";
    statusText = "Sharing needs a check";
    note = "Flow isn't sure which shared copy this workspace belongs to.";
  } else if (conflict) {
    kind = "decision";
    tone = "danger";
    statusText = "Needs your decision";
    note = "Some changes need your choice before they can be shared.";
  } else if (offline && !hasWork) {
    kind = "offline";
    tone = "warn";
    statusText = "Can't reach your team right now";
    note = OFFLINE_NOTE;
  } else {
    if (offline) note = OFFLINE_NOTE;
    if (changesCount > 0 && updatesCount > 0) {
      kind = "both";
      tone = "warn";
      statusText = `${changesCount} to share + ${updatesCount} updates waiting`;
    } else if (changesCount > 0) {
      kind = "changes";
      tone = "info";
      statusText = `${plural(changesCount, "change")} not shared`;
    } else if (updatesCount > 0) {
      kind = "updates";
      tone = "info";
      statusText = `${plural(updatesCount, "team update")} waiting`;
    } else {
      kind = "upToDate";
      tone = "ok";
      statusText = "Up to date";
    }
  }

  const canGetLatest = normal && !conflict && !offline && updatesCount > 0;
  const canShare = normal && !conflict && !offline && changesCount > 0;
  const edgeReason =
    input.state === "noRepo"
      ? "Notes here stay on this device."
      : input.state === "noRemote" || input.state === "noUpstream"
        ? "Sharing isn't set up for this workspace yet."
        : undefined;
  const blockedReason = conflict
    ? "Finish the choice above first."
    : offline
      ? "Can't reach your team right now."
      : edgeReason;
  const getDisabledReason = canGetLatest
    ? undefined
    : (blockedReason ?? "Nothing new from your team yet.");
  const saveDisabledReason = canShare
    ? undefined
    : (blockedReason ?? "Nothing to share right now.");

  const titles = files.map((file) => file.title).filter(Boolean);
  const suggestedMessage =
    titles.length > 0 ? `Update ${titles.join(", ")}` : "Share changes";
  const lastShared = input.lastCommit
    ? {
        by: input.lastCommit.author,
        when: relativeShareTime(input.lastCommit.date, now),
      }
    : undefined;

  const model: HomeShareModel = {
    kind,
    tone,
    statusText,
    workspaceLabel,
    files,
    changesCount,
    updatesCount,
    arrivals,
    canGetLatest,
    canShare,
    getDisabledReason,
    saveDisabledReason,
    suggestedMessage,
  };
  if (note) model.note = note;
  if (offline) model.offline = true;
  if (lastShared && normal) model.lastShared = lastShared;
  if (normal) {
    model.getLatestActionId = registerCommand(
      registry,
      "share:getLatest",
      HOME_SHARE_COMMANDS.getLatest,
    );
    model.saveActionId = registerCommand(
      registry,
      "share:save",
      HOME_SHARE_COMMANDS.save,
    );
    model.historyActionId = registerCommand(
      registry,
      "share:history",
      HOME_SHARE_COMMANDS.history,
    );
    if (conflict) {
      model.resolveActionId = registerCommand(
        registry,
        "share:resolve",
        HOME_SHARE_COMMANDS.resolve,
      );
    }
  }
  const plan: GitRecoveryPlan | null = (() => {
    if (input.recovery) return input.recovery;
    if (input.state === "detached") return buildRecoveryPlan("detached");
    if (input.state === "noRemote") return buildRecoveryPlan("noRemote");
    if (input.state === "noUpstream") return buildRecoveryPlan("noUpstream");
    return null;
  })();
  if (plan) {
    const recoveryAction = (action: string, label: string) => ({
      actionId: registerCommand(
        registry,
        `share:recovery:${action}`,
        HOME_SHARE_COMMANDS.recovery,
        action,
      ),
      label,
    });
    const recommended = recoveryAction(
      plan.recommended.action,
      plan.recommended.label,
    );
    const escape = recoveryAction(plan.escape.action, plan.escape.label);
    model.recovery = {
      kind: plan.kind,
      title: plan.title,
      safeText: plan.safeText,
      recommendedLabel: recommended.label,
      recommendedActionId: recommended.actionId,
      escapeLabel: escape.label,
      escapeActionId: escape.actionId,
    };
    if (plan.extra) {
      const extra = recoveryAction(plan.extra.action, plan.extra.label);
      model.recovery.extraLabel = extra.label;
      model.recovery.extraActionId = extra.actionId;
    }
  }
  if (normal && input.lastCommit) {
    const reason = input.conflict
      ? RESTORE_UNDO_COPY.unsafeUndo.conflict
      : input.undoSafe
        ? undefined
        : (input.undoUnsafeReason ?? RESTORE_UNDO_COPY.unsafeUndo.unavailable);
    model.undoLastShare = reason
      ? {
          canUndo: false,
          reason,
          restoreActionId: model.historyActionId,
        }
      : {
          canUndo: true,
          actionId: registerCommand(
            registry,
            "share:undoLastShare",
            HOME_SHARE_COMMANDS.undoShare,
          ),
        };
  }
  return model;
}
