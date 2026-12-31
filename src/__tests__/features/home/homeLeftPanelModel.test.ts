import {
  buildLeftPanelModel,
  computeHomeBadge,
  type LeftPanelInput,
} from "../../../features/home/homeLeftPanelModel";
import { createActionRegistry } from "../../../features/home/homeRows";
import type { HomeWorkspaceModel } from "../../../shared/payloads/homePayloads";

const emptyNote = {
  kind: "none" as const,
  linkedFrom: [],
  linksTo: [],
  related: [],
  problems: [],
  placeholders: [],
  toggles: {
    spell: { id: "s", label: "Spell" },
    dictionary: { id: "d", label: "Dictionary" },
    markdown: { id: "m", label: "Markdown" },
  },
  openGraphActionId: "g",
  problemCount: 0,
};

const workspace: HomeWorkspaceModel = {
  totals: { notes: 3, links: 4, orphans: 1 },
  scopeLabel: "Whole workspace",
  groups: [],
  attentionCount: 0,
  rescanActionId: "rescan",
  recent: [],
  index: { rows: [], quickScanActionId: "quick", rebuildActionId: "rebuild" },
};

function input(over: Partial<LeftPanelInput> = {}): LeftPanelInput {
  return {
    hasFolder: true,
    restricted: false,
    graphStatus: { phase: "ready" },
    note: emptyNote,
    workspace,
    share: null,
    skillsMarketplaceEnabled: true,
    settingsActionId: "settings",
    showLogActionId: "log",
    workspacePath: "/ws",
    docs: [],
    comments: [],
    ...over,
  };
}

function brokenGroup() {
  return {
    kind: "broken" as const,
    count: 2,
    fixAllable: 2,
    items: [
      {
        key: "b1",
        kind: "broken" as const,
        target: "x",
        line: 1,
        description: "x missing",
        fixActionId: "fix:b1",
        openActionId: "openp:b1",
        candidates: 1,
        file: "Hub.md",
        impact: 4,
      },
      {
        key: "b2",
        kind: "broken" as const,
        target: "y",
        line: 2,
        description: "y missing",
        fixActionId: "fix:b2",
        openActionId: "openp:b2",
        candidates: 1,
        file: "Hub.md",
        impact: 1,
      },
    ],
  };
}

describe("computeHomeBadge", () => {
  it("counts tier-1 Inbox items only and clears at zero", () => {
    expect(computeHomeBadge(0)).toEqual({ count: 0 });
    expect(computeHomeBadge(-2)).toEqual({ count: 0 });
    expect(computeHomeBadge(1)).toEqual({
      count: 1,
      tooltip: "1 Inbox item needs attention",
    });
    expect(computeHomeBadge(3)).toEqual({
      count: 3,
      tooltip: "3 Inbox items need attention",
    });
  });
});

describe("buildLeftPanelModel (cockpit slice 1)", () => {
  it("keeps header overflow without Get started and registers Open full sheet", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(input(), registry);
    expect(left.header.overflow.map((a) => a.label)).toEqual([
      "Skills library",
      "Settings",
      "Show log",
    ]);
    expect(registry.get("skillsLibrary")?.command).toBe(
      "flow.skills.openLibrary",
    );
    expect(registry.get(left.pipeline.openSheetActionId)?.command).toBe(
      "flow.openSheets",
    );
    expect("attention" in left).toBe(false);
    expect("getStarted" in left).toBe(false);
    expect("create" in left).toBe(false);
    expect("health" in left).toBe(false);
  });

  it("hides the Skills library overflow entry when the marketplace flag is off", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      input({ skillsMarketplaceEnabled: false }),
      registry,
    );
    expect(left.header.overflow.map((a) => a.label)).toEqual([
      "Settings",
      "Show log",
    ]);
    expect(registry.get("skillsLibrary")).toBeUndefined();
  });

  it("collects unresolved comments and broken links only, grouped per file", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      input({
        workspace: { ...workspace, groups: [brokenGroup()] },
        comments: [{ file: "Plan.md", count: 2 }],
      }),
      registry,
    );
    expect(left.inbox).toEqual([
      {
        id: "comment:Plan.md",
        kind: "comment",
        problem: "2 unresolved comments in Plan.md",
        actionLabel: "Open note",
        actionId: "openComment:Plan.md",
      },
      {
        id: "link:broken:Hub.md",
        kind: "broken-link",
        problem: "2 broken links in Hub.md",
        actionLabel: "Open note",
        actionId: "openp:b1",
      },
    ]);
    expect(left.inboxTotal).toBe(2);
    expect(left.badge).toBe(2);
    expect(registry.get("openComment:Plan.md")?.command).toBe("vscode.open");
  });

  it("excludes share, index, setup, ambiguous, orphan and placeholder sources", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      input({
        workspace: {
          ...workspace,
          groups: [
            {
              kind: "ambiguous",
              count: 1,
              fixAllable: 0,
              items: [
                {
                  ...brokenGroup().items[0],
                  key: "a1",
                  kind: "ambiguous",
                },
              ],
            },
            {
              kind: "orphan",
              count: 1,
              fixAllable: 0,
              items: [
                {
                  workspacePath: "/ws",
                  path: "Lonely.md",
                  title: "Lonely",
                  actionId: "open:Lonely",
                },
              ],
            },
            {
              kind: "placeholder",
              count: 2,
              fixAllable: 0,
              items: [],
            },
          ],
        },
        share: {
          kind: "decision",
          tone: "warn",
          statusText: "needs a decision",
          workspaceLabel: "Main",
          files: [],
          changesCount: 0,
          updatesCount: 0,
          arrivals: [],
          offline: true,
          canGetLatest: false,
          canShare: false,
          suggestedMessage: "",
          resolveActionId: "resolve",
        },
        graphStatus: { phase: "error", errorMessage: "x" },
      }),
      registry,
    );
    expect(left.inbox).toEqual([]);
    expect(left.inboxTotal).toBe(0);
    expect(left.badge).toBe(0);
  });

  it("builds the pipeline from fixed status docs while filtering nothing on the host", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      input({
        docs: [
          {
            path: "A.md",
            title: "A",
            status: "In progress",
            owner: "Alex",
            mtimeMs: 5,
            hasFrontmatter: true,
          },
          {
            path: "B.md",
            title: "B",
            status: null,
            owner: null,
            mtimeMs: 6,
            hasFrontmatter: false,
          },
        ],
      }),
      registry,
    );
    expect(left.pipeline.property).toBe("status");
    expect(left.pipeline.totalDocs).toBe(2);
    expect(left.pipeline.missingCount).toBe(1);
    expect(left.pipeline.statuses).toEqual([
      { value: "In progress", count: 1, tone: "info" },
    ]);
    expect(left.pipeline.docs.map((d) => d.title)).toEqual(["A", "B"]);
    expect(left.pipeline.emptyKind).toBeUndefined();
  });
});
