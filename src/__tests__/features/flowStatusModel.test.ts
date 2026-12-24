/**
 * Spec 125 (review 6.6, P-14 to P-16): the pure presentation model of the
 * three Flow status bar items.
 */
import {
  commandLink,
  computeFlowStatusItems,
  computeGraphItem,
  computeUpdatesItem,
  computeWritingItem,
  FLOW_STATUS_ITEMS,
  STATUS_COMMANDS,
} from "../../features/flowStatusModel";
import {
  getFlowStatus,
  resetFlowStatusForTests,
  type GraphStatus,
  type UpdatesStatus,
  type WritingStatus,
} from "../../services/flowStatusState";

beforeEach(() => resetFlowStatusForTests());

const graph = (patch: Partial<GraphStatus> = {}): GraphStatus => ({
  ...getFlowStatus().graph,
  phase: "ready",
  docCount: 348,
  ...patch,
});
const writing = (patch: Partial<WritingStatus> = {}): WritingStatus => ({
  ...getFlowStatus().writing,
  note: { fileName: "notes.md", words: 1234, characters: 6000, readingTime: 7 },
  skillName: "flow-markdown",
  skillLabel: "Markdown skill",
  ...patch,
});
const updates = (patch: Partial<UpdatesStatus> = {}): UpdatesStatus => ({
  ...getFlowStatus().updates,
  ...patch,
});

describe("FLOW_STATUS_ITEMS", () => {
  it("lists exactly the three ids in fixed left-to-right order", () => {
    expect(FLOW_STATUS_ITEMS.map((i) => i.id)).toEqual([
      "flow.status.graph",
      "flow.status.writing",
      "flow.status.updates",
    ]);
    const priorities = FLOW_STATUS_ITEMS.map((i) => i.priority);
    expect([...priorities].sort((a, b) => b - a)).toEqual(priorities);
    expect(new Set(priorities).size).toBe(3);
  });

  it("names every item so users can hide it", () => {
    expect(FLOW_STATUS_ITEMS.map((i) => i.name)).toEqual([
      "Flow: Graph",
      "Flow: Writing",
      "Flow: Updates",
    ]);
  });

  it("computeFlowStatusItems returns one presentation per id", () => {
    const items = computeFlowStatusItems(getFlowStatus());
    expect(Object.keys(items)).toEqual(FLOW_STATUS_ITEMS.map((i) => i.id));
  });
});

describe("commandLink", () => {
  it("encodes arguments as a JSON array", () => {
    expect(commandLink("Settings", "a.b", [{ page: "indexer" }])).toBe(
      `[Settings](command:a.b?${encodeURIComponent('[{"page":"indexer"}]')})`,
    );
    expect(commandLink("Go", "a.b")).toBe("[Go](command:a.b)");
  });
});

describe("Graph item", () => {
  it("is hidden when the index is off and there are no link problems", () => {
    expect(computeGraphItem(graph({ phase: "disabled" })).visible).toBe(false);
  });

  it("shows broken links even when the index is off", () => {
    const item = computeGraphItem(graph({ phase: "disabled", brokenLinks: 1 }));
    expect(item.visible).toBe(true);
    expect(item.text).toBe("$(warning) 1 broken link");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.showLinkIssues });
  });

  it("shows a spinner with progress while indexing", () => {
    const item = computeGraphItem(
      graph({ phase: "indexing", indexDone: 42, indexTotal: 800 }),
    );
    expect(item.text).toBe("$(loading~spin) Graph 42/800");
    expect(item.tooltip).toContain("Indexing 42 of 800 files");
    expect(item.background).toBeUndefined();
  });

  it('shows "Building index…" while the persisted graph loads (spec 172)', () => {
    const item = computeGraphItem(graph({ phase: "ready", building: true }));
    expect(item.text).toBe("$(loading~spin) Graph");
    expect(item.tooltip).toContain("Building index…");
    expect(
      computeGraphItem(graph({ phase: "error", building: true })).text,
    ).toContain("$(error)");
  });

  it("keeps the broken-link count visible while indexing and on error", () => {
    expect(
      computeGraphItem(
        graph({
          phase: "indexing",
          indexDone: 1,
          indexTotal: 9,
          brokenLinks: 2,
        }),
      ).text,
    ).toBe("$(loading~spin) Graph 1/9 · $(warning) 2 broken links");
    const error = computeGraphItem(graph({ phase: "error", brokenLinks: 1 }));
    expect(error.text).toBe("$(error) Graph · $(warning) 1 broken link");
    expect(error.command).toEqual({ command: STATUS_COMMANDS.showLinkIssues });
  });

  it("shows Link Integrity Pipeline phases in the Graph item (spec 202 FR-007)", () => {
    const planning = computeGraphItem(
      graph({ pipeline: { phase: "planning", done: 0, total: 2 } }),
    );
    expect(planning.visible).toBe(true);
    expect(planning.text).toBe("$(loading~spin) Checking links 0/2");
    expect(planning.tooltip).toContain("Link integrity: Checking links 0/2");

    const applying = computeGraphItem(
      graph({
        pipeline: { phase: "applying", done: 1, total: 3 },
        brokenLinks: 1,
      }),
    );
    expect(applying.text).toBe(
      "$(loading~spin) Fixing links 1/3 · $(warning) 1 broken link",
    );
    expect(applying.tooltip).toContain("Link integrity: Fixing links 1/3");

    const reindexing = computeGraphItem(
      graph({ pipeline: { phase: "reindexing", done: 2, total: 2 } }),
    );
    expect(reindexing.text).toBe("$(loading~spin) Re-indexing links 2/2");
  });

  it("shows a spinner while starting", () => {
    expect(computeGraphItem(graph({ phase: "idle" })).text).toBe(
      "$(loading~spin) Graph",
    );
  });

  it("uses the error background (not a text colour) on an index error", () => {
    const item = computeGraphItem(
      graph({ phase: "error", errorMessage: "disk full" }),
    );
    expect(item.text).toBe("$(error) Graph");
    expect(item.background).toBe("statusBarItem.errorBackground");
    expect(item.tooltip).toContain("Indexing failed: disk full");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.showLog });
  });

  it("shows the warning icon and broken-link count; click opens link problems", () => {
    const item = computeGraphItem(graph({ brokenLinks: 3, ambiguousLinks: 2 }));
    expect(item.text).toBe("$(warning) 3 broken links");
    expect(item.background).toBeUndefined();
    expect(item.command).toEqual({ command: STATUS_COMMANDS.showLinkIssues });
    expect(item.tooltip).toContain("2 ambiguous wikilinks");
    expect(item.tooltip).toContain("(command:flow.linkHealth.showIssues)");
  });

  it("opens link problems for ambiguous links alone", () => {
    const item = computeGraphItem(graph({ ambiguousLinks: 1 }));
    expect(item.text).toBe("$(type-hierarchy) Graph");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.showLinkIssues });
  });

  it("with no problems, click opens Home on the Workspace tab; tooltip lists actions", () => {
    const item = computeGraphItem(graph());
    expect(item.text).toBe("$(type-hierarchy) Graph");
    expect(item.command).toEqual({
      command: STATUS_COMMANDS.openHome,
      arguments: ["workspace"],
    });
    expect(item.tooltip).toContain("348 notes indexed");
    for (const id of [
      STATUS_COMMANDS.openGraph,
      STATUS_COMMANDS.quickScan,
      STATUS_COMMANDS.rebuildIndex,
      STATUS_COMMANDS.searchDocuments,
      STATUS_COMMANDS.openSettings,
    ]) {
      expect(item.tooltip).toContain(`(command:${id}`);
    }
    expect(item.tooltip).not.toContain(STATUS_COMMANDS.showLinkIssues);
  });

  it("with Flow Home off, click opens the graph and the tooltip keeps graph actions", () => {
    const item = computeGraphItem(graph(), { homeEnabled: false });
    expect(item.command).toEqual({ command: STATUS_COMMANDS.openGraph });
  });

  it("never uses a background for the normal states", () => {
    for (const phase of ["idle", "indexing", "ready"] as const) {
      expect(
        computeGraphItem(graph({ phase, brokenLinks: 2 })).background,
      ).toBeUndefined();
    }
  });
});

describe("Writing item", () => {
  it("is hidden when no Markdown note is active", () => {
    expect(computeWritingItem(writing({ note: undefined })).visible).toBe(
      false,
    );
  });

  it("shows the word count; click opens detailed stats", () => {
    const item = computeWritingItem(writing());
    expect(item.text).toBe("$(pencil) 1,234 words");
    expect(item.command).toEqual({
      command: STATUS_COMMANDS.showDetailedStats,
    });
    expect(item.background).toBeUndefined();
    expect(item.tooltip).toContain("~7 min read");
    expect(item.tooltip).toContain("Spell check: on (en-US)");
  });

  it("shows the selection word count", () => {
    const item = computeWritingItem(
      writing({
        note: {
          fileName: "a.md",
          words: 10,
          characters: 50,
          readingTime: 1,
          selectedWords: 1,
        },
      }),
    );
    expect(item.text).toBe("$(pencil) 1 word selected");
  });

  it("flags Markdown problems, spelling off and a missing skill", () => {
    const item = computeWritingItem(
      writing({
        markdownProblems: 3,
        spellCheckEnabled: false,
        skill: "missing",
      }),
    );
    expect(item.text).toBe(
      "$(pencil) 1,234 words $(warning) 3 $(circle-slash) Spelling $(sparkle)",
    );
    expect(item.tooltip).toContain("Markdown syntax: 3 problems");
    expect(item.tooltip).toContain("Spell check: off");
    expect(item.tooltip).toContain(
      `[Add Markdown skill](command:${STATUS_COMMANDS.addSkill}?${encodeURIComponent('["flow-markdown"]')})`,
    );
    expect(item.tooltip).toContain(`(command:${STATUS_COMMANDS.showProblems})`);
    expect(item.tooltip).toContain("[Turn spell check on]");
  });

  it("offers Toggle spell check and Open user dictionary in the tooltip", () => {
    const item = computeWritingItem(writing());
    expect(item.tooltip).toContain(
      `[Turn spell check off](command:${STATUS_COMMANDS.toggleSpellCheck})`,
    );
    expect(item.tooltip).toContain(
      `[Open user dictionary](command:${STATUS_COMMANDS.openUserDictionary})`,
    );
    expect(item.tooltip).not.toContain("Markdown skill");
  });

  it("offers Update when the skill is outdated", () => {
    expect(
      computeWritingItem(writing({ skill: "outdated" })).tooltip,
    ).toContain("[Update Markdown skill]");
  });

  it("names the recommended skill in its action (spec 159)", () => {
    const tooltip = computeWritingItem(
      writing({
        skill: "missing",
        skillName: "flow-presentation",
        skillLabel: "Presentation skill",
      }),
    ).tooltip;
    expect(tooltip).toContain(
      `[Add Presentation skill](command:${STATUS_COMMANDS.addSkill}?${encodeURIComponent('["flow-presentation"]')})`,
    );
  });

  it("omits the Open Flow Home link while Flow Home is off", () => {
    const item = computeWritingItem(writing(), { homeEnabled: false });
    expect(item.tooltip).not.toContain(STATUS_COMMANDS.openHome);
  });

  it("ignores problems when syntax checks are off", () => {
    const item = computeWritingItem(
      writing({ markdownValidationEnabled: false, markdownProblems: 4 }),
    );
    expect(item.text).toBe("$(pencil) 1,234 words");
    expect(item.tooltip).toContain("Markdown syntax checks: off");
  });
});

describe("Updates item", () => {
  it("is hidden when no update is available and nothing was logged", () => {
    expect(computeUpdatesItem(updates()).visible).toBe(false);
    expect(
      computeUpdatesItem(updates({ checker: { state: "checking" } })).visible,
    ).toBe(false);
    expect(
      computeUpdatesItem(updates({ checker: { state: "up-to-date" } })).visible,
    ).toBe(false);
  });

  it("shows an available update; click installs it", () => {
    const item = computeUpdatesItem(
      updates({
        checker: {
          state: "available",
          version: "v2026.10.11",
          releaseUrl: "https://x",
        },
      }),
    );
    expect(item.text).toBe("$(cloud-download) Update v2026.10.11");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.installUpdate });
    expect(item.background).toBe("statusBarItem.warningBackground");
    expect(item.tooltip).toContain(
      `(command:${STATUS_COMMANDS.openReleasePage})`,
    );
  });

  it("explains a failed automatic install and still offers Install", () => {
    const item = computeUpdatesItem(
      updates({
        checker: { state: "available", version: "v2", releaseUrl: "https://x" },
        installer: { state: "error", message: "boom" },
      }),
    );
    expect(item.command).toEqual({ command: STATUS_COMMANDS.installUpdate });
    expect(item.tooltip).toContain("Automatic install failed: boom");
  });

  it("shows installing progress", () => {
    const item = computeUpdatesItem(
      updates({ installer: { state: "installing" } }),
    );
    expect(item.visible).toBe(true);
    expect(item.text).toContain("Installing update");
    expect(item.command).toBeUndefined();
  });

  it("shows a reload badge once installed", () => {
    const item = computeUpdatesItem(
      updates({
        installer: {
          state: "installed",
          version: "v2",
          releaseUrl: "https://notes",
        },
      }),
    );
    expect(item.text).toBe("$(check) Flow v2 installed — reload");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.reloadWindow });
    expect(item.background).toBe("statusBarItem.remoteBackground");
    expect(item.tooltip).toContain("https://notes");
  });

  it("shows a logged warning with the warning background; click opens the log", () => {
    const item = computeUpdatesItem(updates({ logSeverity: "warn" }));
    expect(item.text).toBe("$(warning) Flow");
    expect(item.background).toBe("statusBarItem.warningBackground");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.openLogAndClear });
    expect(item.tooltip).toContain("[Open Flow log]");
  });

  it("shows a logged error with the error background", () => {
    const item = computeUpdatesItem(updates({ logSeverity: "error" }));
    expect(item.text).toBe("$(error) Flow");
    expect(item.background).toBe("statusBarItem.errorBackground");
  });

  it("combines an update with a logged error: update click, error background", () => {
    const item = computeUpdatesItem(
      updates({
        checker: { state: "available", version: "v2", releaseUrl: "https://x" },
        logSeverity: "error",
      }),
    );
    expect(item.text).toBe("$(cloud-download) Update v2 $(error)");
    expect(item.command).toEqual({ command: STATUS_COMMANDS.installUpdate });
    expect(item.background).toBe("statusBarItem.errorBackground");
    expect(item.tooltip).toContain(
      `(command:${STATUS_COMMANDS.openLogAndClear})`,
    );
  });

  it("opens the log while installing when something was logged", () => {
    const item = computeUpdatesItem(
      updates({ installer: { state: "installing" }, logSeverity: "warn" }),
    );
    expect(item.command).toEqual({ command: STATUS_COMMANDS.openLogAndClear });
    expect(item.background).toBe("statusBarItem.warningBackground");
  });
});
