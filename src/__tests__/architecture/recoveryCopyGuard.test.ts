/** @jest-environment node */
/**
 * Copy guard for spec 244: restore, undo and recovery copy must not contain
 * terminal instructions or Git vocabulary. Also fails on injected violations
 * and checks the source modules carry no banned surface strings.
 */
import * as fs from "fs";
import * as path from "path";
import {
  buildRecoveryPlan,
  GIT_RECOVERY_KINDS,
} from "../../features/gitSync/gitRecovery";
import { RESTORE_UNDO_COPY } from "../../shared/restoreCopy";

const root = path.resolve(__dirname, "../../..");

const BANNED =
  /\b(terminal|command line|shell|git|rebase|stash|push|pull|commit|branch|merge|checkout|reset|upstream|remote|repository|repo|credentials|force[- ]push|origin|HEAD|diff)\b|`/i;

function recoveryCopy(): string[] {
  const out: string[] = [];
  for (const kind of GIT_RECOVERY_KINDS) {
    const plan = buildRecoveryPlan(kind);
    out.push(
      plan.title,
      plan.safeText,
      plan.recommended.label,
      plan.escape.label,
      ...(plan.extra ? [plan.extra.label] : []),
    );
  }
  out.push(
    RESTORE_UNDO_COPY.restoreLabel,
    RESTORE_UNDO_COPY.restoring,
    RESTORE_UNDO_COPY.restoredNotice,
    RESTORE_UNDO_COPY.undoLabel,
    RESTORE_UNDO_COPY.undoneNotice,
    RESTORE_UNDO_COPY.undoShareLabel,
    RESTORE_UNDO_COPY.undoShareReady,
    RESTORE_UNDO_COPY.restoringShare,
    RESTORE_UNDO_COPY.restorePastLabel,
    RESTORE_UNDO_COPY.askForHelp,
    RESTORE_UNDO_COPY.emptyVersion,
    RESTORE_UNDO_COPY.restoreFailed,
    RESTORE_UNDO_COPY.undoShareFailed,
    RESTORE_UNDO_COPY.busy,
    ...Object.values(RESTORE_UNDO_COPY.unsafeUndo),
  );
  return out;
}

function violations(strings: string[]): string[] {
  return strings.filter((text) => BANNED.test(text));
}

describe("restore/undo/recovery copy guard", () => {
  it("has no terminal instructions or Git vocabulary in any surface copy", () => {
    expect(violations(recoveryCopy())).toEqual([]);
  });

  it("catches a terminal or Git instruction if one is introduced", () => {
    expect(
      violations([
        "Run `git rebase --abort` in a terminal.",
        "Open a terminal and check the branch.",
        "Your work is saved on this device.",
      ]),
    ).toEqual([
      "Run `git rebase --abort` in a terminal.",
      "Open a terminal and check the branch.",
    ]);
  });

  it("uses the shared plain labels in the history and Share surfaces", () => {
    const history = fs.readFileSync(
      path.join(root, "src/webview/features/inspector/historyView.ts"),
      "utf8",
    );
    const share = fs.readFileSync(
      path.join(root, "src/webview/home-panel/ShareCard.tsx"),
      "utf8",
    );
    expect(history).toContain("RESTORE_UNDO_COPY.restoreLabel");
    expect(share).toContain("RESTORE_UNDO_COPY.undoShareLabel");
    expect(share).toContain("RESTORE_UNDO_COPY.restorePastLabel");
  });
});
