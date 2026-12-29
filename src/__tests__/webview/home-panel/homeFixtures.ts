import type {
  HomeLeftPanel,
  HomeNeighbour,
  HomeNoteModel,
  HomeNoteRef,
  HomeProblem,
  HomeRow,
  HomeSetupModel,
  HomeShareModel,
  HomeSnapshot,
  HomeWorkspaceModel,
} from "../../../shared/payloads/homePayloads";

export function ref(name: string): HomeNoteRef {
  return {
    workspacePath: "/ws",
    path: `${name}.md`,
    title: name,
    actionId: `open:${name}`,
  };
}

export function neighbour(
  name: string,
  overrides: Partial<HomeNeighbour> = {},
): HomeNeighbour {
  return {
    ...ref(name),
    direction: "out",
    broken: false,
    weight: 1,
    ...overrides,
  };
}

function toggle(id: string, label: string, description: string): HomeRow {
  return { id, label, description, actionId: `toggle:${id}` };
}

export function makeNote(
  overrides: Partial<HomeNoteModel> = {},
): HomeNoteModel {
  const out = [neighbour("Charter"), neighbour("Glossary", { broken: true })];
  return {
    kind: "note",
    title: "BRDTemplate.md",
    folder: "Materials/templates",
    tags: ["brd", "template"],
    words: 1240,
    selectedWords: 30,
    readingTime: 6,
    statsActionId: "stats",
    graph: {
      kind: "ok",
      centre: ref("BRDTemplate"),
      neighbours: out,
      total: 2,
    },
    linkedFrom: [ref("Index"), ref("Plan")],
    linksTo: out,
    related: [{ ...ref("Risks"), linkPath: "Risks.md" }],
    problems: [
      {
        key: "p1",
        kind: "broken",
        target: "Glossary",
        line: 4,
        description: "Glossary does not exist",
        fixActionId: "fix:p1",
        openActionId: "openp:p1",
        candidates: 1,
      },
    ],
    placeholders: [
      { target: "tbd", line: 8 },
      { target: "tbd", line: 9 },
      { target: "tbd", line: 10 },
    ],
    repairAllActionId: "repairAll",
    toggles: {
      spell: toggle("spell", "Spell check", "en-US"),
      dictionary: toggle("dictionary", "Dictionary", "12 words"),
      markdown: toggle("markdown", "Markdown", "On"),
    },
    showInGraphActionId: "showInGraph",
    openGraphActionId: "openGraph",
    problemCount: 1,
    ...overrides,
  };
}

export function problem(
  key: string,
  kind: "broken" | "ambiguous",
  file: string,
  impact = 1,
): HomeProblem & { file: string; impact: number } {
  return {
    key,
    kind,
    target: `T-${key}`,
    line: 4,
    description: `${key} problem`,
    fixActionId: `fix:${key}`,
    openActionId: `openp:${key}`,
    candidates: kind === "ambiguous" ? 2 : 1,
    file,
    impact,
  };
}

export function makeWorkspace(
  overrides: Partial<HomeWorkspaceModel> = {},
): HomeWorkspaceModel {
  return {
    totals: { notes: 158, links: 412, orphans: 7 },
    scopeLabel: "All folders",
    groups: [
      { kind: "placeholder", count: 41, items: [ref("Phnote")], fixAllable: 0 },
      { kind: "orphan", count: 7, items: [ref("Lonely")], fixAllable: 0 },
      {
        kind: "ambiguous",
        count: 1,
        items: [problem("a1", "ambiguous", "Amb.md")],
        fixAllable: 1,
      },
      {
        kind: "broken",
        count: 2,
        items: [
          problem("b1", "broken", "Hub.md", 9),
          problem("b2", "broken", "Leaf.md", 2),
        ],
        fixAllable: 2,
      },
    ],
    attentionCount: 12,
    rescanActionId: "rescan",
    recent: Array.from({ length: 10 }, (_, i) => ref(`Recent${i}`)),
    newFromTemplateActionId: "newTemplate",
    index: {
      rows: [row("i.state", "158 notes", "up to date", "ok")],
      quickScanActionId: "quick",
      rebuildActionId: "rebuild",
    },
    ...overrides,
  };
}

function row(
  id: string,
  label: string,
  description: string,
  tone: HomeRow["tone"],
  actionId?: string,
): HomeRow {
  return { id, label, description, tone, actionId };
}

export function makeSetup(
  overrides: Partial<HomeSetupModel> = {},
): HomeSetupModel {
  return {
    update: {
      version: "1.43",
      installActionId: "update:install",
      notesActionId: "update:notes",
    },
    getStarted: {
      done: 0,
      steps: [
        {
          id: "walkthrough",
          label: "Learn the basics",
          done: false,
          action: { actionId: "walkthrough", label: "Open walkthrough" },
        },
        {
          id: "skills",
          label: "Add agent skills",
          done: false,
          action: { actionId: "skillsStep", label: "Add skills" },
        },
      ],
    },
    plugins: [
      {
        id: "plugins.markitdown",
        label: "Markdown Converter",
        description: "Installed",
        children: [
          row("plugins.c", "Convert", "", undefined, "plugin:convert"),
          row("plugins.o", "Open", "", undefined, "plugin:open"),
        ],
      },
      row("plugins.updateAll", "Update all", "", undefined, "plugins:all"),
      row("plugins.refresh", "Refresh", "", undefined, "plugins:refresh"),
    ],
    pluginsEmpty: false,
    connections: [row("c.repo", "Git", "No repository", "muted", "conn:repo")],
    attention: true,
    ...overrides,
  };
}

export function makeLeft(
  overrides: Partial<HomeLeftPanel> = {},
): HomeLeftPanel {
  return {
    getStarted: makeSetup().getStarted,
    header: {
      newNoteActionId: "newNote",
      overflow: [
        { actionId: "skillsLibrary", label: "Skills library" },
        { actionId: "showGetStarted", label: "Get started" },
        { actionId: "settings", label: "Settings" },
        { actionId: "log", label: "Show log" },
      ],
    },
    attention: [
      {
        id: "share:decision",
        problem: "Some changes need your choice before they can be shared.",
        actionLabel: "Resolve",
        actionId: "share:resolve",
      },
      {
        id: "link:broken:Hub.md",
        problem: "2 broken links in Hub.md",
        actionLabel: "Open note",
        actionId: "openp:b1",
      },
    ],
    attentionTotal: 2,
    recent: Array.from({ length: 7 }, (_, i) => ref(`Recent${i}`)),
    thisNote: {
      title: "BRD Template",
      linkedFrom: Array.from({ length: 7 }, (_, i) => ref(`Back${i}`)),
      linksTo: Array.from({ length: 7 }, (_, i) => neighbour(`Out${i}`)),
      openGraphActionId: "openGraph",
      showInGraphActionId: "showInGraph",
    },
    create: {
      newNoteActionId: "newNote",
      fromTemplateActionId: "fromTemplate",
    },
    health: {
      totals: { notes: 158, links: 412, orphans: 7 },
      rows: [row("i.state", "158 notes", "up to date", "ok")],
      quickScanActionId: "quick",
      rebuildActionId: "rebuild",
    },
    badge: 1,
    badgeTooltip: "Sharing needs your decision",
    ...overrides,
  };
}

export function makeShare(
  overrides: Partial<HomeShareModel> = {},
): HomeShareModel {
  return {
    kind: "changes",
    tone: "info",
    statusText: "3 changes not shared",
    workspaceLabel: "Main workspace",
    files: [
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
    ],
    changesCount: 3,
    updatesCount: 0,
    arrivals: [],
    lastShared: { by: "Alex", when: "2h ago" },
    getLatestActionId: "share:getLatest",
    saveActionId: "share:save",
    historyActionId: "share:history",
    canGetLatest: false,
    canShare: true,
    getDisabledReason: "Nothing new from your team yet.",
    suggestedMessage: "Update Website Redesign, Q1 Roadmap, Team Handbook",
    ...overrides,
  };
}

export function makeSnapshot(
  overrides: Partial<HomeSnapshot> = {},
): HomeSnapshot {
  return {
    hasFolder: true,
    note: makeNote(),
    workspace: null,
    share: makeShare(),
    setup: makeSetup(),
    left: makeLeft(),
    settingsActionId: "settings",
    showLogActionId: "log",
    ...overrides,
  };
}
