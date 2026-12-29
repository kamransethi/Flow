import {
  buildHomeSnapshot,
  computeHomeBadge,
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

const issue = (target: string): LinkIssue => ({
  workspacePath: "/ws",
  file: "a.md",
  line: 1,
  target,
  text: "",
  linkType: "wikilink",
  kind: "broken",
  reason: "unresolved-wikilink",
  candidates: [],
});

function sources(over: Partial<HomeSources> = {}): HomeSources {
  return {
    tab: "note",
    hasFolder: true,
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
      getStarted: {
        dismissed: true,
        walkthroughOpened: true,
      },
    },
    graphStatus: { phase: "ready" },
    logSeverity: "none",
    ...over,
  };
}

describe("computeHomeBadge", () => {
  it("counts links except placeholders, plus Markdown problems", () => {
    expect(computeHomeBadge([issue("x"), issue("tbd")], 2)).toBe(3);
    expect(computeHomeBadge([], 0)).toBe(0);
  });
});

describe("buildHomeSnapshot", () => {
  it("says Flow is ready with the note count and connected services", () => {
    const { snapshot } = buildHomeSnapshot(sources());
    expect(snapshot.footer.tone).toBe("ok");
    expect(snapshot.footer.text).toBe("Flow ready · 12 notes");
    expect(snapshot.footer.services).toEqual([]);
  });

  it("names the first problem with a warn or danger tone", () => {
    const warn = buildHomeSnapshot(sources({ logSeverity: "warn" })).snapshot;
    expect(warn.footer.tone).toBe("warn");
    const danger = buildHomeSnapshot(
      sources({ graphStatus: { phase: "error", errorMessage: "disk full" } }),
    ).snapshot;
    expect(danger.footer).toMatchObject({
      tone: "danger",
      text: "Index error: disk full",
    });
    const conn = buildHomeSnapshot(sources({ logSeverity: "warn" })).snapshot;
    expect(conn.footer.tone).toBe("warn");
  });

  it("computes the badges", () => {
    const s = sources();
    s.note.issues = [issue("x"), issue("tbd")];
    s.note.writing.markdownProblems = 1;
    s.workspace = {
      ...(s.workspace as object),
      issues: [issue("x")],
      orphans: [],
    } as never;
    s.setup.update = { version: "2" };
    s.setup.skills = { markdown: "outdated", presentation: "current" };
    const { snapshot } = buildHomeSnapshot(s);
    expect(snapshot.badges).toEqual({
      note: 2,
      workspace: 0,
      skillsDot: true,
      setupDot: true,
    });
  });

  it("counts changes to share plus team updates waiting in the Workspace badge", () => {
    const s = sources({
      share: share({
        files: [{ path: "Website Redesign.md", kind: "edited" }],
        ahead: 1,
        behind: 2,
      }),
    });
    const { snapshot, actions } = buildHomeSnapshot(s);
    expect(snapshot.badges.workspace).toBe(4);
    expect(snapshot.share?.changesCount).toBe(2);
    expect(snapshot.share?.updatesCount).toBe(2);
    expect(actions.has(snapshot.share?.saveActionId ?? "")).toBe(true);
    expect(actions.has(snapshot.share?.getLatestActionId ?? "")).toBe(true);
    expect(actions.has(snapshot.share?.historyActionId ?? "")).toBe(true);
  });

  it("zeroes the badges when nothing needs attention", () => {
    const { snapshot } = buildHomeSnapshot(sources());
    expect(snapshot.badges).toEqual({
      note: 0,
      workspace: 0,
      skillsDot: false,
      setupDot: false,
    });
    expect(snapshot.share).toBeNull();
  });

  it("has no workspace model and no note badge without a folder or for ignored notes", () => {
    const s = sources({ workspace: null, hasFolder: false });
    s.note.ignored = true;
    s.note.issues = [issue("x")];
    const { snapshot } = buildHomeSnapshot(s);
    expect(snapshot.workspace).toBeNull();
    expect(snapshot.badges.note).toBe(0);
  });

  it("returns an action map covering every action id", () => {
    const { snapshot, actions } = buildHomeSnapshot(sources());
    for (const id of [
      snapshot.settingsActionId,
      snapshot.showLogActionId,
      snapshot.searchActionId,
      snapshot.note.openGraphActionId,
      snapshot.workspace?.index.rebuildActionId ?? "",
      snapshot.skills.libraryActionId,
    ]) {
      expect(actions.has(id)).toBe(true);
    }
  });
});
