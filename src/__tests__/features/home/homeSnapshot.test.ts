import {
  buildHomeSnapshot,
  type HomeSources,
} from "../../../features/home/homeSnapshot";
import type { ShareModelInput } from "../../../features/home/homeShareModel";
import type { LinkIssue } from "../../../core/graph/linkHealthModel";

function share(over: Partial<ShareModelInput> = {}): ShareModelInput {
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

const issue = (
  target: string,
  kind: LinkIssue["kind"] = "broken",
): LinkIssue => ({
  workspacePath: "/ws",
  file: "a.md",
  line: 1,
  target,
  text: "",
  linkType: "wikilink",
  kind,
  reason: kind === "broken" ? "unresolved-wikilink" : "ambiguous-wikilink",
  candidates: [],
});

function sources(over: Partial<HomeSources> = {}): HomeSources {
  return {
    hasFolder: true,
    shareEnabled: true,
    note: {
      kind: "note",
      note: {
        workspacePath: "/ws",
        path: "a.md",
        title: "a",
        folder: "",
        tags: [],
      },
      graphKind: "ok",
      backlinks: [],
      outgoing: [],
      taggedNotes: [],
      issues: [],
      writing: {
        note: { fileName: "a.md", words: 1, characters: 1, readingTime: 1 },
        spellCheckEnabled: true,
        spellCheckLanguage: "en-US",
        userDictionaryCount: 0,
        markdownValidationEnabled: true,
        markdownProblems: 0,
        skill: "current",
        skillName: "flow-markdown",
        skillLabel: "Markdown skill",
      },
      ignored: false,
    },
    workspace: {
      totals: { notes: 12, links: 3, orphans: 0 },
      scopeLabel: "Whole workspace",
      issues: [],
      backlinkCounts: {},
      orphans: [],
      recent: [],
    },
    share: null,
    setup: {
      hasWorkspace: true,
      graph: {
        hasWorkspace: true,
        indexerEnabled: true,
        progress: { phase: "ready", indexDone: 12, indexTotal: 12 },
        noteCount: 12,
      },
      integrations: { git: undefined },
      plugins: [],
      readPluginInstallState: () => undefined,
      skills: { markdown: "current", presentation: "current" },
      getStarted: { dismissed: true, walkthroughOpened: true },
    },
    graphStatus: { phase: "ready" },
    logSeverity: "none",
    ...over,
  };
}

describe("buildHomeSnapshot", () => {
  it("omits all share-derived Home signals when sharing is disabled", () => {
    const { snapshot } = buildHomeSnapshot(
      sources({
        shareEnabled: false,
        share: share({
          files: [{ path: "Q1 Roadmap.md", kind: "edited" }],
          conflict: true,
          offline: true,
        }),
        graphStatus: { phase: "error", errorMessage: "disk full" },
      }),
    );

    expect(snapshot.share).toBeNull();
    expect(snapshot.left.attention.map((item) => item.id)).toEqual([
      "index:error",
    ]);
    expect(snapshot.left.badge).toBe(1);
  });

  it("builds the one-column left panel with header, create and health actions", () => {
    const { snapshot, actions } = buildHomeSnapshot(sources());
    expect(snapshot.left.header.newNoteActionId).toBe("newNote");
    expect(snapshot.left.header.overflow.map((a) => a.label)).toEqual([
      "Skills library",
      "Get started",
      "Settings",
      "Show log",
    ]);
    expect(snapshot.left.create.fromTemplateActionId).toBe("fromTemplate");
    expect(snapshot.left.health?.quickScanActionId).toBe("quickScan");
    for (const id of [
      snapshot.settingsActionId,
      snapshot.showLogActionId,
      snapshot.left.header.newNoteActionId,
      snapshot.left.create.fromTemplateActionId,
      snapshot.left.health?.rebuildActionId ?? "",
      ...snapshot.left.header.overflow.map((a) => a.actionId),
    ]) {
      expect(actions.has(id)).toBe(true);
    }
  });

  it("maps broken/ambiguous link issues to open-note attention items and never orphans/placeholders", () => {
    const base = sources();
    base.workspace = {
      ...base.workspace!,
      issues: [issue("x"), issue("dup", "ambiguous"), issue("tbd")],
      orphans: [{ workspacePath: "/ws", path: "lonely.md", title: "Lonely" }],
    };
    const { snapshot, actions } = buildHomeSnapshot(base);
    const attention = snapshot.left.attention;
    expect(attention.map((a) => a.problem)).toEqual([
      "1 broken link in a.md",
      "1 ambiguous link in a.md",
    ]);
    expect(attention.every((a) => a.actionLabel === "Open note")).toBe(true);
    expect(attention.some((a) => a.problem.includes("orphan"))).toBe(false);
    expect(attention.some((a) => a.problem.includes("placeholder"))).toBe(
      false,
    );
    for (const a of attention) expect(actions.has(a.actionId)).toBe(true);
  });

  it("adds share decision, offline and index error to attention", () => {
    const base = sources({
      share: share({
        files: [{ path: "Website Redesign.md", kind: "edited" }],
        conflict: true,
      }),
      graphStatus: { phase: "error", errorMessage: "disk full" },
    });
    const { snapshot } = buildHomeSnapshot(base);
    expect(snapshot.left.attention.map((a) => a.id)).toEqual([
      "share:decision",
      "index:error",
    ]);
    const offline = buildHomeSnapshot(
      sources({ share: share({ offline: true }) }),
    ).snapshot;
    expect(offline.left.attention[0]).toMatchObject({
      id: "share:offline",
      actionLabel: "Try again",
    });
  });

  it("treats offline with pending changes as a failed share for attention and badge", () => {
    const { snapshot } = buildHomeSnapshot(
      sources({
        share: share({
          files: [{ path: "Q1 Roadmap.md", kind: "edited" }],
          offline: true,
        }),
      }),
    );
    expect(snapshot.share?.offline).toBe(true);
    expect(snapshot.left.badge).toBe(1);
    expect(snapshot.left.attention[0]).toMatchObject({ id: "share:offline" });
  });

  it("keeps the badge interrupt-only (decision, failed share, index error)", () => {
    expect(buildHomeSnapshot(sources()).snapshot.left.badge).toBe(0);
    const unshared = buildHomeSnapshot(
      sources({
        share: share({
          files: [{ path: "Q1 Roadmap.md", kind: "new" }],
          behind: 2,
        }),
      }),
    ).snapshot;
    expect(unshared.left.badge).toBe(0);
    expect(
      buildHomeSnapshot(sources({ share: share({ conflict: true }) })).snapshot
        .left.badge,
    ).toBe(1);
    expect(
      buildHomeSnapshot(sources({ share: share({ offline: true }) })).snapshot
        .left.badge,
    ).toBe(1);
    expect(
      buildHomeSnapshot(sources({ graphStatus: { phase: "error" } })).snapshot
        .left.badge,
    ).toBe(1);
  });

  it("limits Continue to 5 recent notes and copies the open note's links", () => {
    const base = sources();
    base.workspace = {
      ...base.workspace!,
      recent: Array.from({ length: 7 }, (_, i) => ({
        workspacePath: "/ws",
        path: `r${i}.md`,
        title: `R${i}`,
      })),
    };
    base.note.backlinks = [{ workspacePath: "/ws", path: "b.md", title: "B" }];
    const { snapshot } = buildHomeSnapshot(base);
    expect(snapshot.left.recent).toHaveLength(5);
    expect(snapshot.left.thisNote?.linkedFrom.map((r) => r.title)).toEqual([
      "B",
    ]);
  });

  it("derives the designed states (no folder, empty folder, restricted, outside, indexing, index error)", () => {
    const kind = (s: HomeSources) => buildHomeSnapshot(s).snapshot.left.state;
    expect(kind(sources({ hasFolder: false, workspace: null }))?.kind).toBe(
      "noFolder",
    );
    const empty = sources();
    empty.workspace = {
      ...empty.workspace!,
      totals: { notes: 0, links: 0, orphans: 0 },
    };
    expect(kind(empty)?.kind).toBe("emptyFolder");
    expect(kind(sources({ restricted: true }))?.kind).toBe("restricted");
    const outside = sources();
    outside.note = { ...outside.note, kind: "outside" };
    expect(kind(outside)?.kind).toBe("outside");
    expect(kind(sources({ graphStatus: { phase: "indexing" } }))?.kind).toBe(
      "indexing",
    );
    const err = kind(
      sources({ graphStatus: { phase: "error", errorMessage: "x" } }),
    );
    expect(err).toMatchObject({ kind: "indexError", actionLabel: "Show log" });
  });

  it("includes Get started only when the setup model has it", () => {
    const base = sources();
    base.setup = {
      ...base.setup,
      getStarted: { dismissed: false, walkthroughOpened: false },
    };
    expect(
      buildHomeSnapshot(base).snapshot.left.getStarted?.steps,
    ).toHaveLength(2);
    expect(
      buildHomeSnapshot(sources()).snapshot.left.getStarted,
    ).toBeUndefined();
  });
});
