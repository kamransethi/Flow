import {
  buildShareModel,
  relativeShareTime,
  type ShareModelInput,
} from "../../../features/home/homeShareModel";
import { createActionRegistry } from "../../../features/home/homeRows";

const NOW = Date.parse("2026-12-28T18:00:00Z");

function input(over: Partial<ShareModelInput> = {}): ShareModelInput {
  return {
    workspaceLabel: "Main workspace",
    state: "ok",
    repoRoot: "/ws",
    files: [],
    ahead: 0,
    behind: 0,
    conflict: false,
    offline: false,
    arrivals: [],
    lastCommit: null,
    ...over,
  };
}

function build(over: Partial<ShareModelInput> = {}, now = NOW) {
  const registry = createActionRegistry();
  const model = buildShareModel(input(over), registry, now);
  if (!model) throw new Error("expected a share model");
  return { model, registry };
}

describe("buildShareModel — the five strip states", () => {
  it("up to date", () => {
    const { model } = build();
    expect(model.kind).toBe("upToDate");
    expect(model.statusText).toBe("Up to date");
    expect(model.tone).toBe("ok");
    expect(model.changesCount).toBe(0);
    expect(model.updatesCount).toBe(0);
    expect(model.canGetLatest).toBe(false);
    expect(model.canShare).toBe(false);
  });

  it("changes not shared counts listed files plus earlier local changes", () => {
    const { model } = build({
      files: [
        { path: "Website Redesign.md", kind: "edited" },
        { path: "Team Handbook.md", kind: "new" },
      ],
      ahead: 1,
    });
    expect(model.kind).toBe("changes");
    expect(model.statusText).toBe("3 changes not shared");
    expect(model.tone).toBe("info");
    expect(model.changesCount).toBe(3);
    expect(model.canShare).toBe(true);
    expect(model.canGetLatest).toBe(false);
  });

  it("team updates waiting", () => {
    const { model } = build({ behind: 2 });
    expect(model.kind).toBe("updates");
    expect(model.statusText).toBe("2 team updates waiting");
    expect(model.updatesCount).toBe(2);
    expect(model.canGetLatest).toBe(true);
    expect(model.canShare).toBe(false);
  });

  it("both to share and updates waiting", () => {
    const { model } = build({
      files: [
        { path: "Q1 Roadmap.md", kind: "edited" },
        { path: "Launch Checklist.md", kind: "new" },
      ],
      behind: 2,
    });
    expect(model.kind).toBe("both");
    expect(model.statusText).toBe("2 to share + 2 updates waiting");
    expect(model.tone).toBe("warn");
    expect(model.changesCount).toBe(2);
    expect(model.updatesCount).toBe(2);
    expect(model.canGetLatest).toBe(true);
    expect(model.canShare).toBe(true);
  });

  it("needs your decision when conflicted", () => {
    const { model, registry } = build({
      files: [{ path: "Team Handbook.md", kind: "edited" }],
      conflict: true,
    });
    expect(model.kind).toBe("decision");
    expect(model.statusText).toBe("Needs your decision");
    expect(model.tone).toBe("danger");
    expect(model.canGetLatest).toBe(false);
    expect(model.canShare).toBe(false);
    expect(model.resolveActionId).toBeDefined();
    expect(registry.get(model.resolveActionId!)?.command).toBe(
      "flow.home.share.resolve",
    );
  });
});

describe("buildShareModel — calm edge states", () => {
  it.each([
    ["noRepo", "Staying on this device", "Notes here stay on this device."],
    [
      "noRemote",
      "Sharing not set up yet",
      "Sharing isn't set up for this workspace yet.",
    ],
    [
      "noUpstream",
      "Sharing not set up yet",
      "This workspace isn't connected to a shared copy yet.",
    ],
  ] as const)("%s shows a plain note and no actions", (state, text, note) => {
    const { model } = build({ state, files: [], repoRoot: undefined });
    expect(model.kind).toBe(state);
    expect(model.statusText).toBe(text);
    expect(model.note).toBe(note);
    expect(model.canGetLatest).toBe(false);
    expect(model.canShare).toBe(false);
    expect(model.getLatestActionId).toBeUndefined();
    expect(model.saveActionId).toBeUndefined();
  });

  it("offline without work shows a calm offline state", () => {
    const { model } = build({ offline: true });
    expect(model.kind).toBe("offline");
    expect(model.statusText).toBe("Can't reach your team right now");
    expect(model.note).toContain("Your work is safe");
  });
});

describe("buildShareModel — card details", () => {
  it("lists changed files with titles, states and diff actions", () => {
    const { model, registry } = build({
      files: [
        { path: "Website Redesign.md", kind: "edited" },
        { path: "Q1 Roadmap.md", kind: "new" },
        { path: "Team Handbook.md", kind: "deleted" },
        { path: "assets/Launch Checklist.png", kind: "new" },
      ],
    });
    expect(model.files).toEqual([
      {
        path: "Website Redesign.md",
        title: "Website Redesign",
        state: "edited",
        actionId: "share:diff:Website Redesign.md",
      },
      {
        path: "Q1 Roadmap.md",
        title: "Q1 Roadmap",
        state: "new",
        actionId: "share:diff:Q1 Roadmap.md",
      },
      {
        path: "Team Handbook.md",
        title: "Team Handbook",
        state: "deleted",
        actionId: "share:diff:Team Handbook.md",
      },
      {
        path: "assets/Launch Checklist.png",
        title: "Launch Checklist.png",
        state: "new",
        actionId: "share:diff:assets/Launch Checklist.png",
      },
    ]);
    expect(registry.get("share:diff:Website Redesign.md")?.args).toEqual([
      expect.stringMatching(/Website Redesign\.md$/),
    ]);
  });

  it("maps arrivals with author", () => {
    const { model } = build({
      arrivals: [{ path: "Q1 Roadmap.md", author: "Sam" }],
    });
    expect(model.arrivals).toEqual([
      { path: "Q1 Roadmap.md", title: "Q1 Roadmap", by: "Sam" },
    ]);
  });

  it("formats the last shared line and suggests a message from titles", () => {
    const { model } = build({
      files: [
        { path: "Website Redesign.md", kind: "edited" },
        { path: "Q1 Roadmap.md", kind: "new" },
      ],
      lastCommit: { author: "Alex", date: "2026-12-28T16:00:00Z" },
    });
    expect(model.lastShared).toEqual({ by: "Alex", when: "2h ago" });
    expect(model.suggestedMessage).toBe("Update Website Redesign, Q1 Roadmap");
    expect(relativeShareTime("2026-12-28T17:59:40Z", NOW)).toBe("just now");
    expect(relativeShareTime("2026-12-27T18:00:00Z", NOW)).toBe("1d ago");
  });

  it("uses a neutral suggestion when only earlier changes are waiting", () => {
    const { model } = build({ ahead: 1 });
    expect(model.suggestedMessage).toBe("Share changes");
  });

  it("returns null without a workspace folder", () => {
    expect(buildShareModel(null, createActionRegistry())).toBeNull();
  });

  it("keeps Git vocabulary and raw errors off the surface copy", () => {
    const states = (
      ["ok", "noRepo", "noRemote", "noUpstream"] as const
    ).flatMap((state) =>
      ["", "conflict", "offline"].map((flag) => ({ state, flag })),
    );
    const banned =
      /\b(git|branch|commit|push|pull|rebase|stash|merge|remote|repo|repository|upstream|origin|fetch|ahead|behind)\b/i;
    for (const { state, flag } of states) {
      const { model } = build({
        state,
        conflict: flag === "conflict",
        offline: flag === "offline",
        files: [{ path: "Website Redesign.md", kind: "edited" }],
        ahead: 2,
        behind: 1,
        arrivals: [{ path: "Q1 Roadmap.md", author: "Sam" }],
        lastCommit: { author: "Alex", date: "2026-12-28T16:00:00Z" },
      });
      const copy = [
        model.statusText,
        model.note ?? "",
        model.getDisabledReason ?? "",
        model.saveDisabledReason ?? "",
        model.suggestedMessage,
        model.lastShared?.when ?? "",
      ].join(" ");
      expect(copy).not.toMatch(banned);
    }
  });
});

describe("buildShareModel — recovery and undo last share", () => {
  it("exposes a plain recovery plan for a leftover update", () => {
    const { model, registry } = build({
      conflict: true,
      recovery: {
        kind: "rebase",
        title: "A previous team update didn't finish.",
        safeText: "Your work is saved on this device.",
        recommended: { action: "continueRebase", label: "Finish the update" },
        escape: { action: "abortRebase", label: "Put things back" },
      },
    });
    expect(model.recovery?.title).toBe("A previous team update didn't finish.");
    expect(model.recovery?.safeText).toBe("Your work is saved on this device.");
    expect(model.recovery?.recommendedLabel).toBe("Finish the update");
    expect(model.recovery?.escapeLabel).toBe("Put things back");
    expect(registry.get(model.recovery!.recommendedActionId!)?.command).toBe(
      "flow.home.share.recovery",
    );
    expect(registry.get(model.recovery!.recommendedActionId!)?.args).toEqual([
      "continueRebase",
    ]);
    expect(registry.get(model.recovery!.escapeActionId!)?.args).toEqual([
      "abortRebase",
    ]);
  });

  it("adds the keep-both extra button for saved local changes", () => {
    const { model } = build({
      recovery: {
        kind: "stash",
        title: "Some of your changes couldn't be put back yet.",
        safeText: "Your changes are still saved safely.",
        recommended: { action: "retryStash", label: "Try putting them back" },
        escape: { action: "parkStash", label: "Leave them saved for now" },
        extra: { action: "keepBoth", label: "Keep both copies" },
      },
    });
    expect(model.recovery?.extraLabel).toBe("Keep both copies");
    expect(model.recovery?.extraActionId).toBeDefined();
  });

  it.each([
    ["noRemote", "noRemote"],
    ["noUpstream", "noUpstream"],
    ["detached", "detached"],
  ] as const)(
    "gives %s a plain plan with a recommended button and escape hatch",
    (state, kind) => {
      const { model } = build({ state, files: [], repoRoot: undefined });
      expect(model.kind).toBe(state);
      expect(model.recovery?.kind).toBe(kind);
      expect(model.recovery?.recommendedLabel).toBeTruthy();
      expect(model.recovery?.escapeLabel).toBeTruthy();
    },
  );

  it("offers one-tap undo when the own latest share is safe to undo", () => {
    const { model, registry } = build({
      lastCommit: { author: "Alex", date: "2026-12-28T16:00:00Z" },
      undoSafe: true,
    });
    expect(model.undoLastShare).toEqual({
      canUndo: true,
      actionId: "share:undoLastShare",
    });
    expect(registry.get("share:undoLastShare")?.command).toBe(
      "flow.home.share.undoShare",
    );
  });

  it("explains plainly and offers restore when undo is unsafe", () => {
    const { model, registry } = build({
      lastCommit: { author: "Alex", date: "2026-12-28T16:00:00Z" },
      undoSafe: false,
      undoUnsafeReason: "New team changes arrived after your last share.",
    });
    expect(model.undoLastShare?.canUndo).toBe(false);
    expect(model.undoLastShare?.reason).toBe(
      "New team changes arrived after your last share.",
    );
    expect(model.undoLastShare?.restoreActionId).toBe("share:history");
    expect(registry.get("share:history")?.command).toBe(
      "flow.home.share.history",
    );
  });

  it("keeps recovery and undo copy free of Git vocabulary", () => {
    const banned =
      /\b(git|branch|commit|push|pull|rebase|stash|merge|remote|repo|repository|upstream|origin|fetch|ahead|behind|terminal)\b/i;
    const states = (["ok", "detached", "noRemote", "noUpstream"] as const).map(
      (state) => build({ state } as Partial<ShareModelInput>).model,
    );
    for (const model of states) {
      const copy = [
        model.recovery?.title ?? "",
        model.recovery?.safeText ?? "",
        model.recovery?.recommendedLabel ?? "",
        model.recovery?.escapeLabel ?? "",
        model.recovery?.extraLabel ?? "",
        model.undoLastShare?.reason ?? "",
      ].join(" ");
      expect(copy).not.toMatch(banned);
    }
  });
});
