import {
  buildLeftPanelModel,
  computeHomeBadgeFlags,
} from "../../../features/home/homeLeftPanelModel";
import { createActionRegistry } from "../../../features/home/homeRows";
import { buildSetupModel } from "../../../features/home/homeSetupModel";
import type {
  HomeSetupModel,
  HomeWorkspaceModel,
} from "../../../shared/payloads/homePayloads";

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

function setupModel(): HomeSetupModel {
  const registry = createActionRegistry();
  return buildSetupModel(
    {
      hasWorkspace: true,
      graph: {
        hasWorkspace: true,
        indexerEnabled: true,
        progress: { phase: "ready", indexDone: 1, indexTotal: 1 },
        noteCount: 1,
      },
      integrations: { git: undefined },
      plugins: [],
      readPluginInstallState: () => undefined,
      skills: { markdown: "current", presentation: "current" },
      getStarted: { dismissed: true, walkthroughOpened: true },
    },
    registry,
  );
}

describe("computeHomeBadgeFlags", () => {
  it("counts decision, offline and index error only", () => {
    expect(
      computeHomeBadgeFlags({
        decision: false,
        offline: false,
        indexError: false,
      }),
    ).toEqual({ count: 0 });
    expect(
      computeHomeBadgeFlags({
        decision: true,
        offline: true,
        indexError: true,
      }),
    ).toEqual({
      count: 3,
      tooltip:
        "Sharing needs your decision · Couldn't reach your team · Link index error",
    });
  });
});

describe("buildLeftPanelModel", () => {
  it("surfaces a warn/danger setup connection as one attention item", () => {
    const setup = setupModel();
    setup.connections = [
      {
        id: "c.repo",
        label: "Git",
        description: "Not found",
        tone: "warn",
        actionId: "conn:open",
      },
    ];
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      {
        hasFolder: true,
        restricted: false,
        graphStatus: { phase: "ready" },
        note: emptyNote,
        workspace,
        share: null,
        setup,
        settingsActionId: "settings",
        showLogActionId: "log",
      },
      registry,
    );
    expect(left.attention).toEqual([
      {
        id: "setup:c.repo",
        problem: "Git: Not found",
        actionLabel: "Open",
        actionId: "conn:open",
      },
    ]);
  });

  it("keeps header overflow order: Skills library, Get started, Settings, Show log", () => {
    const registry = createActionRegistry();
    const left = buildLeftPanelModel(
      {
        hasFolder: true,
        restricted: false,
        graphStatus: { phase: "ready" },
        note: emptyNote,
        workspace,
        share: null,
        setup: setupModel(),
        settingsActionId: "settings",
        showLogActionId: "log",
      },
      registry,
    );
    expect(left.header.overflow.map((a) => a.label)).toEqual([
      "Skills library",
      "Get started",
      "Settings",
      "Show log",
    ]);
    expect(registry.get("skillsLibrary")?.command).toBe(
      "flow.skills.openLibrary",
    );
  });
});
