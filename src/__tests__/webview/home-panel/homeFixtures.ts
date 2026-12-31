import type {
  HomeDocRow,
  HomeLeftPanel,
  HomeNeighbour,
  HomeNoteModel,
  HomeNoteRef,
  HomeProblem,
  HomeRow,
  HomeSetupModel,
  HomePipelineModel,
  HomeShareModel,
  HomeSnapshot,
  HomeWorkspaceModel,
} from "../../../shared/payloads/homePayloads";
import { SHEET_STATUS_OPTIONS } from "../../../shared/sheetModel";
import { statusTone } from "../../../shared/statusPipeline";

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

export function makeDoc(overrides: Partial<HomeDocRow> = {}): HomeDocRow {
  const path = overrides.path ?? "docs/note.md";
  return {
    path,
    title: path.replace(/^.*\//, "").replace(/\.md$/, ""),
    status: "In progress",
    owner: "Alex",
    mtimeMs: 1_700_000_000_000,
    hasFrontmatter: true,
    openActionId: `open:${path}`,
    ...overrides,
  };
}

export function makePipeline(
  overrides: Partial<HomePipelineModel> = {},
): HomePipelineModel {
  const docs: HomeDocRow[] = [
    makeDoc({
      path: "Alpha Plan.md",
      title: "Alpha Plan",
      status: "In progress",
      owner: "Alex",
    }),
    makeDoc({
      path: "Beta Notes.md",
      title: "Beta Notes",
      status: "Not started",
      owner: "Sam",
    }),
    makeDoc({
      path: "Charter.md",
      title: "Charter",
      status: "Done",
      owner: "Alex",
    }),
    makeDoc({
      path: "Design Review.md",
      title: "Design Review",
      status: "In review",
      owner: "Priya",
    }),
    makeDoc({
      path: "Field Notes.md",
      title: "Field Notes",
      status: "Blocked",
      owner: "Sam",
    }),
    makeDoc({
      path: "Glossary.md",
      title: "Glossary",
      status: "In progress",
      owner: null,
    }),
    makeDoc({
      path: "Handbook.md",
      title: "Handbook",
      status: "Backlog",
      owner: "Alex",
    }),
    makeDoc({ path: "Index.md", title: "Index", status: null, owner: "Priya" }),
    makeDoc({
      path: "Journal.md",
      title: "Journal",
      status: "Done",
      owner: "Alex",
    }),
    makeDoc({
      path: "Zero Frontmatter.md",
      title: "Zero Frontmatter",
      status: null,
      owner: null,
      hasFrontmatter: false,
    }),
  ];
  const sorted = [...docs].sort((a, b) => a.title.localeCompare(b.title));
  const values = [
    "Not started",
    "In progress",
    "Blocked",
    "Done",
    "In review",
    "Backlog",
  ];
  const counts = new Map<string, number>();
  for (const d of sorted) {
    if (d.status) counts.set(d.status, (counts.get(d.status) ?? 0) + 1);
  }
  const statuses = values
    .filter((v) => counts.has(v))
    .map((value) => ({
      value,
      count: counts.get(value) ?? 0,
      tone: statusTone(value),
    }));
  const missingCount = sorted.filter((d) => !d.status).length;
  return {
    workspacePath: "/ws",
    property: "status",
    statuses,
    missingCount,
    totalDocs: sorted.length,
    docs: sorted,
    statusOptions: [
      ...SHEET_STATUS_OPTIONS,
      ...statuses
        .map((s) => s.value)
        .filter(
          (v) =>
            !SHEET_STATUS_OPTIONS.some(
              (o) => o.toLowerCase() === v.toLowerCase(),
            ),
        ),
    ],
    openSheetActionId: "openSheets",
    ...overrides,
  };
}

export function makeZeroFrontmatterPipeline(): HomePipelineModel {
  const docs = [
    makeDoc({
      path: "Notes.md",
      title: "Notes",
      status: null,
      owner: null,
      hasFrontmatter: false,
    }),
    makeDoc({
      path: "Scratch.md",
      title: "Scratch",
      status: null,
      owner: null,
      hasFrontmatter: false,
    }),
    makeDoc({
      path: "Todo.md",
      title: "Todo",
      status: null,
      owner: null,
      hasFrontmatter: false,
    }),
  ].sort((a, b) => a.title.localeCompare(b.title));
  return {
    workspacePath: "/ws",
    property: "status",
    statuses: [],
    missingCount: docs.length,
    totalDocs: docs.length,
    docs,
    statusOptions: [...SHEET_STATUS_OPTIONS],
    emptyKind: "noFrontmatter",
    openSheetActionId: "openSheets",
  };
}

export function makeLeft(
  overrides: Partial<HomeLeftPanel> = {},
): HomeLeftPanel {
  return {
    header: {
      newNoteActionId: "newNote",
      overflow: [
        { actionId: "skillsLibrary", label: "Skills library" },
        { actionId: "settings", label: "Settings" },
        { actionId: "log", label: "Show log" },
      ],
    },
    inbox: [
      {
        id: "comment:Plan.md",
        kind: "comment",
        problem: "2 unresolved comments in Plan.md",
        actionLabel: "Open note",
        actionId: "open:Plan.md",
      },
      {
        id: "link:broken:Hub.md",
        kind: "broken-link",
        problem: "2 broken links in Hub.md",
        actionLabel: "Open note",
        actionId: "openp:b1",
      },
    ],
    inboxTotal: 2,
    pipeline: makePipeline(),
    recent: Array.from({ length: 7 }, (_, i) => ref(`Recent${i}`)),
    thisNote: {
      title: "BRD Template",
      linkedFrom: Array.from({ length: 7 }, (_, i) => ref(`Back${i}`)),
      linksTo: Array.from({ length: 7 }, (_, i) => neighbour(`Out${i}`)),
      openGraphActionId: "openGraph",
      showInGraphActionId: "showInGraph",
    },
    badge: 2,
    badgeTooltip: "2 Inbox items need attention",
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
