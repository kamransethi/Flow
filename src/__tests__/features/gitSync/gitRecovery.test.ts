import {
  buildRecoveryPlan,
  classifyGitFailure,
  evaluateUndoShareSafety,
  GIT_RECOVERY_KINDS,
  RESTORE_UNDO_COPY,
} from "../../../features/gitSync/gitRecovery";

describe("classifyGitFailure", () => {
  it.each([
    ["A rebase from an earlier sync is still in progress", "rebase"],
    ["error: could not restore stash pop", "stash"],
    ["remote: error: protected branch hook declined", "protected"],
    ["remote: error: GH006: pre-receive hook declined", "policy"],
    [
      "fatal: Authentication failed for 'https://example.test/repo'",
      "credentials",
    ],
    ["fatal: terminal prompts disabled", "credentials"],
    ["fatal: The current branch main has no upstream branch", "noUpstream"],
    ["fatal: You are not currently on a branch.", "detached"],
    ["fatal: No configured push destination.", "noRemote"],
    ["fatal: unable to access: Could not resolve host", "offline"],
    ["something unexpected", "other"],
  ] as const)("maps %s → %s", (raw, kind) => {
    expect(classifyGitFailure(raw)).toBe(kind);
  });
});

describe("buildRecoveryPlan", () => {
  it("gives every kind a plain sentence, safe text, recommended button and escape hatch", () => {
    for (const kind of GIT_RECOVERY_KINDS) {
      const plan = buildRecoveryPlan(kind);
      expect(plan.title.length).toBeGreaterThan(0);
      expect(plan.safeText.length).toBeGreaterThan(0);
      expect(plan.recommended.label.length).toBeGreaterThan(0);
      expect(plan.escape.label.length).toBeGreaterThan(0);
    }
  });

  it("offers finish / put things back for a leftover update", () => {
    const plan = buildRecoveryPlan("rebase");
    expect(plan.recommended).toEqual({
      action: "continueRebase",
      label: "Finish the update",
    });
    expect(plan.escape).toEqual({
      action: "abortRebase",
      label: "Put things back",
    });
  });

  it("offers retry / keep both / park for saved local changes", () => {
    const plan = buildRecoveryPlan("stash");
    expect(plan.recommended.action).toBe("retryStash");
    expect(plan.extra).toEqual({
      action: "keepBoth",
      label: "Keep both copies",
    });
    expect(plan.escape).toEqual({
      action: "parkStash",
      label: "Leave them saved for now",
    });
  });
});

describe("evaluateUndoShareSafety", () => {
  const safe = {
    healthy: true,
    conflict: false,
    detached: false,
    unsharedFiles: 0,
    ahead: 0,
    behind: 0,
    lastOwn: true,
  };

  it("is safe when own latest share is current and the tree is clean", () => {
    expect(evaluateUndoShareSafety(safe)).toEqual({ safe: true });
  });

  it.each([
    [{ behind: 1 }, RESTORE_UNDO_COPY.unsafeUndo.notLatest],
    [{ lastOwn: false }, RESTORE_UNDO_COPY.unsafeUndo.notOwn],
    [{ unsharedFiles: 1 }, RESTORE_UNDO_COPY.unsafeUndo.localPending],
    [{ ahead: 1 }, RESTORE_UNDO_COPY.unsafeUndo.localPending],
    [{ conflict: true }, RESTORE_UNDO_COPY.unsafeUndo.conflict],
    [{ detached: true }, RESTORE_UNDO_COPY.unsafeUndo.unavailable],
    [{ healthy: false }, RESTORE_UNDO_COPY.unsafeUndo.unavailable],
  ] as const)("explains %o plainly", (over, reason) => {
    expect(evaluateUndoShareSafety({ ...safe, ...over })).toEqual({
      safe: false,
      reason,
    });
  });
});
