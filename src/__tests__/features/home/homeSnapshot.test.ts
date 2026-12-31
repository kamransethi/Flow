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
    skillsMarketplaceEnabled: true,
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
  it("omits Share and the Skills library entry when both flags are disabled", () => {
    const { snapshot, actions } = buildHomeSnapshot(
      sources({
        shareEnabled: false,
        skillsMarketplaceEnabled: false,
        share: share({
          files: [{ path: "Q1 Roadmap.md", kind: "edited" }],
          conflict: true,
          offline: true,
        }),
        graphStatus: { phase: "error", errorMessage: "disk full" },
      }),
    );

    expect(snapshot.share).toBeNull();
    expect(snapshot.left.header.overflow.map((a) => a.label)).toEqual([
      "Settings",
      "Show log",
    ]);
    expect(actions.has("skillsLibrary")).toBe(false);
    expect(snapshot.left.inbox).toEqual([]);
    expect(snapshot.left.badge).toBe(0);
  });

  it("builds the cockpit column without Get started, Create or Workspace health", () => {
    const { snapshot, actions } = buildHomeSnapshot(sources());
    expect(snapshot.left.header.newNoteActionId).toBe("newNote");
    expect(snapshot.left.header.overflow.map((a) => a.label)).toEqual([
      "Skills library",
      "Settings",
      "Show log",
    ]);
    expect(snapshot.left.pipeline.property).toBe("status");
    expect(snapshot.left.inbox).toEqual([]);
    expect(snapshot.left.badge).toBe(0);
    expect("create" in snapshot.left).toBe(false);
    expect("health" in snapshot.left).toBe(false);
    expect("getStarted" in snapshot.left).toBe(false);
    for (const id of [
      snapshot.settingsActionId,
      snapshot.showLogActionId,
      snapshot.left.header.newNoteActionId,
      snapshot.left.pipeline.openSheetActionId,
      ...snapshot.left.header.overflow.map((a) => a.actionId),
    ]) {
      expect(actions.has(id)).toBe(true);
    }
  });

  it("maps broken links and unresolved comments to tier-1 Inbox items and never tier-2 sources", () => {
    const base = sources({
      comments: [{ file: "Plan.md", count: 2 }],
    });
    base.workspace = {
      ...base.workspace!,
      issues: [issue("x"), issue("dup", "ambiguous"), issue("tbd")],
      orphans: [{ workspacePath: "/ws", path: "lonely.md", title: "Lonely" }],
    };
    const { snapshot, actions } = buildHomeSnapshot(base);
    const inbox = snapshot.left.inbox;
    expect(inbox.map((a) => a.problem)).toEqual([
      "2 unresolved comments in Plan.md",
      "1 broken link in a.md",
    ]);
    expect(inbox.every((a) => a.actionLabel === "Open note")).toBe(true);
    expect(inbox.some((a) => a.problem.includes("orphan"))).toBe(false);
    expect(inbox.some((a) => a.problem.includes("placeholder"))).toBe(false);
    expect(inbox.some((a) => a.problem.includes("ambiguous"))).toBe(false);
    expect(snapshot.left.badge).toBe(2);
    for (const a of inbox) expect(actions.has(a.actionId)).toBe(true);
  });

  it("never adds share decisions, offline, index errors or setup blockers to Inbox or badge", () => {
    const base = sources({
      share: share({
        files: [{ path: "Website Redesign.md", kind: "edited" }],
        conflict: true,
        offline: true,
      }),
      graphStatus: { phase: "error", errorMessage: "disk full" },
    });
    const { snapshot } = buildHomeSnapshot(base);
    expect(snapshot.share?.offline).toBe(true);
    expect(snapshot.left.inbox).toEqual([]);
    expect(snapshot.left.badge).toBe(0);
  });

  it("keeps the badge tier-1 only (comments + broken links) and clears at zero", () => {
    expect(buildHomeSnapshot(sources()).snapshot.left.badge).toBe(0);
    const broken = sources();
    broken.workspace = {
      ...broken.workspace!,
      issues: [issue("x")],
    };
    expect(buildHomeSnapshot(broken).snapshot.left.badge).toBe(1);
    const comments = buildHomeSnapshot(
      sources({ comments: [{ file: "Plan.md", count: 3 }] }),
    ).snapshot;
    expect(comments.left.badge).toBe(1);
    expect(
      buildHomeSnapshot(sources({ share: share({ conflict: true }) })).snapshot
        .left.badge,
    ).toBe(0);
    expect(
      buildHomeSnapshot(sources({ graphStatus: { phase: "error" } })).snapshot
        .left.badge,
    ).toBe(0);
  });

  it("wires docs into the Pipeline with zero/partial frontmatter states", () => {
    const zero = buildHomeSnapshot(
      sources({
        workspacePath: "/ws",
        docs: [
          {
            path: "a.md",
            title: "A",
            status: null,
            owner: null,
            mtimeMs: 1,
            hasFrontmatter: false,
          },
        ],
      }),
    ).snapshot;
    expect(zero.left.pipeline.emptyKind).toBe("noFrontmatter");
    expect(zero.left.pipeline.missingCount).toBe(1);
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
});
